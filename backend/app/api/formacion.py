# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Formación oficial relacionada con una ocupación ESCO.

El enlace se hace solo con tablas oficiales: ocupación ESCO → grupo ISCO-08 →
códigos CNO-11 (correspondencia del INE) → especialidades del SEPE que declaran
esa ocupación entre sus ocupaciones relacionadas.
"""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import SesionDB, UsuarioActual
from app.servicios import empleo, formacion
from gemelo_core.modelos import (
    CorrespondenciaCnoIsco,
    EspecialidadFormativa,
    EspecialidadOcupacion,
    Gemelo,
    Ocupacion,
    Oferta,
)

router = APIRouter()


class EspecialidadSalida(BaseModel):
    codigo: str
    denominacion: str
    familia: str | None
    nivel: int | None
    horas: int | None
    modalidad: str | None
    motivo: str


class CursoRutaSalida(BaseModel):
    codigo: str
    denominacion: str
    horas: int | None
    modalidad: str | None
    # Competencias que faltan y que enseña: por qué está en la ruta
    cubre: list[str]
    # Competencias del destino antes y después de hacerlo, siguiendo la ruta en orden
    antes: int
    llegas: int
    # Ofertas abiertas del destino que piden algo de lo que enseña
    ofertas: int
    # False: no cubre lo que pide el puesto en ESCO, pero sí lo que piden sus ofertas
    en_ruta: bool


class OfertaFiltro(BaseModel):
    titulo: str
    # Cursos de la ruta que enseñan algo que pide la oferta
    cursos: list[str]


class RutaSalida(BaseModel):
    # None: el usuario todavía no ha elegido destino
    destino: str | None
    cubiertas: int
    total: int
    cursos: list[CursoRutaSalida]
    # Oferta por la que se filtra (`?oferta=`), o None
    oferta: OfertaFiltro | None = None


class FormacionOcupacion(BaseModel):
    ocupacion_uri: str
    titulo: str
    codigos_cno: list[str]
    especialidades: list[EspecialidadSalida]


def agrupar(
    filas: list[tuple[EspecialidadFormativa, str]], limite: int
) -> list[EspecialidadSalida]:
    """Una entrada por especialidad, ordenadas por nº de ocupaciones en común y nivel."""
    por_codigo: dict[str, tuple[EspecialidadFormativa, list[str]]] = {}
    for especialidad, ocupacion in filas:
        por_codigo.setdefault(especialidad.codigo, (especialidad, []))[1].append(ocupacion)

    def orden(item: tuple[EspecialidadFormativa, list[str]]) -> tuple:
        especialidad, ocupaciones = item
        return (-len(ocupaciones), -(especialidad.nivel or 0), especialidad.codigo)

    return [
        EspecialidadSalida(
            codigo=e.codigo,
            denominacion=e.denominacion,
            familia=e.familia,
            nivel=e.nivel,
            horas=e.horas,
            modalidad=e.modalidad,
            motivo="Prepara para: "
            + "; ".join(o.capitalize() for o in sorted(set(ocupaciones)) if not o.isdigit()),
        )
        for e, ocupaciones in sorted(por_codigo.values(), key=orden)[:limite]
    ]


@router.get("/ruta")
def ruta(
    usuario: UsuarioActual,
    s: SesionDB,
    oferta: Annotated[int | None, Query(ge=1)] = None,
) -> RutaSalida:
    """Cursos del SEPE hacia el destino, en el orden en que conviene hacerlos.

    Con `oferta`, además, cuáles de ellos enseñan algo que pide esa oferta de Empleo."""
    fila = s.get(Oferta, oferta) if oferta else None
    if oferta and fila is None:
        raise HTTPException(status_code=404, detail="oferta_no_encontrada")
    gemelo = s.scalar(select(Gemelo).where(Gemelo.usuario_id == usuario.id))
    destino = s.get(Ocupacion, gemelo.destino_uri) if gemelo and gemelo.destino_uri else None
    if gemelo is None or destino is None:
        return RutaSalida(destino=None, cubiertas=0, total=0, cursos=[])
    r = formacion.ruta(s, gemelo, destino)
    return RutaSalida(
        destino=r.destino,
        cubiertas=r.cubiertas,
        total=r.total,
        cursos=[CursoRutaSalida.model_validate(c, from_attributes=True) for c in r.cursos],
        oferta=OfertaFiltro(
            titulo=empleo.titulo_legible(fila.titulo),
            cursos=formacion.cursos_de_oferta(s, r, fila.id),
        )
        if fila
        else None,
    )


@router.get("/especialidades", response_model=FormacionOcupacion)
def especialidades(
    db: SesionDB,
    ocupacion: Annotated[str, Query(description="URI ESCO de la ocupación")],
    limite: Annotated[int, Query(ge=1, le=100)] = 20,
) -> FormacionOcupacion:
    """Especialidades formativas del SEPE que preparan para la ocupación indicada."""
    ocu = db.get(Ocupacion, ocupacion)
    if ocu is None:
        raise HTTPException(status_code=404, detail="Ocupación no encontrada")

    cnos = sorted(
        db.scalars(
            select(CorrespondenciaCnoIsco.cno).where(CorrespondenciaCnoIsco.isco == ocu.grupo_isco)
        ).all()
    )
    filas = db.execute(
        select(EspecialidadFormativa, EspecialidadOcupacion.titulo)
        .join(EspecialidadOcupacion)
        .where(EspecialidadOcupacion.cno.in_(cnos))
    ).all()

    return FormacionOcupacion(
        ocupacion_uri=ocu.uri,
        titulo=ocu.titulo,
        codigos_cno=cnos,
        especialidades=agrupar([tuple(f) for f in filas], limite),
    )
