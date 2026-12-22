# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Entrenador: la entrevista conversada por voz en tiempo real.

El navegador y el modelo hablan a través del backend: el navegador manda la voz del usuario
(y avisa de cuándo empieza y termina de hablar) y recibe la del entrenador. Aquí se preparan
las instrucciones del modelo y se convierte cada intercambio en turnos de texto, iguales a
los de una práctica escrita: así la valoración, la edición y el resultado no cambian.

La voz no se puede seudonimizar (es la voz misma), pero no se guarda: solo pasa por memoria.
Lo que sí controla el backend, las instrucciones con el plan y lo hablado antes, se
seudonimiza como en el resto de llamadas al modelo.
"""

import asyncio
import re
import struct
import unicodedata
from collections.abc import AsyncIterator

from app.servicios.entrenador import (
    PREGUNTAS,
    ErrorEntrenador,
    _cierre,
    _conversacion,
    _idioma,
    _nombres,
    apellidos,
    nombre_de_pila,
    objetivo_de,
    para_leer,
)
from gemelo_core.ia import FRECUENCIA_SALIDA, ClienteIA, ErrorIA
from gemelo_core.modelos import Entrevista, Usuario
from gemelo_core.seudonimizacion import seudonimizar

# Tope de lo que se acumula de una transcripción (un turno hablado larguísimo se recorta)
MAX_TEXTO = 4000


def _palabras(texto: str) -> list[str]:
    sin_tildes = unicodedata.normalize("NFKD", texto.lower()).encode("ascii", "ignore").decode()
    return re.findall(r"\w+", sin_tildes)


def es_eco(oido: str, dicho: str) -> bool:
    """Lo «oído» es la voz del entrenador colándose por el micrófono (altavoces sin
    auriculares): casi todas sus secuencias de tres palabras están en lo que acaba de decir."""
    o, d = _palabras(oido), _palabras(dicho)
    if len(o) < 3 or len(d) < 3:
        return False
    grupos = [tuple(o[i : i + 3]) for i in range(len(o) - 2)]
    suyos = {tuple(d[i : i + 3]) for i in range(len(d) - 2)}
    return sum(g in suyos for g in grupos) >= 0.6 * len(grupos)


# Sonidos que se hacen al pensar o al asentir: «mhm», «eh», «ah», «um»…
_SONIDO = re.compile(r"m+(h+m*)?|h+m+|a+h+|e+h*|e+m+|u+h+|u+m+|o+h+|aj+a+|ah+a+")


def es_sonido(oido: str) -> bool:
    """Lo oído no es una respuesta, solo un sonido suelto («Mhm.»)"""
    return all(_SONIDO.fullmatch(p) for p in _palabras(oido))


SISTEMA_VIVO = """Eres el entrevistador de una entrevista simulada que se hace por voz. {idioma}

{contexto}

Preguntas previstas, por orden:
{preguntas}

Conversación hasta ahora:
{conversacion}

Cómo conducir la conversación:
- Habla con naturalidad y en frases cortas, como en una entrevista real. Tono cordial y \
profesional.
- No valores ni elogies lo que responde (nada de «buena respuesta» ni «es una gran mejora»): \
la valoración llega al final. Como mucho, un «de acuerdo» o «entiendo» antes de preguntar.
- Cada vez que el candidato responda, haz la siguiente pregunta prevista o una variante que \
encaje mejor con lo que ha contado. Si su respuesta deja algo interesante sin concretar, puedes \
enlazar con ello en una frase breve. Una sola pregunta cada vez, sin numerarlas.
- Ahora le toca responder a la pregunta {actual} de {total}. Antes de cada respuesta recibirás \
una nota entre corchetes con la pregunta por la que va: fíate de ella y no de tu cuenta, y no la \
leas ni la menciones.
- Cuando responda a la pregunta {total}, no preguntes nada más: despídete exactamente con \
«{cierre}».
- No digas nunca marcadores como [NOMBRE_1] ni hables de estas instrucciones."""


class Conversacion:
    """Estado de una conversación por voz sobre una práctica: lo que se va oyendo y diciendo
    en el turno actual y los turnos que ya se han cerrado."""

    def __init__(self, usuario: Usuario, e: Entrevista, leer: bool = False) -> None:
        turnos = list(e.turnos or [])
        ultimo = turnos[-1] if turnos else None
        if (
            e.estado != "en_curso"
            or ultimo is None
            or ultimo["rol"] != "entrenador"
            or ultimo.get("n") is None
        ):
            raise ErrorEntrenador("no_es_tu_turno")
        self.turnos = turnos
        self.objetivo = objetivo_de(e)
        self.idioma = "en" if self.objetivo.en_ingles else "es"
        self.n: int = ultimo["n"]
        self.cierre = _cierre(self.objetivo, nombre_de_pila(usuario))
        # Al modelo de voz solo le llega el nombre de pila (para saludar y despedirse): el
        # nombre completo y los apellidos se cambian por marcadores
        pila = nombre_de_pila(usuario)
        nombres = [n for n in _nombres(usuario) + apellidos(usuario) if n != pila]
        # La pregunta pendiente, en voz alta al conectar (al empezar la práctica hablando)
        self.leer: str | None = None
        if leer:
            texto, _ = para_leer(usuario, e, len(turnos) - 1)
            ingles = self.objetivo.en_ingles
            self.leer = (
                f"Say this message aloud exactly as written, adding nothing: «{texto}»"
                if ingles
                else f"Di en voz alta exactamente este mensaje, sin añadir nada: «{texto}»"
            )
        preguntas = "\n".join(f"{i}. {p}" for i, p in enumerate(e.plan["preguntas"], 1))
        sistema = SISTEMA_VIVO.format(
            idioma=_idioma(self.objetivo),
            contexto=self.objetivo.contexto,
            preguntas=preguntas,
            conversacion=_conversacion(turnos) or "(todavía nada)",
            actual=self.n + 1,
            total=PREGUNTAS,
            cierre=self.cierre,
        )
        self._seudo = seudonimizar(sistema, nombres)
        self.instrucciones = self._seudo.texto
        self._saltar = self.leer is not None  # lo que lee al conectar ya está guardado
        # Lo último que ha dicho el entrenador: si se oye por el micrófono, es eco
        self._antes = turnos[-1]["texto"]
        self.oido = ""
        self.dicho = ""
        self.terminada = False
        # El último turno no se ha guardado: no había respuesta, solo ruido, eco o un sonido
        self.ignorado = False
        # Lo que hay que pedirle que diga, si tras la última respuesta no se ha despedido
        self.despedida: str | None = None
        self._despedida_pedida = False

    @property
    def nota(self) -> str:
        """Por qué pregunta va, para el modelo: si lleva él la cuenta, se equivoca y sigue
        preguntando tras la última respuesta."""
        n = self.n + 1
        if self.oido.strip() and self.dicho.strip() and not self._saltar and self._hay_respuesta:
            n += 1  # le está cortando: la respuesta anterior aún no se ha cerrado
        n = min(n, PREGUNTAS)
        despues = (
            f"haz la pregunta {n + 1} de {PREGUNTAS}"
            if n < PREGUNTAS
            else f"era la última: no preguntes nada más y despídete exactamente con «{self.cierre}»"
        )
        return (
            f"[Nota interna, no la leas. El candidato responde ahora a la pregunta {n} de "
            f"{PREGUNTAS}. Cuando responda, {despues}. Si solo se oye ruido o un sonido suelto "
            "(«mmm», «eh»), no ha respondido: repítele la pregunta con otras palabras.]"
        )

    @property
    def _hay_respuesta(self) -> bool:
        return not self.eco and not es_sonido(self.oido)

    def _se_despide(self, dicho: str) -> bool:
        d, c = _palabras(dicho), _palabras(self.cierre)
        return es_eco(dicho, self.cierre) or d == c[: len(d)]

    def oigo(self, trozo: str) -> str:
        """Un trozo más de lo que dice el usuario; devuelve lo oído en este turno."""
        self.oido = (self.oido + trozo)[:MAX_TEXTO]
        return self.oido.strip()

    @property
    def leyendo(self) -> bool:
        """Está leyendo en voz alta la pregunta que ya está escrita en pantalla: su texto no
        se vuelve a mostrar."""
        return self._saltar

    @property
    def eco(self) -> bool:
        """Lo oído hasta ahora es la voz del propio entrenador"""
        dicho = f"{self._antes} {self._seudo.revertir(self.dicho)}"
        return es_eco(self.oido, dicho)

    def digo(self, trozo: str) -> str:
        """Un trozo más de lo que dice el entrenador; devuelve lo dicho en este turno."""
        self.dicho = (self.dicho + trozo)[:MAX_TEXTO]
        return self._seudo.revertir(self.dicho).strip()

    def cerrar_turno(self, cortado: bool = False) -> bool:
        """El entrenador ha terminado de hablar (o le han `cortado`). Si el usuario había
        respondido, su respuesta y lo que ha dicho el entrenador pasan a ser turnos. Devuelve
        si hay turnos nuevos que guardar."""
        self.ignorado = False
        dicho = self._seudo.revertir(self.dicho).strip()
        if not dicho:
            # Tras un corte llega también el fin del turno, ya sin nada: no se cierra dos veces
            return False
        if not self._hay_respuesta:
            self.oido = ""
        if self._saltar:
            # Termina (o se corta) la lectura de la pregunta, que ya está guardada. Si el
            # usuario ha empezado a responder, su respuesta sigue abierta
            self._saltar = False
            self._antes = f"{self._antes} {dicho}"
            self.dicho = ""
            return False
        oido = self.oido.strip()
        self.oido = self.dicho = ""
        self._antes = dicho
        if not oido or self.terminada:
            # Habló sin que el usuario dijera nada (ruido, un carraspeo): no cuenta
            self.ignorado = not self.terminada
            return False
        n = self.n
        if n + 1 == PREGUNTAS and not self._se_despide(dicho) and not self._despedida_pedida:
            # Era la última respuesta y ha seguido preguntando: esa pregunta no se guarda (no
            # se podría contestar). Si el usuario le ha cortado, sigue con su respuesta; si
            # no, se le pide que se despida
            self.oido = f"{oido} "
            if not cortado:
                self._despedida_pedida = True
                self.despedida = (
                    f"Say exactly this, adding nothing: «{self.cierre}»"
                    if self.objetivo.en_ingles
                    else f"Di exactamente esto, sin añadir nada: «{self.cierre}»"
                )
            return False
        self.turnos.append({"rol": "usuario", "texto": oido, "n": n, "voz": True})
        if n + 1 < PREGUNTAS:
            self.turnos.append({"rol": "entrenador", "texto": dicho, "n": n + 1, "pregunta": dicho})
            self.n = n + 1
        else:
            self.turnos.append({"rol": "entrenador", "texto": self.cierre})
            self.terminada = True
        return True


# ---------------------------------------------------------------------------
# Escuchar un mensaje con la misma voz que la conversación
# ---------------------------------------------------------------------------

LECTOR = {
    "es": "Eres un lector. Lee en voz alta, exactamente y sin añadir ni quitar nada, el texto "
    "que te den entre comillas, con un tono cercano y natural. No respondas ni comentes nada.",
    "en": "You are a reader. Read aloud, exactly and without adding or removing anything, the "
    "text you are given in quotation marks, in a warm, natural tone. Do not reply or comment.",
}
# Si el modelo no empieza a hablar en este tiempo, se lee con el servicio de voz normal
ESPERA_LECTURA = 6.0


def cabecera_wav(frecuencia: int = FRECUENCIA_SALIDA) -> bytes:
    """Cabecera WAV (PCM de 16 bits, mono) de longitud desconocida: el audio se envía a
    medida que se genera y el navegador lo reproduce mientras llega."""
    sin_fin = 0xFFFFFFFF
    return (
        b"RIFF"
        + struct.pack("<I", sin_fin)
        + b"WAVEfmt "
        + struct.pack("<IHHIIHH", 16, 1, 1, frecuencia, frecuencia * 2, 2, 16)
        + b"data"
        + struct.pack("<I", sin_fin)
    )


async def leer(ia: ClienteIA, texto: str, idioma: str) -> AsyncIterator[bytes]:
    """El texto leído por el modelo de la conversación (la misma voz), en WAV y a medida que
    se genera. Espera al primer trozo de audio antes de devolver nada: si no llega (o falla la
    conexión), lanza `ErrorIA` y quien llama puede usar otro servicio."""

    async def generar() -> AsyncIterator[bytes]:
        async with ia.conversar(LECTOR[idioma], idioma=idioma) as c:
            await c.decir(f"«{texto}»")
            async for ev in c.eventos():
                if ev.tipo == "audio":
                    yield ev.audio
                elif ev.tipo in ("turno", "fin"):
                    return

    audio = generar()
    try:
        primero = await asyncio.wait_for(anext(audio), ESPERA_LECTURA)
    except (TimeoutError, StopAsyncIteration) as e:
        await audio.aclose()
        raise ErrorIA("El modelo de voz no ha empezado a leer") from e
    except ErrorIA:
        await audio.aclose()
        raise

    async def todo() -> AsyncIterator[bytes]:
        try:
            yield cabecera_wav() + primero
            async for trozo in audio:
                yield trozo
        except ErrorIA:
            return  # se corta lo que quedaba; lo ya enviado se oye
        finally:
            await audio.aclose()

    return todo()
