# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Empleo: ofertas abiertas para el destino del usuario y cuánto encaja en cada una."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import SesionDB, UsuarioActual
from app.servicios import empleo, futuro
from app.servicios.empleo import OfertaEncaje
from app.servicios.futuro import titulo_corto
from gemelo_core.modelos import Gemelo, Ocupacion, Oferta

router = APIRouter()

POR_PAGINA = 20
MAX_PARECIDAS = 3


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
    total: int
    provincias: list[str]
    ofertas: list[OfertaSalida]


class CompetenciaCubierta(BaseModel):
    titulo: str
    # Competencia del usuario que la cubre (explicación del encaje)
    por: str


class OfertaDetalle(OfertaSalida):
    fuente: str
    url: str | None
    salario: str | None
    jornada: str | None
    contrato: str | None
    tiene: list[CompetenciaCubierta]
    faltan: list[str]
    # Cursos del SEPE que cubren lo que falta
    cursos: int
    parecidas: list[OfertaSalida]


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
    desde: Annotated[int, Query(ge=0)] = 0,
) -> OfertasSalida:
    """Ofertas de la familia profesional del destino, de la que más encaja a la que menos."""
    gemelo, destino = _gemelo_y_destino(s, usuario)
    if destino is None:
        return OfertasSalida(destino=None, total=0, provincias=[], ofertas=[])
    lista = empleo.ofertas_para(s, gemelo.id, destino.grupo_isco) if destino.grupo_isco else []
    provincias = sorted({o.provincia for o in lista if o.provincia})
    if provincia:
        lista = [o for o in lista if o.provincia == provincia]
    return OfertasSalida(
        destino=titulo_corto(destino.titulo),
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
    encaje = empleo.encaje(s, gemelo.id, fila.id)
    ocupacion = destino or (s.get(Ocupacion, fila.ocupacion_uri) if fila.ocupacion_uri else None)
    isco = ocupacion.grupo_isco if ocupacion else None
    otras = empleo.ofertas_para(s, gemelo.id, isco) if isco else []
    return OfertaDetalle(
        id=fila.id,
        titulo=empleo.titulo_legible(fila.titulo),
        empresa=empleo.empresa_visible(fila.empresa),
        lugar=empleo.lugar(fila.ubicacion, fila.provincia),
        publicada_en=fila.publicada_en,
        cubiertas=len(encaje.tiene),
        competencias_total=len(encaje.tiene) + len(encaje.faltan),
        fuente=fila.fuente,
        url=fila.url,
        salario=empleo.salario(fila.salario_min, fila.salario_max, fila.salario_periodo),
        jornada=empleo.jornada(fila.texto),
        contrato=empleo.contrato(fila.texto),
        tiene=[CompetenciaCubierta(titulo=t, por=por) for t, por in encaje.tiene],
        faltan=[titulo for _, titulo in encaje.faltan],
        cursos=len(futuro.cursos_para(s, [uri for uri, _ in encaje.faltan])),
        parecidas=[_salida(o) for o in otras if o.id != fila.id][:MAX_PARECIDAS],
    )
