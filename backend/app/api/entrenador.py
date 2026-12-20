# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Entrenador: qué practicar, la entrevista simulada y su valoración."""

import asyncio
import json
import logging
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import (
    APIRouter,
    Form,
    HTTPException,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import COOKIE_SESION, IA, Fabrica, SesionDB, UsuarioActual
from app.servicios import cv, entrenador, seguridad, vivo
from app.servicios.cuentas import usuario_de_sesion
from app.servicios.entrenador import ErrorEntrenador, Opcion, Tipo
from gemelo_core.config import ajustes
from gemelo_core.ia import ClienteIA, ConversacionVoz, ErrorIA
from gemelo_core.modelos import Entrevista, Gemelo

log = logging.getLogger(__name__)

router = APIRouter()

# Cada práctica son unas siete llamadas al modelo de lenguaje: se limita por usuario
limite_llamadas = seguridad.Limitador(maximo=150, segundos=3600)
# Escuchar al entrenador no gasta llamadas de la práctica
limite_voz = seguridad.Limitador(maximo=300, segundos=3600)
# Conversaciones por voz (cada conexión dura como mucho unos diez minutos)
limite_vivo = seguridad.Limitador(maximo=30, segundos=3600)
# Trozo de voz más grande que se acepta del navegador (unos 2 s de audio)
MAX_TROZO = 64 * 1024

ERRORES = {
    "no_encontrado": status.HTTP_404_NOT_FOUND,
    "no_es_tu_turno": status.HTTP_409_CONFLICT,
    "turno_no_valido": status.HTTP_409_CONFLICT,
    "sin_respuestas": status.HTTP_409_CONFLICT,
    "formato_no_valido": status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    "audio_grande": status.HTTP_413_CONTENT_TOO_LARGE,
    "sin_voz": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "respuesta_vacia": status.HTTP_422_UNPROCESSABLE_CONTENT,
    # Documento adjunto
    "archivo_grande": status.HTTP_413_CONTENT_TOO_LARGE,
    "formato_no_admitido": status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    "archivo_ilegible": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "sin_texto": status.HTTP_422_UNPROCESSABLE_CONTENT,
}


class UltimaPractica(BaseModel):
    id: int
    estado: Literal["en_curso", "terminada"]
    respondidas: int
    total: int
    # De 0 a 5 (con una práctica terminada) o, en inglés, el nivel MCER
    nota: float | None
    nivel: str | None
    demostrada: bool
    cuando: datetime


class OpcionSalida(BaseModel):
    tipo: Tipo
    referencia: str
    titulo: str
    detalle: str
    empresa: str | None
    horas: int | None
    # falta | cv | practicada | demostrada (en las ofertas, None)
    estado: str | None
    ultima: UltimaPractica | None


class EntrenadorSalida(BaseModel):
    # None: el usuario todavía no ha elegido destino (solo puede practicar lo de su CV)
    destino: str | None
    practicadas: int
    demostradas: int
    en_curso: int
    ofertas: list[OpcionSalida]
    competencias: list[OpcionSalida]
    formaciones: list[OpcionSalida]


class Turno(BaseModel):
    rol: Literal["entrenador", "usuario"]
    texto: str
    # Número de pregunta (desde 0) que hace o responde; None en el cierre
    n: int | None = None
    # Pregunta del usuario antes de empezar («¿Qué me vas a preguntar?»)
    previo: bool = False
    # Valoración del usuario a la pregunta del entrenador
    voto: Literal["si", "no"] | None = None
    # Respuesta dictada: «Transcrito de tu voz»
    voz: bool = False
    # Nombre del documento que adjuntó a su respuesta (su texto no se devuelve)
    adjunto: str | None = None


class PreguntaValorada(BaseModel):
    pregunta: str
    tema: str
    # STAR (situación, tarea, acción, resultado) o, en inglés, comprensión, gramática,
    # vocabulario y fluidez
    criterios: list[bool]
    puntuacion: float
    consejo: str


class Resultado(BaseModel):
    titular: str
    detalle: str
    # Respondió a las cinco: solo entonces cuenta en el gemelo
    completa: bool
    nota: float
    nivel: str | None
    # Competencias que pasan a demostradas y nivel de inglés que se guarda en el gemelo
    demostradas: list[str]
    nivel_al_gemelo: str | None
    preguntas: list[PreguntaValorada]


class PracticaSalida(BaseModel):
    id: int
    tipo: Tipo
    referencia: str
    titulo: str
    estado: Literal["en_curso", "terminada"]
    respondidas: int
    total: int
    turnos: list[Turno]
    resultado: Resultado | None


class EmpezarEntrada(BaseModel):
    tipo: Tipo
    referencia: Annotated[str, Field(min_length=1, max_length=255)]
    # El usuario preguntó antes «¿Qué me vas a preguntar?»
    previa: bool = False
    # O escribió algo en la caja antes de empezar
    texto: Annotated[str | None, Field(min_length=1, max_length=4000)] = None


class RespuestaEntrada(BaseModel):
    texto: Annotated[str, Field(min_length=1, max_length=4000)]
    # Edita su mensaje número `desde`: la conversación sigue desde ahí
    desde: Annotated[int | None, Field(ge=0)] = None
    # La dictó (transcrita en `/transcribir`)
    voz: bool = False


class TranscripcionSalida(BaseModel):
    texto: str


class VotoEntrada(BaseModel):
    voto: Literal["si", "no"] | None


def _ultima(e: Entrevista | None) -> UltimaPractica | None:
    if e is None:
        return None
    v = e.valoracion or {}
    return UltimaPractica(
        id=e.id,
        estado=e.estado,  # type: ignore[arg-type]
        respondidas=entrenador.respondidas(e),
        total=entrenador.PREGUNTAS,
        nota=e.nota_global,
        nivel=v.get("nivel"),
        demostrada=bool(v.get("demostradas")),
        cuando=e.actualizado_en,
    )


def _opcion(o: Opcion) -> OpcionSalida:
    return OpcionSalida(
        tipo=o.tipo,
        referencia=o.referencia,
        titulo=o.titulo,
        detalle=o.detalle,
        empresa=o.empresa,
        horas=o.horas,
        estado=o.estado,
        ultima=_ultima(o.ultima),
    )


def _salida(e: Entrevista) -> PracticaSalida:
    v = e.valoracion
    resultado = None
    if v:
        preguntas = [p for p, _ in entrenador.pares(e, para_mostrar=True)]
        resultado = Resultado(
            titular=v["titular"],
            detalle=v["detalle"],
            completa=v["completa"],
            nota=e.nota_global or 0,
            nivel=v.get("nivel"),
            demostradas=v.get("demostradas", []),
            nivel_al_gemelo=v.get("nivel_al_gemelo"),
            preguntas=[
                PreguntaValorada(pregunta=preguntas[i] if i < len(preguntas) else "", **p)
                for i, p in enumerate(v["preguntas"])
            ],
        )
    return PracticaSalida(
        id=e.id,
        tipo=e.tipo,  # type: ignore[arg-type]
        referencia=e.referencia,
        titulo=e.titulo,
        estado=e.estado,  # type: ignore[arg-type]
        respondidas=entrenador.respondidas(e),
        total=entrenador.PREGUNTAS,
        turnos=[
            Turno(**{**t, "adjunto": t["adjunto"]["nombre"] if t.get("adjunto") else None})
            for t in e.turnos or []
        ],
        resultado=resultado,
    )


def _practica(s: SesionDB, usuario, practica_id: int) -> tuple[Gemelo, Entrevista]:
    """La práctica, solo si es del usuario (si no, 404: no se revela que existe)."""
    gemelo = s.scalar(select(Gemelo).where(Gemelo.usuario_id == usuario.id))
    e = s.get(Entrevista, practica_id)
    if gemelo is None or e is None or e.gemelo_id != gemelo.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "practica_no_encontrada")
    return gemelo, e


def _con_ia(ia: ClienteIA | None, usuario) -> ClienteIA:
    if ia is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "ia_no_disponible")
    if not limite_llamadas.permitir(str(usuario.id)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "demasiadas_practicas")
    return ia


def _error(e: ErrorEntrenador | ErrorIA) -> HTTPException:
    if isinstance(e, ErrorIA):
        return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "ia_no_disponible")
    return HTTPException(ERRORES.get(e.codigo, status.HTTP_400_BAD_REQUEST), e.codigo)


@router.get("")
def opciones(usuario: UsuarioActual, s: SesionDB) -> EntrenadorSalida:
    """Qué se puede practicar, con la última práctica de cada cosa."""
    gemelo = cv.gemelo_de(s, usuario)
    o = entrenador.opciones(s, gemelo)
    return EntrenadorSalida(
        destino=o.destino,
        practicadas=o.practicadas,
        demostradas=o.demostradas,
        en_curso=o.en_curso,
        ofertas=[_opcion(x) for x in o.ofertas],
        competencias=[_opcion(x) for x in o.competencias],
        formaciones=[_opcion(x) for x in o.formaciones],
    )


@router.post("/practicas", status_code=status.HTTP_201_CREATED)
def empezar(entrada: EmpezarEntrada, usuario: UsuarioActual, s: SesionDB, ia: IA) -> PracticaSalida:
    """Empieza una práctica: prepara las preguntas y devuelve la primera."""
    cliente = _con_ia(ia, usuario)
    gemelo = cv.gemelo_de(s, usuario)
    try:
        objetivo = entrenador.objetivo(s, gemelo, entrada.tipo, entrada.referencia)
        e = entrenador.empezar(s, cliente, usuario, gemelo, objetivo, entrada.previa, entrada.texto)
    except (ErrorEntrenador, ErrorIA) as err:
        s.rollback()
        raise _error(err) from err
    s.commit()
    return _salida(e)


@router.get("/practicas/{practica_id}")
def practica(practica_id: int, usuario: UsuarioActual, s: SesionDB) -> PracticaSalida:
    return _salida(_practica(s, usuario, practica_id)[1])


@router.post("/practicas/{practica_id}/respuestas")
def responder(
    practica_id: int, entrada: RespuestaEntrada, usuario: UsuarioActual, s: SesionDB, ia: IA
) -> PracticaSalida:
    """Guarda la respuesta y devuelve la siguiente pregunta o, tras la quinta, el cierre."""
    gemelo, e = _practica(s, usuario, practica_id)
    cliente = _con_ia(ia, usuario)
    try:
        entrenador.responder(
            s, cliente, usuario, gemelo, e, entrada.texto.strip(), entrada.desde, entrada.voz
        )
    except (ErrorEntrenador, ErrorIA) as err:
        s.rollback()
        raise _error(err) from err
    s.commit()
    return _salida(e)


@router.post("/practicas/{practica_id}/respuestas/adjunto")
async def responder_con_adjunto(
    practica_id: int,
    archivo: UploadFile,
    usuario: UsuarioActual,
    s: SesionDB,
    ia: IA,
    texto: Annotated[str, Form(max_length=4000)] = "",
    desde: Annotated[int | None, Form(ge=0)] = None,
) -> PracticaSalida:
    """Una respuesta con un documento que la respalda (un certificado, un informe…). Del
    documento se guarda solo el texto, sin datos de contacto; el archivo se descarta."""
    gemelo, e = _practica(s, usuario, practica_id)
    cliente = _con_ia(ia, usuario)
    contenido = await archivo.read(entrenador.MAX_ADJUNTO + 1)
    try:
        adjunto = entrenador.leer_adjunto(contenido, archivo.filename or "")
        entrenador.responder(s, cliente, usuario, gemelo, e, texto.strip(), desde, adjunto=adjunto)
    except (ErrorEntrenador, ErrorIA) as err:
        s.rollback()
        raise _error(err) from err
    finally:
        del contenido
    s.commit()
    return _salida(e)


@router.post("/practicas/{practica_id}/transcribir")
async def transcribir(
    practica_id: int, audio: UploadFile, usuario: UsuarioActual, s: SesionDB, ia: IA
) -> TranscripcionSalida:
    """Pasa a texto una respuesta dictada. El audio se procesa en memoria y se descarta."""
    _, e = _practica(s, usuario, practica_id)
    cliente = _con_ia(ia, usuario)
    contenido = await audio.read(entrenador.MAX_AUDIO + 1)
    try:
        texto = entrenador.transcribir(cliente, e, contenido, audio.content_type or "")
    except (ErrorEntrenador, ErrorIA) as err:
        raise _error(err) from err
    finally:
        del contenido
    return TranscripcionSalida(texto=texto)


@router.get("/practicas/{practica_id}/turnos/{n}/voz")
async def voz(practica_id: int, n: int, usuario: UsuarioActual, s: SesionDB, ia: IA) -> Response:
    """El mensaje número `n` del entrenador leído en voz alta, con la misma voz que la
    conversación: llega en WAV a medida que se genera. Si ese modelo no responde, se lee con
    el servicio de voz (MP3). El navegador lo guarda en su caché: escucharlo otra vez no
    vuelve a pedirlo."""
    _, e = _practica(s, usuario, practica_id)
    if ia is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "ia_no_disponible")
    if not limite_voz.permitir(str(usuario.id)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "demasiadas_practicas")
    cache = {"Cache-Control": "private, max-age=86400"}
    try:
        texto, idioma = entrenador.para_leer(usuario, e, n)
    except ErrorEntrenador as err:
        raise _error(err) from err
    try:
        return StreamingResponse(
            await vivo.leer(ia, texto, idioma), media_type="audio/wav", headers=cache
        )
    except ErrorIA as err:
        log.warning("Lectura con el modelo de voz no disponible: %s", err)
    try:
        audio = await run_in_threadpool(ia.sintetizar, texto, idioma=idioma)
    except ErrorIA as err:
        raise _error(err) from err
    return Response(audio, media_type="audio/mpeg", headers=cache)


@router.post("/practicas/{practica_id}/terminar")
def terminar(practica_id: int, usuario: UsuarioActual, s: SesionDB, ia: IA) -> PracticaSalida:
    """Valora la práctica. Completa, lo demostrado pasa al gemelo; si se termina antes de
    tiempo, la valoración es parcial y no cambia el gemelo."""
    gemelo, e = _practica(s, usuario, practica_id)
    cliente = _con_ia(ia, usuario)
    try:
        entrenador.terminar(s, cliente, usuario, gemelo, e)
    except (ErrorEntrenador, ErrorIA) as err:
        s.rollback()
        raise _error(err) from err
    s.commit()
    return _salida(e)


@router.put("/practicas/{practica_id}/turnos/{n}/voto", status_code=status.HTTP_204_NO_CONTENT)
def votar(practica_id: int, n: int, entrada: VotoEntrada, usuario: UsuarioActual, s: SesionDB):
    """El usuario valora una pregunta del entrenador (sirve para evaluar las preguntas)."""
    _, e = _practica(s, usuario, practica_id)
    turnos = list(e.turnos or [])
    if not (0 <= n < len(turnos)) or turnos[n]["rol"] != "entrenador":
        raise HTTPException(status.HTTP_409_CONFLICT, "turno_no_valido")
    turnos[n] = {**turnos[n], "voto": entrada.voto}
    e.turnos = turnos
    s.commit()


# ---------------------------------------------------------------------------
# Conversación por voz en tiempo real
# ---------------------------------------------------------------------------

# Códigos de cierre propios (4000-4999): el navegador sabe qué ha pasado
CIERRE_RECONECTAR = 4000  # el proveedor corta (unos diez minutos): se abre otra conexión
CIERRE = {
    "sin_sesion": 4401,
    "origen": 4403,
    "practica_no_encontrada": 4404,
    "no_es_tu_turno": 4409,
    "demasiadas_practicas": 4429,
    "ia_no_disponible": 4503,
}


def _origen_permitido(origen: str | None) -> bool:
    """La sesión va en una cookie, que el navegador manda también a un WebSocket abierto
    desde otra web: solo se aceptan conexiones desde la propia aplicación."""
    if origen is None:  # no viene de un navegador
        return True
    cfg = ajustes()
    publica = urlsplit(cfg.url_publica)
    permitidos = {f"{publica.scheme}://{publica.netloc}", *cfg.lista_cors}
    return origen.rstrip("/") in permitidos


@router.websocket("/practicas/{practica_id}/vivo")
async def conversar(
    ws: WebSocket, practica_id: int, fabrica: Fabrica, ia: IA, leer: bool = False
) -> None:
    """La entrevista conversada. Del navegador llegan trozos de voz (PCM de 16 bits a 16 kHz)
    y los avisos `{"tipo": "habla"}` y `{"tipo": "calla"}`; el backend devuelve la voz del
    entrenador (PCM a 24 kHz) y mensajes JSON: lo que se va oyendo y diciendo (`oigo`,
    `digo`), `cortado` si el usuario le interrumpe, la práctica actualizada al cerrarse cada
    intercambio (`practica`) y `fin` tras el cierre. Con `leer`, el entrenador empieza
    diciendo en voz alta la pregunta pendiente. La voz no se guarda ni se registra."""
    if not _origen_permitido(ws.headers.get("origin")):
        await ws.close(CIERRE["origen"])
        return
    with fabrica() as s:
        token = ws.cookies.get(COOKIE_SESION)
        usuario = usuario_de_sesion(s, token) if token else None
        if usuario is None:
            await ws.close(CIERRE["sin_sesion"])
            return
        gemelo = s.scalar(select(Gemelo).where(Gemelo.usuario_id == usuario.id))
        e = s.get(Entrevista, practica_id)
        if gemelo is None or e is None or e.gemelo_id != gemelo.id:
            await ws.close(CIERRE["practica_no_encontrada"])
            return
        if ia is None:
            await ws.close(CIERRE["ia_no_disponible"])
            return
        try:
            conv = vivo.Conversacion(usuario, e, leer)
        except ErrorEntrenador:
            await ws.close(CIERRE["no_es_tu_turno"])
            return
        if not limite_vivo.permitir(str(usuario.id)):
            await ws.close(CIERRE["demasiadas_practicas"])
            return

    await ws.accept()
    try:
        async with ia.conversar(conv.instrucciones, idioma=conv.idioma) as c:
            await ws.send_json({"tipo": "listo"})
            if conv.leer:
                await c.decir(conv.leer)
            # Las dos direcciones a la vez; cuando una acaba (o falla), se corta la otra
            tareas = [
                asyncio.create_task(_del_navegador(ws, c, conv)),
                asyncio.create_task(_del_modelo(ws, c, conv, fabrica, practica_id)),
            ]
            try:
                hechas, _ = await asyncio.wait(tareas, return_when=asyncio.FIRST_COMPLETED)
            finally:
                for t in tareas:
                    t.cancel()
                await asyncio.gather(*tareas, return_exceptions=True)
            for t in hechas:
                if not t.cancelled() and (err := t.exception()):
                    raise err
    except WebSocketDisconnect:
        pass  # el usuario ha cerrado la conversación
    except _Fin as fin:
        await _cerrar(ws, fin.args[0])
    except ErrorIA as err:
        log.warning("Conversación por voz interrumpida: %s", err)
        await _cerrar(ws, CIERRE["ia_no_disponible"])


class _Fin(Exception):
    """Termina la conversación con un código de cierre."""


async def _cerrar(ws: WebSocket, codigo: int) -> None:
    try:
        await ws.close(codigo)
    except RuntimeError:
        pass  # ya cerrado


async def _del_navegador(ws: WebSocket, c: ConversacionVoz, conv: vivo.Conversacion) -> None:
    hablando = False
    while True:
        m = await ws.receive()
        if m["type"] == "websocket.disconnect":
            raise WebSocketDisconnect(m.get("code", 1000))
        if m.get("bytes") is not None:
            if hablando and len(m["bytes"]) <= MAX_TROZO:
                await c.audio(m["bytes"])
            continue
        try:
            tipo = json.loads(m.get("text") or "{}").get("tipo")
        except (ValueError, AttributeError):
            continue
        if tipo == "habla" and not hablando:
            hablando = True
            await c.anotar(conv.nota)
            await c.empieza()
        elif tipo == "calla" and hablando:
            hablando = False
            await c.termina()


async def _del_modelo(
    ws: WebSocket, c: ConversacionVoz, conv: vivo.Conversacion, fabrica: Fabrica, practica_id: int
) -> None:
    async for ev in c.eventos():
        if ev.tipo == "audio":
            await ws.send_bytes(ev.audio)
        elif ev.tipo == "oigo":
            oido = conv.oigo(ev.texto)
            if not conv.eco:  # su propia voz colándose por el micrófono no se enseña
                await ws.send_json({"tipo": "oigo", "texto": oido})
        elif ev.tipo == "digo":
            dicho = conv.digo(ev.texto)
            if not conv.leyendo:
                await ws.send_json({"tipo": "digo", "texto": dicho})
        elif ev.tipo == "fin":
            raise _Fin(CIERRE_RECONECTAR)
        else:  # el entrenador ha terminado de hablar o le han cortado
            if ev.tipo == "cortado":
                await ws.send_json({"tipo": "cortado"})
            nuevos = conv.cerrar_turno(cortado=ev.tipo == "cortado")
            if conv.despedida:
                await c.decir(conv.despedida)
                conv.despedida = None
            # Si no había respuesta, se manda la práctica como estaba: lo oído y lo dicho en
            # ese turno desaparecen de la pantalla
            if nuevos or conv.ignorado:
                with fabrica() as s:
                    e = s.get(Entrevista, practica_id)
                    if e is None:
                        raise _Fin(CIERRE["practica_no_encontrada"])
                    if nuevos:
                        entrenador._guardar(e, list(conv.turnos), en_curso=True)
                        s.commit()
                    salida = _salida(e)
                await ws.send_json({"tipo": "practica", "practica": salida.model_dump(mode="json")})
            if conv.terminada and ev.tipo == "turno":
                await ws.send_json({"tipo": "fin"})
                raise _Fin(1000)
    # El proveedor ha cerrado sin avisar: el navegador abre otra conexión
    raise _Fin(CIERRE_RECONECTAR)
