# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Datos de mercado: resumen de lo cargado y salarios por ocupación."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import SesionDB
from app.servicios.salarios import (
    Distribucion,
    distribucion_de_isco,
    gran_grupo,
    subgrupos_de_isco,
)
from gemelo_core.modelos import (
    Competencia,
    EspecialidadFormativa,
    EstadisticaSalarial,
    Ocupacion,
    Oferta,
    TransicionOnet,
)

router = APIRouter()


class ResumenMercado(BaseModel):
    ocupaciones: int
    competencias: int
    transiciones: int
    formaciones: int
    ofertas: int
    ofertas_por_fuente: dict[str, int]


@router.get("/resumen", response_model=ResumenMercado)
def resumen(db: SesionDB) -> ResumenMercado:
    def contar(modelo) -> int:
        return db.scalar(select(func.count()).select_from(modelo)) or 0

    por_fuente = dict(
        db.execute(select(Oferta.fuente, func.count()).group_by(Oferta.fuente)).tuples().all()
    )
    return ResumenMercado(
        ocupaciones=contar(Ocupacion),
        competencias=contar(Competencia),
        transiciones=contar(TransicionOnet),
        formaciones=contar(EspecialidadFormativa),
        ofertas=contar(Oferta),
        ofertas_por_fuente=por_fuente,
    )


class PuntoTendencia(BaseModel):
    periodo: str
    media: float
    precision_baja: bool


class SalariosOcupacion(BaseModel):
    ocupacion_uri: str
    titulo: str
    isco: str | None
    distribucion: Distribucion | None
    grupo_cno: str | None
    descripcion_grupo: str | None
    tendencia: list[PuntoTendencia]


@router.get("/salarios", response_model=SalariosOcupacion)
def salarios(
    db: SesionDB, ocupacion: Annotated[str, Query(description="URI ESCO de la ocupación")]
) -> SalariosOcupacion:
    """Ganancia bruta anual (INE) de la ocupación ESCO, vía la correspondencia ISCO → CNO-11.

    Devuelve la distribución más detallada disponible (percentiles del subgrupo CNO-11 en la
    encuesta cuatrienal) y la evolución de la media de su gran grupo en la encuesta anual.
    """
    ocu = db.get(Ocupacion, ocupacion)
    if ocu is None:
        raise HTTPException(status_code=404, detail="Ocupación no encontrada")

    distribucion = distribucion_de_isco(db, ocu.grupo_isco)
    subgrupos = subgrupos_de_isco(db, ocu.grupo_isco)
    # Gran grupo (letra) para la tendencia: el de la distribución o el del subgrupo principal
    codigo = distribucion.codigo_cno if distribucion else (subgrupos[0] if subgrupos else None)
    grupo = gran_grupo(codigo) if codigo and codigo.isdigit() else codigo

    tendencia: list[PuntoTendencia] = []
    descripcion_grupo = None
    if grupo:
        filas = db.scalars(
            select(EstadisticaSalarial)
            .where(
                EstadisticaSalarial.fuente == "INE-EAES",
                EstadisticaSalarial.codigo_ocupacion == grupo,
                EstadisticaSalarial.medida == "media",
            )
            .order_by(EstadisticaSalarial.periodo)
        ).all()
        tendencia = [
            PuntoTendencia(periodo=f.periodo, media=float(f.valor), precision_baja=f.precision_baja)
            for f in filas
        ]
        descripcion_grupo = filas[0].descripcion if filas else None

    return SalariosOcupacion(
        ocupacion_uri=ocu.uri,
        titulo=ocu.titulo,
        isco=ocu.grupo_isco,
        distribucion=distribucion,
        grupo_cno=grupo,
        descripcion_grupo=descripcion_grupo,
        tendencia=tendencia,
    )
