# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Empleo: ofertas abiertas para el destino del usuario y cuánto encaja en cada una."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import IA, SesionDB, UsuarioActual
from app.servicios import empleo, formacion, futuro, seguridad
from app.servicios.empleo import Encaje, OfertaEncaje
from app.servicios.futuro import titulo_corto
from gemelo_core.ia import ErrorIA
from gemelo_core.modelos import Gemelo, Ocupacion, Oferta

router = APIRouter()

POR_PAGINA = 20
MAX_PARECIDAS = 3
# Cada oferta pegada son varias llamadas al modelo de lenguaje: se limita por usuario
limite_pegadas = seguridad.Limitador(maximo=20, segundos=3600)


class OfertaSalida(BaseModel):
    id: int
    titulo: str
    empresa: str | None
    lugar: str | None
    publicada_en: date | None
    # Competencias que pide la oferta y cuántas cubre ya el usuario
    cubiertas: int
    competencias_total: int


class OfertasSalida(BaseModel):
    # None: el usuario todavía no ha elegido destino
    destino: str | None
    # Curso por el que se filtra: solo las ofertas que piden algo de lo que enseña
    curso: str | None = None
    total: int
    provincias: list[str]
    ofertas: list[OfertaSalida]


class CompetenciaCubierta(BaseModel):
    titulo: str
    # Competencia del usuario que la cubre (explicación del encaje)
    por: str


class EncajeSalida(BaseModel):
    cubiertas: int
    competencias_total: int
    tiene: list[CompetenciaCubierta]
    faltan: list[str]
    # Cursos del SEPE que cubren lo que falta
    cursos: int
    parecidas: list[OfertaSalida]


class OfertaDetalle(EncajeSalida, OfertaSalida):
    fuente: str
    url: str | None
    # La oferta se ha retirado de la web de su fuente (el enlace ya no lleva a ella)
    retirada: bool = False
    salario: str | None
    jornada: str | None
    contrato: str | None


class PegadaEntrada(BaseModel):
    texto: Annotated[str, Field(min_length=40, max_length=20_000)]


class PegadaSalida(EncajeSalida):
    # Puesto que se deduce del texto (None: no se reconoce)
    titulo: str | None


def _salida(o: OfertaEncaje) -> OfertaSalida:
    return OfertaSalida(
        id=o.id,
        titulo=empleo.titulo_legible(o.titulo),
        empresa=empleo.empresa_visible(o.empresa),
        lugar=empleo.lugar(o.ubicacion, o.provincia),
        publicada_en=o.publicada_en,
        cubiertas=o.cubiertas,
        competencias_total=o.total,
    )


def _gemelo_y_destino(s: SesionDB, usuario) -> tuple[Gemelo | None, Ocupacion | None]:
    gemelo = s.scalar(select(Gemelo).where(Gemelo.usuario_id == usuario.id))
    destino = s.get(Ocupacion, gemelo.destino_uri) if gemelo and gemelo.destino_uri else None
    return gemelo, destino


@router.get("/ofertas")
def ofertas(
    usuario: UsuarioActual,
    s: SesionDB,
    provincia: Annotated[str | None, Query(max_length=128)] = None,
    curso: Annotated[str | None, Query(max_length=64)] = None,
    desde: Annotated[int, Query(ge=0)] = 0,
) -> OfertasSalida:
    """Ofertas de la familia profesional del destino, de la que más encaja a la que menos.

    Con `curso`, solo las que piden algo de lo que enseña ese curso de la ruta de Formación
    (las mismas que cuenta su página)."""
    gemelo, destino = _gemelo_y_destino(s, usuario)
    if destino is None:
        return OfertasSalida(destino=None, total=0, provincias=[], ofertas=[])
    lista = empleo.ofertas_para(s, gemelo.id, destino.grupo_isco) if destino.grupo_isco else []
    nombre_curso = None
    if curso:
        elegido = next(
            (c for c in formacion.ruta(s, gemelo, destino).cursos if c.codigo == curso), None
        )
        if elegido is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "curso_fuera_de_ruta")
        nombre_curso = elegido.denominacion
        lista = [o for o in lista if o.id in elegido.ids_ofertas]
    provincias = sorted({o.provincia for o in lista if o.provincia})
    if provincia:
        lista = [o for o in lista if o.provincia == provincia]
    return OfertasSalida(
        destino=titulo_corto(destino.titulo),
        curso=nombre_curso,
        total=len(lista),
        provincias=provincias,
        ofertas=[_salida(o) for o in lista[desde : desde + POR_PAGINA]],
    )


@router.get("/ofertas/{oferta_id}")
def oferta(oferta_id: int, usuario: UsuarioActual, s: SesionDB) -> OfertaDetalle:
    """Una oferta: cuánto encaja, por qué, y otras parecidas para seguir mirando."""
    gemelo, destino = _gemelo_y_destino(s, usuario)
    fila = s.get(Oferta, oferta_id)
    if gemelo is None or fila is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "oferta_no_encontrada")
    encaje = _encaje(s, gemelo, destino, empleo.encaje(s, gemelo.id, fila.id), fila.ocupacion_uri)
    encaje.parecidas = [o for o in encaje.parecidas if o.id != fila.id][:MAX_PARECIDAS]
    retirada = (
        fila.fuente in empleo.FUENTES_A_COMPROBAR
        and fila.url is not None
        and not empleo.enlace_publicado(fila.url)
    )
    if destino is not None:
        # Los mismos cursos que salen al filtrar Formación por esta oferta
        r = formacion.ruta(s, gemelo, destino)
        encaje.cursos = len(formacion.cursos_de_oferta(s, r, fila.id))
    return OfertaDetalle(
        **encaje.model_dump(),
        id=fila.id,
        titulo=empleo.titulo_legible(fila.titulo),
        empresa=empleo.empresa_visible(fila.empresa),
        lugar=empleo.lugar(fila.ubicacion, fila.provincia),
        publicada_en=fila.publicada_en,
        fuente=fila.fuente,
        url=None if retirada else fila.url,
        retirada=retirada,
        salario=empleo.salario(fila.salario_min, fila.salario_max, fila.salario_periodo),
        jornada=empleo.jornada(fila.texto),
        contrato=empleo.contrato(fila.texto),
    )


@router.post("/pegada")
def pegada(datos: PegadaEntrada, usuario: UsuarioActual, s: SesionDB, ia: IA) -> PegadaSalida:
    """Cuánto encaja una oferta de otro sitio. El texto no se guarda."""
    gemelo, destino = _gemelo_y_destino(s, usuario)
    if gemelo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "sin_gemelo")
    if ia is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "ia_no_disponible")
    if not limite_pegadas.permitir(str(usuario.id)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "demasiadas_pegadas")
    try:
        ocupacion_uri, uris = empleo.analizar_pegada(s, ia, datos.texto)
    except ErrorIA as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "ia_no_disponible") from e
    if not uris:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "sin_competencias")
    ocupacion = s.get(Ocupacion, ocupacion_uri) if ocupacion_uri else None
    encaje = _encaje(s, gemelo, destino, empleo.encaje_con(s, gemelo.id, uris), ocupacion_uri)
    encaje.parecidas = encaje.parecidas[:MAX_PARECIDAS]
    return PegadaSalida(
        **encaje.model_dump(), titulo=titulo_corto(ocupacion.titulo) if ocupacion else None
    )


def _encaje(
    s: SesionDB,
    gemelo: Gemelo,
    destino: Ocupacion | None,
    encaje: Encaje,
    ocupacion_uri: str | None,
) -> EncajeSalida:
    """Lo común a una oferta guardada y a una pegada: el encaje, por qué y qué hacer."""
    ocupacion = destino or (s.get(Ocupacion, ocupacion_uri) if ocupacion_uri else None)
    isco = ocupacion.grupo_isco if ocupacion else None
    otras = empleo.ofertas_para(s, gemelo.id, isco) if isco else []
    return EncajeSalida(
        cubiertas=len(encaje.tiene),
        competencias_total=len(encaje.tiene) + len(encaje.faltan),
        tiene=[CompetenciaCubierta(titulo=t, por=por) for t, por in encaje.tiene],
        faltan=[titulo for _, titulo in encaje.faltan],
        cursos=len(futuro.cursos_para(s, [uri for uri, _ in encaje.faltan])),
        parecidas=[_salida(o) for o in otras[: MAX_PARECIDAS + 1]],
    )
