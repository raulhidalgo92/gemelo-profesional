# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Empleo: ofertas abiertas de la familia profesional del destino y cuánto encajan.

1. Ofertas: las del mismo subgrupo ISCO (dos dígitos) que el destino y con un mínimo de
   competencias ESCO detectadas; con menos, el encaje no es fiable.
2. Encaje: competencias de la oferta que el gemelo ya cubre, con el mismo criterio que en
   «Mi futuro» (similitud entre embeddings).
3. Orden: las que más encajan, con ventaja para las de la misma ocupación que el destino;
   a igualdad, las más recientes.
4. Oferta pegada: se extraen sus competencias con el mismo procedimiento que las ofertas
   abiertas y se compara igual, sin guardar el texto.
5. Enlace original: el ECyL retira ofertas antes de que lo refleje su conjunto de datos
   abiertos, así que al abrir una se comprueba que su página sigue publicada.
"""

import re
import time
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.servicios.futuro import MIN_COMPETENCIAS_OFERTA, UMBRAL_CUBIERTA
from gemelo_core.extraccion import asociar_a_esco, ocupacion_probable, proponer_terminos
from gemelo_core.ia import ClienteIA
from gemelo_core.seudonimizacion import eliminar_datos_contacto, seudonimizar

# Un «3 de 3» no puede ir por delante de un «11 de 12»: se suma a las que pide la oferta
SUAVIZADO = 2
# Ventaja de las ofertas de la misma ocupación (subgrupo ISCO de tres dígitos) que el destino
VENTAJA_OCUPACION = 0.15
# Comienzo de una oferta pegada con el que se deduce el puesto: suele empezar por él
MAX_CONTEXTO = 300
# Fuentes cuyas ofertas pueden retirarse antes de que lo diga su conjunto de datos abiertos
FUENTES_A_COMPROBAR = {"ecyl"}
# Cuánto se recuerda (s) si un enlace estaba publicado y cuánto se espera su respuesta
VIDA_COMPROBACION = 6 * 3600
ESPERA_ENLACE = 3.0
_comprobados: dict[str, tuple[float, bool]] = {}


def enlace_publicado(url: str) -> bool:
    """Si la página original de la oferta sigue publicada. Se pide la página (no basta
    HEAD: el ECyL responde 200 y luego da 404) y se cierra sin leer el contenido. Si no hay
    respuesta, se da por publicada: mejor un enlace que falle que ocultar uno bueno."""
    ahora = time.monotonic()
    guardado = _comprobados.get(url)
    if guardado and ahora - guardado[0] < VIDA_COMPROBACION:
        return guardado[1]
    try:
        with httpx.stream("GET", url, timeout=ESPERA_ENLACE, follow_redirects=True) as r:
            publicado = r.status_code not in (404, 410)
    except httpx.HTTPError:
        return True
    _comprobados[url] = (ahora, publicado)
    return publicado


@dataclass
class OfertaEncaje:
    id: int
    titulo: str
    empresa: str | None
    provincia: str | None
    ubicacion: str | None
    publicada_en: date | None
    isco: str
    total: int
    cubiertas: int

    def puntuacion(self, isco_destino: str) -> float:
        encaje = self.cubiertas / (self.total + SUAVIZADO)
        return encaje + (VENTAJA_OCUPACION if self.isco[:3] == isco_destino[:3] else 0)


def ofertas_para(s: Session, gemelo_id: int, isco: str) -> list[OfertaEncaje]:
    """Ofertas de la familia profesional `isco`, de la que más encaja a la que menos."""
    filas = s.execute(
        text(
            """
            WITH suyas AS (
              SELECT c.embedding FROM gemelo_competencia gc
              JOIN competencia c ON c.uri = gc.competencia_uri
              WHERE gc.gemelo_id = :gemelo AND c.embedding IS NOT NULL
            ), familia AS (
              SELECT f.id, f.titulo, f.empresa, f.provincia, f.ubicacion, f.publicada_en,
                     o.grupo_isco AS isco
              FROM oferta f JOIN ocupacion o ON o.uri = f.ocupacion_uri
              WHERE left(o.grupo_isco, 2) = left(:isco, 2)
            ), pedidas AS (
              SELECT oc.oferta_id, oc.competencia_uri
              FROM oferta_competencia oc JOIN familia f ON f.id = oc.oferta_id
            ), cubiertas AS MATERIALIZED (
              SELECT c.uri FROM competencia c
              WHERE c.uri IN (SELECT competencia_uri FROM pedidas)
                AND (SELECT max(1 - (c.embedding <=> u.embedding)) FROM suyas u) >= :umbral
            )
            SELECT f.*, n.total, n.cubiertas
            FROM familia f JOIN (
              SELECT p.oferta_id, count(*) AS total, count(k.uri) AS cubiertas
              FROM pedidas p LEFT JOIN cubiertas k ON k.uri = p.competencia_uri
              GROUP BY p.oferta_id HAVING count(*) >= :minimo
            ) n ON n.oferta_id = f.id
            """
        ),
        {
            "gemelo": gemelo_id,
            "isco": isco,
            "umbral": UMBRAL_CUBIERTA,
            "minimo": MIN_COMPETENCIAS_OFERTA,
        },
    )
    ordenadas = sorted(
        (OfertaEncaje(**f._mapping) for f in filas),
        key=lambda o: (o.puntuacion(isco), o.publicada_en or date.min, o.id),
        reverse=True,
    )
    # Algunas se publican varias veces: se queda la primera
    unicas: dict[tuple, OfertaEncaje] = {}
    for o in ordenadas:
        unicas.setdefault((o.titulo.lower(), o.empresa, o.ubicacion), o)
    return list(unicas.values())


@dataclass
class Encaje:
    # Competencias de la oferta que ya cubre el usuario, con la suya que las cubre
    tiene: list[tuple[str, str]]
    # (uri, título) de las que le faltan
    faltan: list[tuple[str, str]]


def encaje(s: Session, gemelo_id: int, oferta_id: int) -> Encaje:
    """Encaje con una oferta guardada."""
    uris = s.scalars(
        text("SELECT competencia_uri FROM oferta_competencia WHERE oferta_id = :oferta"),
        {"oferta": oferta_id},
    ).all()
    return encaje_con(s, gemelo_id, list(uris))


def encaje_con(s: Session, gemelo_id: int, uris: list[str]) -> Encaje:
    """Qué competencias de `uris` cubre ya el gemelo (y con cuál de las suyas)."""
    if not uris:
        return Encaje(tiene=[], faltan=[])
    filas = s.execute(
        text(
            """
            SELECT c.uri, c.titulo, m.titulo AS suya, m.parecido
            FROM competencia c
            LEFT JOIN LATERAL (
              SELECT u.titulo, 1 - (c.embedding <=> u.embedding) AS parecido
              FROM gemelo_competencia gc JOIN competencia u ON u.uri = gc.competencia_uri
              WHERE gc.gemelo_id = :gemelo AND u.embedding IS NOT NULL
              ORDER BY c.embedding <=> u.embedding LIMIT 1
            ) m ON true
            WHERE c.uri = ANY(:uris)
            ORDER BY m.parecido DESC NULLS LAST, c.titulo
            """
        ),
        {"gemelo": gemelo_id, "uris": uris},
    ).all()
    resultado = Encaje(tiene=[], faltan=[])
    for f in filas:
        if f.parecido is not None and f.parecido >= UMBRAL_CUBIERTA:
            resultado.tiene.append((f.titulo, f.suya))
        else:
            resultado.faltan.append((f.uri, f.titulo))
    return resultado


def analizar_pegada(s: Session, ia: ClienteIA, texto: str) -> tuple[str | None, list[str]]:
    """Puesto (ocupación ESCO) y competencias de una oferta pegada por el usuario.

    El texto se seudonimiza antes de enviarlo al modelo y no se guarda en ningún sitio.
    """
    limpio = seudonimizar(eliminar_datos_contacto(texto)).texto
    terminos = proponer_terminos(ia, limpio)
    detectadas = asociar_a_esco(s, ia, terminos, contexto=limpio[:MAX_CONTEXTO])
    ocupacion = ocupacion_probable(s, ia, limpio[:MAX_CONTEXTO])
    return (ocupacion.uri if ocupacion else None), [c.uri for c in detectadas]


# ---------------------------------------------------------------------------
# Textos de las fuentes, listos para mostrar
# ---------------------------------------------------------------------------


def titulo_legible(titulo: str) -> str:
    """Muchas ofertas vienen en mayúsculas: se pasan a texto normal. Algunas de Feina Activa
    llevan pegado un código interno («CONDUCTOR/ORA DE CAMIÓ_34314»): se quita."""
    titulo = re.sub(r"_\d+$", "", " ".join(titulo.split()))
    letras = [c for c in titulo if c.isalpha()]
    if letras and sum(c.isupper() for c in letras) > 0.7 * len(letras):
        titulo = titulo.lower()
    return titulo[:1].upper() + titulo[1:]


def empresa_visible(empresa: str | None) -> str | None:
    """Las oficinas de empleo publican ofertas de otras empresas: no son la empresa."""
    return None if not empresa or "oficina de treball" in empresa.lower() else empresa


def lugar(ubicacion: str | None, provincia: str | None) -> str | None:
    """«Sant Antoni De Vilamajor» → «Sant Antoni de Vilamajor»; «Bañeza (La)» → «La Bañeza»"""
    sitio = re.sub(r"^(.+) \((El|La|Los|Las)\)$", r"\2 \1", ubicacion or provincia or "")
    return (
        re.sub(r"(?<= )(De|Del|La|Les|Las|Los|El|I|Y)(?= )", lambda m: m[0].lower(), sitio) or None
    )


def _seccion(texto: str | None, nombre: str) -> str:
    encontrada = re.search(rf"^{nombre}: (.+)$", texto or "", re.MULTILINE)
    return encontrada[1].lower() if encontrada else ""


def jornada(texto: str | None) -> str | None:
    """Feina Activa la da en catalán: «Jornada parcial matí (20 hores - jornada setmanal)»."""
    valor = _seccion(texto, "Jornada")
    for clave in ("completa", "intensiva", "parcial"):
        if f"jornada {clave}" in valor:
            return f"Jornada {clave}"
    return None


def contrato(texto: str | None) -> str | None:
    valor = _seccion(texto, "Contrato")
    if "indefinit" in valor:
        return "Indefinido"
    if "mercantil" in valor:
        return "Mercantil"
    if "temporal" in valor:
        meses = re.search(r"\((\d+) mesos\)", valor)
        if not meses:
            return "Temporal"
        return f"Temporal, {meses[1]} {'mes' if meses[1] == '1' else 'meses'}"
    return None


def salario(minimo: Decimal | None, maximo: Decimal | None, periodo: str | None) -> str | None:
    """«2.000 – 2.300 €/mes»"""
    cifras = sorted({round(v) for v in (minimo, maximo) if v})
    if not cifras or not periodo:
        return None
    return " – ".join(f"{c:,}".replace(",", ".") for c in cifras) + f" €/{periodo}"
