# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Formación: la ruta de cursos del SEPE hacia el destino.

1. Ruta: los cursos que cubren las competencias esenciales del destino que faltan (las
   mismas que en «Mi futuro»), ordenados por las competencias que cubre cada uno y, a
   igualdad, por las ofertas que piden lo que enseña; después, el más corto.
2. Más cursos: los que cubren competencias que piden a menudo las ofertas del mismo puesto
   y que el usuario no tiene, aunque ESCO no las cuente como esenciales.
3. Ofertas de cada curso: ofertas abiertas del mismo puesto que el destino (de las que se
   ven en «Empleo») que piden alguna competencia que el curso enseña, con el mismo criterio
   de parecido.
"""

from collections.abc import Sequence
from dataclasses import dataclass, field

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.servicios import empleo, futuro
from app.servicios.futuro import UMBRAL_CUBIERTA, Curso
from gemelo_core.modelos import EspecialidadFormativa, Gemelo, Ocupacion

# Competencias de las ofertas que se miran para proponer más cursos, y cuántos se proponen
MAX_PEDIDAS = 12
MAX_MAS = 3

# Modalidades del catálogo del SEPE, dichas como en la interfaz
MODALIDADES = {
    "Presencial y teleformación": "Presencial u online",
    "Solo Presencial": "Presencial",
    "Presencial y mixta": "Presencial o mixta",
    "Solo Teleformación": "Online",
    "Solo Mixta": "Mixta",
}


@dataclass
class CursoRuta:
    codigo: str
    denominacion: str
    horas: int | None
    modalidad: str | None
    # Competencias que enseña y que faltan (la explicación de por qué está en la ruta)
    cubre: list[str]
    # Competencias del destino que se tendrían antes y después de hacerlo, siguiendo la ruta
    antes: int
    llegas: int
    # Ofertas del destino que piden algo de lo que enseña
    ofertas: int
    en_ruta: bool
    # Cuáles son esas ofertas (para filtrar Empleo por curso)
    ids_ofertas: set[int] = field(default_factory=set, repr=False)
    # URI ESCO de lo que enseña (para filtrar Formación por oferta)
    uris: list[str] = field(default_factory=list, repr=False)


@dataclass
class Ruta:
    destino: str
    cubiertas: int
    total: int
    cursos: list[CursoRuta]


def ruta(s: Session, gemelo: Gemelo, destino: Ocupacion) -> Ruta:
    detalle = futuro.detalle(s, gemelo.id, destino)
    cubiertas, total = len(detalle.tiene), len(detalle.tiene) + len(detalle.faltan)
    familia = empleo.ofertas_para(s, gemelo.id, destino.grupo_isco) if destino.grupo_isco else []
    # Solo cuentan las ofertas del mismo puesto (subgrupo ISCO de tres dígitos): la familia
    # entera mezcla puestos distintos (en la de «Analista contable» están las de orientación
    # laboral, que harían proponer cursos de búsqueda de empleo)
    del_puesto = [o.id for o in familia if o.isco[:3] == (destino.grupo_isco or "")[:3]]
    ya = {uri for c in detalle.cursos for uri in c.uris}
    faltan_ofertas = [u for u in pedidas_que_faltan(s, gemelo.id, del_puesto) if u not in ya]
    en_destino = {c.codigo for c in detalle.cursos}
    mas = [c for c in futuro.cursos_para(s, faltan_ofertas) if c.codigo not in en_destino]
    por_curso = ofertas_por_curso(s, del_puesto, detalle.cursos + mas)
    modalidades = dict(
        s.execute(
            select(EspecialidadFormativa.codigo, EspecialidadFormativa.modalidad).where(
                EspecialidadFormativa.codigo.in_([c.codigo for c in detalle.cursos + mas])
            )
        ).all()
    )

    en_ruta = sorted(
        detalle.cursos,
        key=lambda c: (-len(c.cubre), -len(por_curso.get(c.codigo, ())), c.horas or 0, c.codigo),
    )
    resultado, llevas = [], cubiertas
    for c in en_ruta:
        resultado.append(_curso(c, modalidades, por_curso, llevas, llevas + len(c.cubre), True))
        llevas += len(c.cubre)
    extra = sorted(mas, key=lambda c: (-len(por_curso.get(c.codigo, ())), c.horas or 0, c.codigo))
    resultado += [
        _curso(c, modalidades, por_curso, llevas, llevas, False)
        for c in extra
        if por_curso.get(c.codigo)
    ][:MAX_MAS]
    return Ruta(
        destino=futuro.titulo_corto(destino.titulo),
        cubiertas=cubiertas,
        total=total,
        cursos=resultado,
    )


def _curso(
    c: Curso,
    modalidades: dict[str, str | None],
    por_curso: dict[str, set[int]],
    antes: int,
    llegas: int,
    en_ruta: bool,
) -> CursoRuta:
    modalidad = modalidades.get(c.codigo)
    return CursoRuta(
        codigo=c.codigo,
        denominacion=empleo.titulo_legible(c.denominacion),
        horas=c.horas,
        modalidad=MODALIDADES.get(modalidad or "", modalidad),
        cubre=c.cubre,
        antes=antes,
        llegas=llegas,
        ofertas=len(por_curso.get(c.codigo, ())),
        en_ruta=en_ruta,
        ids_ofertas=por_curso.get(c.codigo, set()),
        uris=c.uris,
    )


def cursos_de_oferta(s: Session, r: Ruta, oferta_id: int) -> list[str]:
    """Códigos de los cursos de la ruta que enseñan algo que pide la oferta (y que, por
    estar en la ruta, al usuario le falta): lo contrario de filtrar Empleo por curso."""
    pedidos = ofertas_por_curso(s, [oferta_id], r.cursos)
    return [c.codigo for c in r.cursos if c.codigo in pedidos]


def pedidas_que_faltan(s: Session, gemelo_id: int, ofertas: list[int]) -> list[str]:
    """Competencias que más piden las ofertas y que el usuario no cubre, de más a menos."""
    if not ofertas:
        return []
    return list(
        s.scalars(
            text(
                """
                WITH suyas AS (
                  SELECT c.embedding FROM gemelo_competencia gc
                  JOIN competencia c ON c.uri = gc.competencia_uri
                  WHERE gc.gemelo_id = :gemelo AND c.embedding IS NOT NULL
                )
                SELECT oc.competencia_uri
                FROM oferta_competencia oc JOIN competencia c ON c.uri = oc.competencia_uri
                WHERE oc.oferta_id = ANY(:ofertas) AND c.embedding IS NOT NULL
                  AND NOT EXISTS (
                    SELECT 1 FROM suyas u WHERE 1 - (c.embedding <=> u.embedding) >= :umbral
                  )
                GROUP BY oc.competencia_uri
                ORDER BY count(DISTINCT oc.oferta_id) DESC, oc.competencia_uri
                LIMIT :maximo
                """
            ),
            {
                "gemelo": gemelo_id,
                "ofertas": ofertas,
                "umbral": UMBRAL_CUBIERTA,
                "maximo": MAX_PEDIDAS,
            },
        )
    )


def ofertas_por_curso(
    s: Session, ofertas: list[int], cursos: Sequence[Curso | CursoRuta]
) -> dict[str, set[int]]:
    """Cuáles de `ofertas` piden alguna competencia que enseña cada curso."""
    uris = {uri: c.codigo for c in cursos for uri in c.uris}
    if not ofertas or not uris:
        return {}
    filas = s.execute(
        text(
            """
            SELECT DISTINCT oc.oferta_id, a.uri
            FROM oferta_competencia oc
            JOIN competencia c ON c.uri = oc.competencia_uri
            JOIN competencia a ON a.uri = ANY(:uris)
            WHERE oc.oferta_id = ANY(:ofertas)
              AND 1 - (c.embedding <=> a.embedding) >= :umbral
            """
        ),
        {"ofertas": ofertas, "uris": list(uris), "umbral": UMBRAL_CUBIERTA},
    ).all()
    por_curso: dict[str, set[int]] = {}
    for oferta_id, uri in filas:
        por_curso.setdefault(uris[uri], set()).add(oferta_id)
    return por_curso
