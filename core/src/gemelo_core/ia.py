# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Acceso a modelos de lenguaje y de embeddings.

El resto del código solo conoce la interfaz `ClienteIA`. Hay dos implementaciones:

- `ClienteVertex`: Gemini en Vertex AI con ubicaciones europeas (opción por defecto).
  Se factura con la cuenta de Google Cloud y el procesamiento queda dentro de la UE.
- `ClienteCompatibleOpenAI`: cualquier API con el formato de OpenAI (/chat/completions
  y /embeddings). Permite comparar otros proveedores en la evaluación.

`cliente_ia()` devuelve la implementación indicada en LLM_PROVEEDOR.
"""

import base64
import json
import threading
from abc import ABC, abstractmethod
from collections import Counter
from collections.abc import AsyncIterator
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import httpx

from gemelo_core.config import Ajustes, ajustes

# Tipos de tarea de los embeddings: mejoran la calidad si se indica para qué es el texto
TAREA_DOCUMENTO = "RETRIEVAL_DOCUMENT"
TAREA_CONSULTA = "RETRIEVAL_QUERY"


class ErrorIA(RuntimeError):
    pass


# Conversación por voz: el audio del usuario entra en PCM de 16 bits, mono, a 16 kHz, y el
# del modelo sale igual pero a 24 kHz
FRECUENCIA_ENTRADA = 16000
FRECUENCIA_SALIDA = 24000


@dataclass(frozen=True)
class EventoVoz:
    """Lo que llega de una conversación por voz.

    - `audio`: un trozo de la voz del modelo.
    - `oigo` / `digo`: un trozo más de la transcripción de lo que dice el usuario / el modelo.
    - `cortado`: el usuario ha empezado a hablar y el modelo deja de hablar.
    - `turno`: el modelo ha terminado de hablar.
    - `fin`: el proveedor va a cerrar la conexión (hay que abrir otra).
    """

    tipo: Literal["audio", "oigo", "digo", "cortado", "turno", "fin"]
    audio: bytes = b""
    texto: str = ""


class ConversacionVoz(ABC):
    """Una conversación por voz en tiempo real con el modelo. Quien la usa decide cuándo
    empieza y termina de hablar el usuario (`empieza` / `termina`), y entre medias le pasa
    su voz (`audio`). El modelo contesta al terminar."""

    @abstractmethod
    async def audio(self, pcm: bytes) -> None: ...

    @abstractmethod
    async def empieza(self) -> None: ...

    @abstractmethod
    async def termina(self) -> None: ...

    @abstractmethod
    async def decir(self, texto: str) -> None:
        """Le pide algo por escrito (por ejemplo, que lea en voz alta un mensaje)."""

    @abstractmethod
    async def anotar(self, texto: str) -> None:
        """Le da una indicación por escrito sin que conteste: la tiene en cuenta al responder
        a lo siguiente que diga el usuario. Hay que llamarlo antes de `empieza`."""

    @abstractmethod
    def eventos(self) -> AsyncIterator[EventoVoz]: ...


class ClienteIA(ABC):
    def __init__(self, cfg: Ajustes | None = None) -> None:
        self.cfg = cfg or ajustes()
        # Tokens consumidos por modelo, para medir el coste real de cada proceso
        self.uso: Counter[str] = Counter()
        self._cerrojo = threading.Lock()

    def contar_tokens(self, modelo: str, entrada: int, salida: int) -> None:
        with self._cerrojo:
            self.uso[f"{modelo}:entrada"] += entrada
            self.uso[f"{modelo}:salida"] += salida

    @abstractmethod
    def completar(
        self,
        mensajes: list[dict[str, str]],
        *,
        modelo: str | None = None,
        temperatura: float = 0.0,
        json_salida: bool = False,
    ) -> str:
        """Genera una respuesta. `mensajes` usa roles system / user / assistant."""

    @abstractmethod
    def embeddings(self, textos: list[str], *, tarea: str | None = None) -> list[list[float]]:
        """Devuelve un vector de `embeddings_dimension` valores por texto."""

    def transcribir(self, audio: bytes, mime: str, *, idioma: str = "es") -> str:
        """Pasa a texto lo que se dice en un audio. El audio no se guarda."""
        raise ErrorIA("Este proveedor no transcribe audio")

    def sintetizar(self, texto: str, *, idioma: str = "es") -> bytes:
        """Lee el texto en voz alta: devuelve el audio en MP3."""
        raise ErrorIA("Este proveedor no sintetiza voz")

    def conversar(
        self, sistema: str, *, idioma: str = "es"
    ) -> AbstractAsyncContextManager[ConversacionVoz]:
        """Abre una conversación por voz en tiempo real con las instrucciones `sistema`."""
        raise ErrorIA("Este proveedor no conversa por voz")

    def completar_json(self, mensajes: list[dict[str, str]], **kwargs: Any) -> Any:
        texto = self.completar(mensajes, json_salida=True, **kwargs)
        try:
            return json.loads(texto)
        except json.JSONDecodeError as e:
            raise ErrorIA(f"La respuesta no es JSON válido: {texto[:200]}") from e


class ClienteVertex(ClienteIA):
    """Gemini en Vertex AI mediante el SDK oficial `google-genai`."""

    def __init__(self, cfg: Ajustes | None = None) -> None:
        super().__init__(cfg)
        from google import genai  # importación diferida: solo se necesita con Vertex
        from google.genai import types

        self._types = types
        credenciales = Path(self.cfg.google_application_credentials)
        if not credenciales.exists():
            raise ErrorIA(f"No se encuentra la clave de la cuenta de servicio en {credenciales}")
        proyecto = self.cfg.vertex_proyecto or json.loads(credenciales.read_text())["project_id"]
        cred = _credenciales_servicio(credenciales)
        self._credenciales = cred

        def cliente(ubicacion: str):
            return genai.Client(
                vertexai=True, project=proyecto, location=ubicacion, credentials=cred
            )

        self._cliente = cliente(self.cfg.vertex_region)
        self._cliente_embeddings = cliente(self.cfg.vertex_region_embeddings)

    def completar(
        self,
        mensajes: list[dict[str, str]],
        *,
        modelo: str | None = None,
        temperatura: float = 0.0,
        json_salida: bool = False,
    ) -> str:
        sistema, contenidos = convertir_mensajes(mensajes)
        config = self._types.GenerateContentConfig(
            system_instruction=sistema,
            temperature=temperatura,
            response_mime_type="application/json" if json_salida else None,
        )
        modelo = modelo or self.cfg.llm_modelo
        try:
            r = self._cliente.models.generate_content(
                model=modelo, contents=contenidos, config=config
            )
        except Exception as e:
            raise ErrorIA(f"Vertex AI: {e}") from e
        if r.usage_metadata:
            self.contar_tokens(
                modelo,
                r.usage_metadata.prompt_token_count or 0,
                r.usage_metadata.candidates_token_count or 0,
            )
        return r.text or ""

    def transcribir(self, audio: bytes, mime: str, *, idioma: str = "es") -> str:
        lengua = "inglés" if idioma == "en" else "español"
        instruccion = (
            f"Transcribe literalmente lo que dice la persona en este audio, en {lengua}. "
            "Puntúa con normalidad y no añadas nada: ni comentarios, ni marcas de tiempo, "
            "ni traducciones. Si no se entiende nada, devuelve un texto vacío."
        )
        modelo = self.cfg.llm_modelo_ligero
        try:
            r = self._cliente.models.generate_content(
                model=modelo,
                contents=[
                    self._types.Part.from_bytes(data=audio, mime_type=mime),
                    self._types.Part.from_text(text=instruccion),
                ],
                config=self._types.GenerateContentConfig(temperature=0),
            )
        except Exception as e:
            raise ErrorIA(f"Vertex AI (transcripción): {type(e).__name__}") from e
        if r.usage_metadata:
            self.contar_tokens(
                modelo,
                r.usage_metadata.prompt_token_count or 0,
                r.usage_metadata.candidates_token_count or 0,
            )
        return (r.text or "").strip()

    def sintetizar(self, texto: str, *, idioma: str = "es") -> bytes:
        from google.auth.transport.requests import AuthorizedSession

        lengua = "en-GB" if idioma == "en" else "es-ES"
        peticion = {
            "input": {"text": texto},
            "voice": {
                "languageCode": lengua,
                "name": f"{lengua}-Chirp3-HD-{self.cfg.voz_entrenador}",
            },
            "audioConfig": {"audioEncoding": "MP3"},
        }
        try:
            r = AuthorizedSession(self._credenciales).post(
                self.cfg.tts_url, json=peticion, timeout=20
            )
            r.raise_for_status()
            return base64.b64decode(r.json()["audioContent"])
        except Exception as e:
            raise ErrorIA(f"Text-to-Speech: {type(e).__name__}") from e

    @asynccontextmanager
    async def conversar(self, sistema: str, *, idioma: str = "es"):
        t = self._types
        config = t.LiveConnectConfig(
            response_modalities=[t.Modality.AUDIO],
            system_instruction=sistema,
            speech_config=t.SpeechConfig(
                voice_config=t.VoiceConfig(
                    prebuilt_voice_config=t.PrebuiltVoiceConfig(voice_name=self.cfg.voz_entrenador)
                ),
                language_code="en-GB" if idioma == "en" else "es-ES",
            ),
            input_audio_transcription=t.AudioTranscriptionConfig(),
            output_audio_transcription=t.AudioTranscriptionConfig(),
            # El turno lo marca quien llama: así decide también cuándo se interrumpe
            realtime_input_config=t.RealtimeInputConfig(
                automatic_activity_detection=t.AutomaticActivityDetection(disabled=True)
            ),
        )
        conexion = self._cliente.aio.live.connect(model=self.cfg.llm_modelo_voz, config=config)
        try:
            sesion = await conexion.__aenter__()
        except Exception as e:
            raise ErrorIA(f"Vertex AI (voz): {type(e).__name__}") from e
        try:
            yield _ConversacionVertex(sesion, t)
        finally:
            try:
                await conexion.__aexit__(None, None, None)
            except Exception:  # noqa: BLE001 - la conexión puede estar ya cerrada
                pass

    def embeddings(self, textos: list[str], *, tarea: str | None = None) -> list[list[float]]:
        config = self._types.EmbedContentConfig(
            output_dimensionality=self.cfg.embeddings_dimension, task_type=tarea
        )
        try:
            r = self._cliente_embeddings.models.embed_content(
                model=self.cfg.embeddings_modelo, contents=textos, config=config
            )
        except Exception as e:
            raise ErrorIA(f"Vertex AI (embeddings): {e}") from e
        return [e.values for e in r.embeddings]


class _ConversacionVertex(ConversacionVoz):
    def __init__(self, sesion: Any, tipos: Any) -> None:
        self._s, self._t = sesion, tipos
        self._mime = f"audio/pcm;rate={FRECUENCIA_ENTRADA}"

    async def audio(self, pcm: bytes) -> None:
        await self._s.send_realtime_input(audio=self._t.Blob(data=pcm, mime_type=self._mime))

    async def empieza(self) -> None:
        await self._s.send_realtime_input(activity_start=self._t.ActivityStart())

    async def termina(self) -> None:
        await self._s.send_realtime_input(activity_end=self._t.ActivityEnd())

    async def decir(self, texto: str) -> None:
        contenido = self._t.Content(role="user", parts=[self._t.Part(text=texto)])
        await self._s.send_client_content(turns=contenido, turn_complete=True)

    async def anotar(self, texto: str) -> None:
        contenido = self._t.Content(role="user", parts=[self._t.Part(text=texto)])
        await self._s.send_client_content(turns=contenido, turn_complete=False)

    async def eventos(self) -> AsyncIterator[EventoVoz]:
        try:
            while True:
                # `receive` termina con cada turno del modelo: se vuelve a llamar
                async for m in self._s.receive():
                    if m.go_away:
                        yield EventoVoz("fin")
                    sc = m.server_content
                    if sc is None:
                        continue
                    if sc.input_transcription and sc.input_transcription.text:
                        yield EventoVoz("oigo", texto=sc.input_transcription.text)
                    if sc.model_turn:
                        for parte in sc.model_turn.parts or []:
                            if parte.inline_data and parte.inline_data.data:
                                yield EventoVoz("audio", audio=parte.inline_data.data)
                    if sc.output_transcription and sc.output_transcription.text:
                        yield EventoVoz("digo", texto=sc.output_transcription.text)
                    if sc.interrupted:
                        yield EventoVoz("cortado")
                    if sc.turn_complete:
                        yield EventoVoz("turno")
        except Exception as e:
            raise ErrorIA(f"Vertex AI (voz): {type(e).__name__}") from e


class ClienteCompatibleOpenAI(ClienteIA):
    """Cualquier proveedor que implemente /chat/completions y /embeddings."""

    def __init__(self, cfg: Ajustes | None = None, timeout: float = 60.0) -> None:
        super().__init__(cfg)
        self._http = httpx.Client(
            base_url=self.cfg.llm_base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {self.cfg.llm_api_key}"},
            timeout=timeout,
        )

    def completar(
        self,
        mensajes: list[dict[str, str]],
        *,
        modelo: str | None = None,
        temperatura: float = 0.0,
        json_salida: bool = False,
    ) -> str:
        cuerpo: dict[str, Any] = {
            "model": modelo or self.cfg.llm_modelo,
            "messages": mensajes,
            "temperature": temperatura,
        }
        if json_salida:
            cuerpo["response_format"] = {"type": "json_object"}
        r = self._http.post("/chat/completions", json=cuerpo)
        if r.status_code >= 400:
            raise ErrorIA(f"LLM {r.status_code}: {r.text[:300]}")
        datos = r.json()
        uso = datos.get("usage") or {}
        self.contar_tokens(
            cuerpo["model"], uso.get("prompt_tokens", 0), uso.get("completion_tokens", 0)
        )
        return datos["choices"][0]["message"]["content"]

    def embeddings(self, textos: list[str], *, tarea: str | None = None) -> list[list[float]]:
        r = self._http.post(
            "/embeddings",
            json={
                "model": self.cfg.embeddings_modelo,
                "input": textos,
                "dimensions": self.cfg.embeddings_dimension,
            },
        )
        if r.status_code >= 400:
            raise ErrorIA(f"Embeddings {r.status_code}: {r.text[:300]}")
        datos = sorted(r.json()["data"], key=lambda d: d["index"])
        return [d["embedding"] for d in datos]


def convertir_mensajes(mensajes: list[dict[str, str]]) -> tuple[str | None, list[dict]]:
    """Pasa mensajes estilo OpenAI al formato de Gemini (instrucción de sistema aparte)."""
    sistema = "\n\n".join(m["content"] for m in mensajes if m["role"] == "system") or None
    contenidos = [
        {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
        for m in mensajes
        if m["role"] != "system"
    ]
    return sistema, contenidos


def _credenciales_servicio(ruta: Path):
    from google.oauth2 import service_account

    return service_account.Credentials.from_service_account_file(
        str(ruta), scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )


@lru_cache
def cliente_ia() -> ClienteIA:
    proveedor = ajustes().llm_proveedor
    if proveedor == "vertex":
        return ClienteVertex()
    if proveedor == "openai":
        return ClienteCompatibleOpenAI()
    raise ErrorIA(f"LLM_PROVEEDOR desconocido: {proveedor}")
