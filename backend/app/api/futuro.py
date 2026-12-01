# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Mi futuro: trayectoria, caminos propuestos, cualquier otro puesto y el destino elegido."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import IA, SesionDB, UsuarioActual
from app.servicios import futuro
from app.servicios.futuro import Candidato, Tipo, titulo_corto
from gemelo_core.modelos import Gemelo, Ocupacion
from gemelo_core.trayectoria import Experiencia

router = APIRouter()

MAX_SUGERENCIAS = 4


class CompetenciaCubierta(BaseModel):
    titulo: str
    # Competencia del usuario que la cubre (explicación del encaje)
    por: str


class CursoSalida(BaseModel):
    codigo: str
    denominacion: str
    horas: int | None
    # Competencias que faltan y que este curso cubre
    cubre: list[str]


class CaminoSalida(BaseModel):
    tipo: Tipo
    ocupacion_uri: str
    titulo: str
    # Porcentaje de competencias esenciales del puesto que ya cubre el usuario
    encaje: int
    competencias_total: int
    tiene: list[CompetenciaCubierta]
    faltan: list[str]
    # Especialidades del SEPE, de la que más competencias cubre a la que menos
    cursos: list[CursoSalida]
    horas_formacion: int
    # Los cursos cubren todas las competencias que faltan
    formacion_completa: bool
    salario: float | None
    ofertas: int
    por_que: str


class PuestoSalida(BaseModel):
    ocupacion_uri: str
    titulo: str
    # Competencias esenciales del puesto y cuántas cubre ya el usuario
    cubiertas: int
    competencias_total: int


class FuturoSalida(BaseModel):
    # Las últimas experiencias, de la más antigua a la actual (vacío: todavía sin CV)
    experiencias: list[Experiencia]
    caminos: list[CaminoSalida]
    # Otros puestos con buen encaje, para empezar a buscar «otro destino»
    sugerencias: list[PuestoSalida]
    salario_actual: float | None
    destino_uri: str | None
    # El destino elegido cuando no es uno de los caminos propuestos
    otro_destino: CaminoSalida | None


class DestinoEntrada(BaseModel):
    ocupacion_uri: Annotated[str, Field(max_length=255)]


def _gemelo(s: Session, usuario) -> Gemelo | None:
    return s.scalar(select(Gemelo).where(Gemelo.usuario_id == usuario.id))


def _camino(
    s: Session,
    gemelo: Gemelo,
    ocupacion: Ocupacion,
    tipo: Tipo,
    candidato: Candidato | None = None,
    mas_demanda: bool = False,
) -> CaminoSalida:
    d = futuro.detalle(s, gemelo.id, ocupacion)
    total = len(d.tiene) + len(d.faltan)
    cubiertas = {c for curso in d.cursos for c in curso.cubre}
    return CaminoSalida(
        tipo=tipo,
        ocupacion_uri=ocupacion.uri,
        titulo=titulo_corto(ocupacion.titulo),
        encaje=round(100 * len(d.tiene) / total) if total else 0,
        competencias_total=total,
        tiene=[CompetenciaCubierta(titulo=t, por=por) for t, por in d.tiene],
        faltan=d.faltan,
        cursos=[CursoSalida(**vars(c)) for c in d.cursos],
        horas_formacion=sum(c.horas or 0 for c in d.cursos),
        formacion_completa=cubiertas >= set(d.faltan),
        salario=d.salario,
        ofertas=d.ofertas,
        por_que=futuro.por_que(tipo, candidato, mas_demanda),
    )


def _otro(s: Session, gemelo: Gemelo, destino: Ocupacion) -> CaminoSalida:
    """Camino hasta un puesto elegido por el usuario, con su relación en O*NET si la hay."""
    relacion = next(iter(futuro.candidatos(s, gemelo, destino.uri)), None)
    return _camino(s, gemelo, destino, "otro", relacion)


def _puesto(ocupacion: Ocupacion, total: int, cubiertas: int) -> PuestoSalida:
    return PuestoSalida(
        ocupacion_uri=ocupacion.uri,
        titulo=titulo_corto(ocupacion.titulo),
        cubiertas=cubiertas,
        competencias_total=total,
    )


@router.get("")
def mi_futuro(usuario: UsuarioActual, s: SesionDB, ia: IA) -> FuturoSalida:
    """Trayectoria del usuario y tres caminos posibles desde su puesto actual, explicados."""
    gemelo = _gemelo(s, usuario)
    if gemelo is None or not gemelo.trayectoria:
        return FuturoSalida(
            experiencias=[],
            caminos=[],
            sugerencias=[],
            salario_actual=None,
            destino_uri=None,
            otro_destino=None,
        )
    futuro.situar(s, ia, gemelo)
    actual = s.get(Ocupacion, gemelo.ocupacion_actual_uri) if gemelo.ocupacion_actual_uri else None

    caminos: list[CaminoSalida] = []
    sugerencias: list[PuestoSalida] = []
    if actual is not None and actual.grupo_isco:
        lista = futuro.candidatos(s, gemelo)
        trayectoria = {
            o.grupo_isco
            for u in (gemelo.ocupacion_actual_uri, gemelo.ocupacion_anterior_uri)
            if u and (o := s.get(Ocupacion, u)) and o.grupo_isco
        }
        validos = futuro.destinos_validos(lista, actual.grupo_isco, trayectoria)
        elegidos = futuro.elegir_caminos(validos, actual.grupo_isco)
        ofertas = {c.uri: futuro.ofertas_del_grupo(s, c.isco) for _, c in elegidos}
        mas_ofertas = max(ofertas, key=ofertas.get) if any(ofertas.values()) else None
        caminos = [
            _camino(s, gemelo, s.get(Ocupacion, c.uri), tipo, c, c.uri == mas_ofertas)
            for tipo, c in elegidos
        ]
        propuestos = {c.uri for _, c in elegidos}
        otros = sorted((c for c in validos if c.uri not in propuestos), key=lambda c: -c.encaje)[
            :MAX_SUGERENCIAS
        ]
        sugerencias = [_puesto(s.get(Ocupacion, c.uri), c.total, c.cubiertas) for c in otros]

    otro = None
    if gemelo.destino_uri and gemelo.destino_uri not in {c.ocupacion_uri for c in caminos}:
        destino = s.get(Ocupacion, gemelo.destino_uri)
        otro = _otro(s, gemelo, destino) if destino else None

    return FuturoSalida(
        experiencias=futuro.ultimas_experiencias(gemelo),
        caminos=caminos,
        sugerencias=sugerencias,
        salario_actual=futuro.salario_medio(s, actual.grupo_isco) if actual else None,
        destino_uri=gemelo.destino_uri,
        otro_destino=otro,
    )


@router.get("/puestos")
def buscar_puestos(
    q: Annotated[str, Query(min_length=2, max_length=80)], usuario: UsuarioActual, s: SesionDB
) -> list[PuestoSalida]:
    """Cualquier puesto de ESCO por su nombre (o sus sinónimos), de más a menos encaje."""
    gemelo = _gemelo(s, usuario)
    patron = func.unaccent(f"%{q.strip()}%")
    parecido = func.similarity(func.unaccent(Ocupacion.titulo), func.unaccent(q))
    ocupaciones = s.scalars(
        select(Ocupacion)
        .where(
            or_(
                func.unaccent(Ocupacion.titulo).ilike(patron),
                func.unaccent(Ocupacion.titulos_alternativos).ilike(patron),
            )
        )
        .order_by(parecido.desc(), Ocupacion.titulo)
        .limit(MAX_SUGERENCIAS)
    ).all()
    cobertura = futuro.cobertura(s, gemelo.id, [o.uri for o in ocupaciones]) if gemelo else {}
    puestos = [_puesto(o, *cobertura.get(o.uri, (0, 0))) for o in ocupaciones]
    return sorted(puestos, key=lambda p: -p.cubiertas / max(p.competencias_total, 1))


@router.get("/caminos")
def camino(
    ocupacion: Annotated[str, Query(max_length=255, description="URI ESCO del puesto")],
    usuario: UsuarioActual,
    s: SesionDB,
    ia: IA,
) -> CaminoSalida:
    """El camino hasta cualquier puesto: qué tienes, qué te falta y con qué cursos llegar."""
    gemelo = _gemelo(s, usuario)
    destino = s.get(Ocupacion, ocupacion)
    if gemelo is None or destino is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "ocupacion_no_encontrada")
    futuro.situar(s, ia, gemelo)
    return _otro(s, gemelo, destino)


@router.put("/destino", status_code=status.HTTP_204_NO_CONTENT)
def elegir_destino(entrada: DestinoEntrada, usuario: UsuarioActual, s: SesionDB) -> None:
    """Guarda el puesto que el usuario elige como destino profesional."""
    gemelo = _gemelo(s, usuario)
    if gemelo is None or s.get(Ocupacion, entrada.ocupacion_uri) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "ocupacion_no_encontrada")
    gemelo.destino_uri = entrada.ocupacion_uri
    gemelo.destino_en = datetime.now(UTC)
    s.commit()
