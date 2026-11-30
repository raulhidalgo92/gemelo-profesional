# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Salarios del INE por ocupación: de ISCO-08 (ESCO) a la CNO-11 con la correspondencia oficial."""

from collections import Counter

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from gemelo_core.modelos import CorrespondenciaCnoIsco, EstadisticaSalarial

# Grandes grupos de la CNO-11 (letra) y los subgrupos principales (2 dígitos) que abarcan.
GRANDES_GRUPOS_CNO = {
    "A": range(11, 16), "B": range(21, 24), "C": range(24, 30), "D": range(31, 39),
    "E": range(41, 44), "F": range(44, 46), "G": range(50, 56), "H": range(56, 58),
    "I": range(58, 60), "J": range(61, 65), "K": range(71, 73), "L": range(73, 79),
    "M": range(81, 83), "N": range(83, 85), "O": range(91, 93), "P": range(93, 99),
    "Q": range(0, 1),
}  # fmt: skip
ORDEN_MEDIDAS = ["p10", "p25", "mediana", "media", "p75", "p90"]


def gran_grupo(subgrupo: str) -> str | None:
    """Letra del gran grupo CNO-11 al que pertenece un subgrupo principal ("27" → "C")."""
    return next((g for g, r in GRANDES_GRUPOS_CNO.items() if int(subgrupo) in r), None)


def subgrupos_por_frecuencia(codigos_cno: list[str]) -> list[str]:
    """Un código ISCO puede corresponder a varios CNO: subgrupos del más al menos frecuente."""
    conteo = Counter(c[:2] for c in codigos_cno)
    return sorted(conteo, key=lambda s: (-conteo[s], s))


class Distribucion(BaseModel):
    fuente: str
    periodo: str
    codigo_cno: str
    descripcion: str | None
    medidas: dict[str, float]
    precision_baja: bool


def distribucion_de_codigo(db: Session, fuente: str, codigo: str) -> Distribucion | None:
    """Última distribución publicada de un código CNO-11 (subgrupo o gran grupo)."""
    filas = db.scalars(
        select(EstadisticaSalarial).where(
            EstadisticaSalarial.fuente == fuente, EstadisticaSalarial.codigo_ocupacion == codigo
        )
    ).all()
    if not filas:
        return None
    periodo = max(f.periodo for f in filas)
    ultimas = sorted(
        (f for f in filas if f.periodo == periodo),
        key=lambda f: ORDEN_MEDIDAS.index(f.medida) if f.medida in ORDEN_MEDIDAS else 99,
    )
    return Distribucion(
        fuente=fuente,
        periodo=periodo,
        codigo_cno=codigo,
        descripcion=ultimas[0].descripcion,
        medidas={f.medida: float(f.valor) for f in ultimas},
        precision_baja=any(f.precision_baja for f in ultimas),
    )


def subgrupos_de_isco(db: Session, isco: str | None) -> list[str]:
    """Subgrupos CNO-11 (2 dígitos) que corresponden a un grupo ISCO-08, del más frecuente."""
    if not isco:
        return []
    cnos = db.scalars(
        select(CorrespondenciaCnoIsco.cno).where(CorrespondenciaCnoIsco.isco == isco)
    ).all()
    return subgrupos_por_frecuencia(list(cnos))


def distribucion_de_isco(db: Session, isco: str | None) -> Distribucion | None:
    """Distribución salarial (INE) de un grupo ISCO-08, vía la correspondencia con la CNO-11.

    El INE no publica los subgrupos con pocas observaciones: se toma el más frecuente
    que tenga datos y, si ninguno los tiene, el gran grupo.
    """
    subgrupos = subgrupos_de_isco(db, isco)
    for subgrupo in subgrupos:
        if (encontrada := distribucion_de_codigo(db, "INE-EES", subgrupo)) is not None:
            return encontrada
    grupo = gran_grupo(subgrupos[0]) if subgrupos else None
    return distribucion_de_codigo(db, "INE-EES", grupo) if grupo else None
