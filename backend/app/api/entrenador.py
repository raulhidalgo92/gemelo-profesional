# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Entrenador: qué practicar, la entrevista simulada y su valoración."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import IA, SesionDB, UsuarioActual
from app.servicios import cv, entrenador, seguridad
from app.servicios.entrenador import ErrorEntrenador, Opcion, Tipo
from gemelo_core.ia import ClienteIA, ErrorIA
from gemelo_core.modelos import Entrevista, Gemelo

router = APIRouter()

# Cada práctica son unas siete llamadas al modelo de lenguaje: se limita por usuario
limite_llamadas = seguridad.Limitador(maximo=150, segundos=3600)
# Escuchar al entrenador no gasta llamadas de la práctica
limite_voz = seguridad.Limitador(maximo=300, segundos=3600)

ERRORES = {
    "no_encontrado": status.HTTP_404_NOT_FOUND,
    "no_es_tu_turno": status.HTTP_409_CONFLICT,
    "turno_no_valido": status.HTTP_409_CONFLICT,
    "sin_respuestas": status.HTTP_409_CONFLICT,
    "formato_no_valido": status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    "audio_grande": status.HTTP_413_CONTENT_TOO_LARGE,
    "sin_voz": status.HTTP_422_UNPROCESSABLE_CONTENT,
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
        turnos=[Turno(**t) for t in e.turnos or []],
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
def voz(practica_id: int, n: int, usuario: UsuarioActual, s: SesionDB, ia: IA) -> Response:
    """El mensaje número `n` del entrenador leído en voz alta (MP3). El navegador lo guarda
    en su caché: escucharlo otra vez no vuelve a pedirlo."""
    _, e = _practica(s, usuario, practica_id)
    if ia is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "ia_no_disponible")
    if not limite_voz.permitir(str(usuario.id)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "demasiadas_practicas")
    try:
        texto, idioma = entrenador.para_leer(usuario, e, n)
        audio = ia.sintetizar(texto, idioma=idioma)
    except (ErrorEntrenador, ErrorIA) as err:
        raise _error(err) from err
    return Response(
        audio, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=86400"}
    )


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
