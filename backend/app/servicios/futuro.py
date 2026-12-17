# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Mi futuro: de dónde viene el usuario, dónde está y hacia dónde puede ir.

1. Punto de partida: el puesto actual y el anterior de la trayectoria se sitúan en ESCO
   (la ocupación más parecida al cargo que además comparte más competencias con el gemelo).
2. Destinos: las ocupaciones que la matriz «Related Occupations» de O*NET relaciona con
   ese punto de partida, traídas de vuelta a ESCO con la tabla de correspondencias oficial.
3. Encaje: parte de las competencias esenciales del destino que el usuario ya cubre. Una
   competencia está cubierta si alguna del gemelo se le parece lo bastante (embeddings).
4. Caminos: de todos los destinos se proponen tres con un sentido distinto (crecer, girar
   hacia algo cercano o probar algo nuevo), y cada uno se explica.
5. Formación: cada competencia que falta se enlaza, también por significado, con la
   especialidad del SEPE que mejor la cubre.
"""

import logging
from dataclasses import dataclass, field
from typing import Literal

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.servicios.salarios import distribucion_de_isco
from gemelo_core.ia import TAREA_CONSULTA, ClienteIA, ErrorIA
from gemelo_core.modelos import Gemelo, Ocupacion, Oferta, OfertaCompetencia
from gemelo_core.trayectoria import Experiencia

log = logging.getLogger(__name__)

# Una competencia del destino está cubierta si alguna del gemelo se le parece al menos esto
UMBRAL_CUBIERTA = 0.80
# Un curso cubre una competencia que falta si su denominación se le parece al menos esto
UMBRAL_CURSO = 0.78
# Destinos con menos competencias esenciales en ESCO no dan un encaje fiable
MIN_ESENCIALES = 5
# Ofertas con menos competencias detectadas no dan un encaje fiable
MIN_COMPETENCIAS_OFERTA = 3
# Ocupaciones ESCO candidatas para situar un puesto (antes de ordenarlas por competencias)
CANDIDATAS_PUESTO = 10
# Peso de las competencias en común frente al parecido del título al situar un puesto
PESO_COMPETENCIAS = 0.5

Tipo = Literal["crecer", "giro", "nuevo", "otro"]


def titulo_corto(titulo: str) -> str:
    """ESCO da las dos formas del título («analista financiero/analista financiera»):
    se muestra la primera, con mayúscula inicial."""
    primero = titulo.split("/")[0].strip()
    return primero[:1].upper() + primero[1:]


# ---------------------------------------------------------------------------
# Punto de partida
# ---------------------------------------------------------------------------


def cobertura(s: Session, gemelo_id: int, uris: list[str]) -> dict[str, tuple[int, int]]:
    """Por ocupación: (competencias esenciales, cuántas cubre ya el gemelo)."""
    if not uris:
        return {}
    filas = s.execute(
        text(
            """
            WITH suyas AS (
              SELECT c.embedding FROM gemelo_competencia gc
              JOIN competencia c ON c.uri = gc.competencia_uri
              WHERE gc.gemelo_id = :gemelo AND c.embedding IS NOT NULL
            )
            SELECT oc.ocupacion_uri,
                   count(*) AS total,
                   count(*) FILTER (
                     WHERE (SELECT max(1 - (c.embedding <=> u.embedding)) FROM suyas u) >= :umbral
                   ) AS cubiertas
            FROM ocupacion_competencia oc
            JOIN competencia c ON c.uri = oc.competencia_uri
            WHERE oc.ocupacion_uri = ANY(:uris) AND oc.relacion = 'essential'
              AND c.embedding IS NOT NULL
            GROUP BY oc.ocupacion_uri
            """
        ),
        {"gemelo": gemelo_id, "uris": uris, "umbral": UMBRAL_CUBIERTA},
    )
    return {uri: (total, cubiertas) for uri, total, cubiertas in filas}


def ocupacion_de_puesto(
    s: Session, ia: ClienteIA | None, gemelo_id: int, experiencia: Experiencia
) -> str | None:
    """Ocupación ESCO de un puesto de la trayectoria.

    El título solo no basta («Responsable de equipo administrativo» se parece tanto a un
    puesto sanitario como a uno de oficina): de las ocupaciones más parecidas al cargo se
    queda la que más competencias comparte con el gemelo.
    """
    # Solo el cargo: el sector lo desvía hacia ocupaciones de ese sector aunque sean otra cosa
    parecido = None
    if ia is not None:
        try:
            vector = ia.embeddings([experiencia.puesto], tarea=TAREA_CONSULTA)[0]
            parecido = 1 - Ocupacion.embedding.cosine_distance(vector)
        except ErrorIA:
            log.warning("Sin embeddings: el puesto se sitúa en ESCO por texto")
    if parecido is None:
        parecido = func.similarity(Ocupacion.titulo, experiencia.puesto)
    candidatas = s.execute(
        select(Ocupacion.uri, parecido.label("parecido"))
        .where(Ocupacion.embedding.is_not(None))
        .order_by(parecido.desc())
        .limit(CANDIDATAS_PUESTO)
    ).all()
    if not candidatas:
        return None
    por_ocupacion = cobertura(s, gemelo_id, [c.uri for c in candidatas])

    def puntuacion(c) -> float:
        total, cubiertas = por_ocupacion.get(c.uri, (0, 0))
        return c.parecido + PESO_COMPETENCIAS * (cubiertas / total if total else 0)

    return max(candidatas, key=puntuacion).uri


def situar(s: Session, ia: ClienteIA | None, gemelo: Gemelo) -> None:
    """Rellena la ocupación actual y la anterior del gemelo si todavía no se conocen."""
    if gemelo.ocupacion_actual_uri or not gemelo.trayectoria:
        return
    experiencias = ultimas_experiencias(gemelo, 2)
    if not experiencias:
        return
    gemelo.ocupacion_actual_uri = ocupacion_de_puesto(s, ia, gemelo.id, experiencias[-1])
    if len(experiencias) > 1:
        anterior = ocupacion_de_puesto(s, ia, gemelo.id, experiencias[-2])
        if anterior != gemelo.ocupacion_actual_uri:
            gemelo.ocupacion_anterior_uri = anterior
    s.commit()


def ultimas_experiencias(gemelo: Gemelo, cuantas: int = 3) -> list[Experiencia]:
    """Las últimas experiencias de la trayectoria, de la más antigua a la actual."""
    experiencias = [Experiencia(**e) for e in (gemelo.trayectoria or {}).get("experiencias", [])]
    # Sin fin = trabajo actual: va el último
    ordenadas = sorted(experiencias, key=lambda e: (e.fin is None, e.fin or 0, e.inicio or 0))
    return ordenadas[-cuantas:]


# ---------------------------------------------------------------------------
# Destinos y caminos
# ---------------------------------------------------------------------------


@dataclass
class Candidato:
    uri: str
    titulo: str
    isco: str
    # Relación en O*NET: Primary-Short (directa) o Primary-Long (habitual)
    nivel_onet: str
    # Desde qué puesto se llega: el actual o el anterior
    desde_actual: bool
    total: int = 0
    cubiertas: int = 0

    @property
    def encaje(self) -> float:
        return self.cubiertas / self.total if self.total else 0.0


def candidatos(s: Session, gemelo: Gemelo, destino: str | None = None) -> list[Candidato]:
    """Destinos relacionados en O*NET con el puesto actual o el anterior, con su encaje
    (o solo `destino`, para saber si lo está). Las relaciones «Supplemental» de O*NET son
    muy lejanas y no se tienen en cuenta."""
    origenes = [u for u in (gemelo.ocupacion_actual_uri, gemelo.ocupacion_anterior_uri) if u]
    if not origenes:
        return []
    filas = s.execute(
        text(
            """
            SELECT m2.ocupacion_uri AS uri, o.titulo, o.grupo_isco AS isco,
                   min(t.nivel) AS nivel_onet,
                   bool_or(m1.ocupacion_uri = :actual) AS desde_actual
            FROM mapeo_esco_onet m1
            JOIN transicion_onet t ON t.origen = m1.onet_codigo
            JOIN mapeo_esco_onet m2 ON m2.onet_codigo = t.destino
            JOIN ocupacion o ON o.uri = m2.ocupacion_uri
            WHERE m1.ocupacion_uri = ANY(:origenes)
              AND m2.ocupacion_uri <> ALL(:origenes)
              AND t.nivel LIKE 'Primary%' AND o.grupo_isco IS NOT NULL
              AND (CAST(:destino AS varchar) IS NULL OR m2.ocupacion_uri = :destino)
            GROUP BY m2.ocupacion_uri, o.titulo, o.grupo_isco
            """
        ),
        {"origenes": origenes, "actual": gemelo.ocupacion_actual_uri, "destino": destino},
    ).all()
    lista = [Candidato(**f._mapping) for f in filas]
    if destino is not None:
        return lista
    por_ocupacion = cobertura(s, gemelo.id, [c.uri for c in lista])
    for c in lista:
        c.total, c.cubiertas = por_ocupacion.get(c.uri, (0, 0))
    return [c for c in lista if c.total >= MIN_ESENCIALES]


def destinos_validos(
    lista: list[Candidato], isco_actual: str, iscos_trayectoria: set[str]
) -> list[Candidato]:
    """Destinos que tiene sentido proponer: ni de menor nivel que el puesto actual (gran
    grupo ISCO mayor), ni ocupaciones de la propia trayectoria, ni de las fuerzas armadas."""
    nivel_actual = int(isco_actual[0])
    return [
        c
        for c in lista
        if c.isco[0] != "0" and int(c.isco[0]) <= nivel_actual and c.isco not in iscos_trayectoria
    ]


def elegir_caminos(validos: list[Candidato], isco_actual: str) -> list[tuple[Tipo, Candidato]]:
    """Tres caminos con un sentido distinto entre los destinos válidos.

    - «Un giro cercano»: el destino con más encaje.
    - «Crecer en lo tuyo»: un puesto de dirección (gran grupo ISCO 1) o, si no hay, de un
      gran grupo superior al actual; primero los de relación directa en O*NET.
    - «Algo nuevo»: el mejor encaje en otra familia profesional (subgrupo ISCO de dos
      dígitos distinto del actual y de los otros dos caminos).
    """
    if not validos:
        return []

    def mejor(opciones: list[Candidato], preferir=lambda c: False) -> Candidato | None:
        """El de más encaje; si se indica, primero los que cumplen `preferir`."""
        return max(opciones, key=lambda c: (preferir(c), c.encaje)) if opciones else None

    giro = mejor(validos)
    restantes = [c for c in validos if c is not giro]
    direccion = [c for c in restantes if c.isco[0] == "1" and isco_actual[0] != "1"]
    superiores = direccion or [c for c in restantes if c.isco[0] < isco_actual[0]]
    crecer = mejor(superiores, lambda c: c.nivel_onet == "Primary-Short")
    usados = {isco_actual[:2], giro.isco[:2]} | ({crecer.isco[:2]} if crecer else set())
    nuevo = mejor([c for c in restantes if c is not crecer and c.isco[:2] not in usados])

    caminos: list[tuple[Tipo, Candidato | None]] = [
        ("crecer", crecer),
        ("giro", giro),
        ("nuevo", nuevo),
    ]
    return [(tipo, c) for tipo, c in caminos if c is not None]


# ---------------------------------------------------------------------------
# Detalle de un camino
# ---------------------------------------------------------------------------


@dataclass
class Curso:
    codigo: str
    denominacion: str
    horas: int | None
    cubre: list[str] = field(default_factory=list)
    # URI ESCO de las competencias que cubre (en el mismo orden que `cubre`)
    uris: list[str] = field(default_factory=list)


@dataclass
class Detalle:
    # Competencias del puesto que ya cubre el usuario, con la suya que las cubre
    tiene: list[tuple[str, str]]
    faltan: list[str]
    cursos: list[Curso]
    salario: float | None
    ofertas: int
    # URI ESCO de las que faltan (en el mismo orden que `faltan`)
    faltan_uris: list[str] = field(default_factory=list)


def detalle(s: Session, gemelo_id: int, ocupacion: Ocupacion) -> Detalle:
    filas = s.execute(
        text(
            """
            WITH suyas AS (
              SELECT c.titulo, c.embedding FROM gemelo_competencia gc
              JOIN competencia c ON c.uri = gc.competencia_uri
              WHERE gc.gemelo_id = :gemelo AND c.embedding IS NOT NULL
            )
            SELECT c.uri, c.titulo, m.titulo AS suya, m.parecido
            FROM ocupacion_competencia oc
            JOIN competencia c ON c.uri = oc.competencia_uri
            LEFT JOIN LATERAL (
              SELECT u.titulo, 1 - (c.embedding <=> u.embedding) AS parecido
              FROM suyas u ORDER BY c.embedding <=> u.embedding LIMIT 1
            ) m ON true
            WHERE oc.ocupacion_uri = :ocupacion AND oc.relacion = 'essential'
              AND c.embedding IS NOT NULL
            ORDER BY m.parecido DESC NULLS LAST, c.titulo
            """
        ),
        {"gemelo": gemelo_id, "ocupacion": ocupacion.uri},
    ).all()
    tiene = [
        (f.titulo, f.suya)
        for f in filas
        if f.parecido is not None and f.parecido >= UMBRAL_CUBIERTA
    ]
    faltan = [f for f in filas if f.parecido is None or f.parecido < UMBRAL_CUBIERTA]
    return Detalle(
        tiene=tiene,
        faltan=[f.titulo for f in faltan],
        cursos=cursos_para(s, [f.uri for f in faltan]),
        salario=salario_medio(s, ocupacion.grupo_isco),
        ofertas=ofertas_del_grupo(s, ocupacion.grupo_isco),
        faltan_uris=[f.uri for f in faltan],
    )


def cursos_para(s: Session, competencias: list[str]) -> list[Curso]:
    """Especialidades del SEPE que cubren las competencias que faltan, de la que más cubre
    a la que menos (a igualdad, la más corta). Cursos con la misma denominación (el SEPE
    repite algunos con otro código) cuentan como uno."""
    if not competencias:
        return []
    filas = s.execute(
        text(
            """
            SELECT c.uri, c.titulo AS competencia, e.codigo, e.denominacion, e.horas, e.parecido
            FROM competencia c
            CROSS JOIN LATERAL (
              SELECT e.codigo, e.denominacion, e.horas,
                     1 - (e.embedding <=> c.embedding) AS parecido
              FROM especialidad_formativa e WHERE e.embedding IS NOT NULL
              ORDER BY e.embedding <=> c.embedding LIMIT 1
            ) e
            WHERE c.uri = ANY(:uris) AND c.embedding IS NOT NULL
            """
        ),
        {"uris": competencias},
    ).all()
    por_nombre: dict[str, Curso] = {}
    for f in filas:
        if f.parecido < UMBRAL_CURSO:
            continue
        nombre = f.denominacion.strip().lower()
        curso = por_nombre.setdefault(nombre, Curso(f.codigo, f.denominacion, f.horas))
        curso.cubre.append(f.competencia)
        curso.uris.append(f.uri)
    return sorted(por_nombre.values(), key=lambda c: (-len(c.cubre), c.horas or 0, c.codigo))


def salario_medio(s: Session, isco: str | None) -> float | None:
    """Ganancia media anual (INE) del grupo ocupacional, como en «Mercado»."""
    distribucion = distribucion_de_isco(s, isco)
    return distribucion.medidas.get("media") if distribucion else None


def ofertas_del_grupo(s: Session, isco: str | None) -> int:
    """Ofertas abiertas del mismo subgrupo ISCO (dos dígitos): un puesto concreto apenas
    tiene ofertas propias, pero su familia profesional sí refleja la demanda. Son las mismas
    que se ven en «Empleo»: con suficientes competencias y sin repetir."""
    if not isco:
        return 0
    comparables = (
        select(OfertaCompetencia.oferta_id)
        .group_by(OfertaCompetencia.oferta_id)
        .having(func.count() >= MIN_COMPETENCIAS_OFERTA)
    )
    unicas = (
        select(func.lower(Oferta.titulo), Oferta.empresa, Oferta.ubicacion)
        .join(Ocupacion, Ocupacion.uri == Oferta.ocupacion_uri)
        .where(func.left(Ocupacion.grupo_isco, 2) == isco[:2], Oferta.id.in_(comparables))
        .distinct()
        .subquery()
    )
    return s.scalar(select(func.count()).select_from(unicas)) or 0


# ---------------------------------------------------------------------------
# Explicación
# ---------------------------------------------------------------------------

# Frases cortas: el «por qué» debe leerse en una línea
_MOTIVO_TIPO = {
    "crecer": "con más responsabilidad en tu campo",
    "giro": "el que más encaja contigo",
    "nuevo": "otro campo donde aprovechas lo que sabes",
}


def por_que(tipo: Tipo, candidato: Candidato | None, mas_demanda: bool) -> str:
    """Por qué se propone el camino, a partir de los datos que lo sostienen. En un puesto que
    elige el usuario, si O*NET lo relaciona o no con su trayectoria."""
    partes = []
    if candidato is not None:
        relacion = "directa" if candidato.nivel_onet == "Primary-Short" else "habitual"
        puesto = "tu puesto" if candidato.desde_actual else "tu puesto anterior"
        partes.append(f"salida {relacion} de {puesto} (O*NET)")
    elif tipo == "otro":
        partes.append("no es una salida habitual de tu puesto (O*NET), pero ya llevas parte")
    if tipo in _MOTIVO_TIPO:
        partes.append(_MOTIVO_TIPO[tipo])
    if mas_demanda:
        partes.append("el de más ofertas")
    texto = ", ".join(partes)
    return texto[:1].upper() + texto[1:]
