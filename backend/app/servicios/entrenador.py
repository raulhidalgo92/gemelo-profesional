# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Entrenador: entrevistas simuladas que convierten competencias declaradas en demostradas.

Se practica una oferta, una competencia, un curso de la ruta de Formación o el inglés. Cada
práctica tiene cinco preguntas: al empezar se prepara un plan (de qué tratará cada una) y
cada pregunta se adapta después a la respuesta anterior. Al terminar, el modelo valora cada
respuesta con el método STAR (situación, tarea, acción y resultado) o, en inglés, con la
comprensión, la gramática, el vocabulario y la fluidez. Solo una práctica completa cambia el
gemelo: una competencia pasa a demostrada si la nota media llega a `UMBRAL_DEMOSTRADA`; en
una oferta o un curso, cada competencia que el modelo ve demostrada con hechos en una
respuesta, si esa respuesta llega al umbral. La respuesta queda como evidencia y, a partir de
ahí, Mi futuro, Empleo y Formación lo tienen en cuenta. En inglés se guarda el nivel MCER
estimado, solo si es más alto que el que había.

RGPD: todo lo que se envía al modelo se seudonimiza antes (nombre de la cuenta, correos,
teléfonos, DNI…) y la respuesta se revierte para mostrarla. La trayectoria del gemelo ya está
guardada sin datos identificativos. No se guarda audio. De un documento adjunto a una
respuesta solo se guarda el texto, sin datos de contacto; el archivo se descarta.
"""

import logging
import re
from dataclasses import dataclass, field
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, Field, ValidationError
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.servicios import cv, empleo, formacion, futuro
from gemelo_core.ia import ClienteIA, ErrorIA
from gemelo_core.modelos import (
    Competencia,
    Entrevista,
    EspecialidadFormativa,
    Evidencia,
    Gemelo,
    GemeloCompetencia,
    Ocupacion,
    Oferta,
    Usuario,
)
from gemelo_core.seudonimizacion import eliminar_datos_contacto, seudonimizar

log = logging.getLogger(__name__)

PREGUNTAS = 5
# Nota media (de 0 a 5) a partir de la cual lo practicado cuenta como demostrado
UMBRAL_DEMOSTRADA = 3.5
# En una oferta o un curso se pueden demostrar varias competencias: como mucho estas
MAX_DEMOSTRADAS = 3
MAX_TEXTO_OFERTA = 4000
MAX_OFERTAS = 60
NIVELES = ("A1", "A2", "B1", "B2", "C1", "C2")
Tipo = Literal["oferta", "competencia", "formacion", "ingles"]
REF_INGLES = "ingles"
# Documento que el usuario adjunta a una respuesta (un certificado, un informe…)
MAX_ADJUNTO = 10 * 1024 * 1024
MAX_TEXTO_ADJUNTO = 6000
MIN_TEXTO_ADJUNTO = 20


class ErrorEntrenador(Exception):
    def __init__(self, codigo: str):
        super().__init__(codigo)
        self.codigo = codigo


# ---------------------------------------------------------------------------
# Qué se practica
# ---------------------------------------------------------------------------


@dataclass
class Objetivo:
    tipo: Tipo
    referencia: str
    titulo: str
    # Lo que el modelo necesita saber de lo que se practica
    contexto: str
    # Competencias que la práctica puede demostrar: (URI ESCO, título)
    candidatas: list[tuple[str, str]] = field(default_factory=list)
    oferta_id: int | None = None

    @property
    def en_ingles(self) -> bool:
        return self.tipo == "ingles"

    def guardable(self) -> dict:
        return {
            "contexto": self.contexto,
            "candidatas": [list(c) for c in self.candidatas],
        }


def objetivo_de(e: Entrevista) -> Objetivo:
    """El objetivo tal como se fijó al empezar (la ruta o la oferta pueden cambiar después)."""
    guardado = (e.plan or {}).get("objetivo", {})
    return Objetivo(
        e.tipo,  # type: ignore[arg-type]
        e.referencia,
        e.titulo,
        guardado.get("contexto", ""),
        [(u, t) for u, t in guardado.get("candidatas", [])],
        oferta_id=e.oferta_id,
    )


def _destino(s: Session, gemelo: Gemelo) -> Ocupacion | None:
    return s.get(Ocupacion, gemelo.destino_uri) if gemelo.destino_uri else None


def objetivo(s: Session, gemelo: Gemelo, tipo: str, referencia: str) -> Objetivo:
    """Lo que se va a practicar, con su contexto. `no_encontrado` si no existe o no está al
    alcance del usuario (un curso que no está en su ruta, por ejemplo)."""
    destino = _destino(s, gemelo)
    if tipo == "oferta":
        o = s.get(Oferta, int(referencia)) if referencia.isdigit() else None
        if o is None:
            raise ErrorEntrenador("no_encontrado")
        titulo = empleo.titulo_legible(o.titulo)
        pedidas = s.execute(
            text(
                "SELECT c.uri, c.titulo FROM oferta_competencia oc "
                "JOIN competencia c ON c.uri = oc.competencia_uri "
                "WHERE oc.oferta_id = :id ORDER BY c.titulo"
            ),
            {"id": o.id},
        ).all()
        empresa = empleo.empresa_visible(o.empresa)
        contexto = "\n".join(
            x
            for x in (
                f"Oferta de empleo: {titulo}",
                f"Empresa: {empresa}" if empresa else "",
                f"Lugar: {empleo.lugar(o.ubicacion, o.provincia)}" if o.provincia else "",
                f"Competencias que pide: {', '.join(t for _, t in pedidas)}" if pedidas else "",
                f"Texto de la oferta:\n{(o.texto or '')[:MAX_TEXTO_OFERTA]}",
            )
            if x
        )
        return Objetivo("oferta", str(o.id), titulo, contexto, list(pedidas), oferta_id=o.id)
    if tipo == "competencia":
        c = s.get(Competencia, referencia)
        if c is None:
            raise ErrorEntrenador("no_encontrado")
        contexto = f"Competencia ESCO: {c.titulo}\nDescripción: {c.descripcion or '—'}"
        if destino:
            contexto += f"\nPuesto al que aspira: {futuro.titulo_corto(destino.titulo)}"
        return Objetivo("competencia", c.uri, c.titulo, contexto, [(c.uri, c.titulo)])
    if tipo == "formacion":
        curso = (
            next(
                (x for x in formacion.ruta(s, gemelo, destino).cursos if x.codigo == referencia),
                None,
            )
            if destino
            else None
        )
        if curso is None:
            raise ErrorEntrenador("no_encontrado")
        e = s.get(EspecialidadFormativa, referencia)
        contexto = (
            f"Curso del catálogo del SEPE: {curso.denominacion}"
            + (f" ({curso.horas} horas)" if curso.horas else "")
            + f"\nFamilia profesional: {e.familia if e and e.familia else '—'}"
            + f"\nCompetencias que enseña: {', '.join(curso.cubre)}"
        )
        return Objetivo(
            "formacion",
            curso.codigo,
            curso.denominacion,
            contexto,
            list(zip(curso.uris, curso.cubre, strict=True)),
        )
    if tipo == "ingles":
        contexto = "Entrevista de trabajo en inglés para estimar el nivel MCER del candidato."
        if destino:
            contexto += f"\nPuesto al que aspira: {futuro.titulo_corto(destino.titulo)}"
        return Objetivo("ingles", REF_INGLES, "Inglés", contexto)
    raise ErrorEntrenador("no_encontrado")


def perfil(gemelo: Gemelo) -> str:
    """Experiencia reciente del gemelo para situar las preguntas (ya sin datos identificativos)."""
    lineas = []
    for e in futuro.ultimas_experiencias(gemelo):
        cuando = f"{e.inicio or '?'}–{e.fin or 'actualidad'}"
        lineas.append(f"- {e.puesto}" + (f" ({e.sector})" if e.sector else "") + f", {cuando}")
    return "\n".join(lineas) or "- Sin experiencia registrada"


# ---------------------------------------------------------------------------
# Modelo de lenguaje
# ---------------------------------------------------------------------------


def _texto(valor: object) -> object:
    return " ".join(valor.split()) if isinstance(valor, str) else valor


Texto = Annotated[str, BeforeValidator(_texto), Field(min_length=1)]


class Plan(BaseModel):
    # Una frase para el candidato: de qué tratará la entrevista
    temas: Annotated[Texto, Field(max_length=400)]
    preguntas: Annotated[list[Annotated[Texto, Field(max_length=500)]], Field(min_length=PREGUNTAS)]


class Siguiente(BaseModel):
    texto: Annotated[Texto, Field(max_length=600)]


def _puntuacion(valor: object) -> object:
    # El modelo a veces devuelve «3,5» o se sale del rango
    if isinstance(valor, str):
        valor = valor.replace(",", ".")
    try:
        return min(5.0, max(0.0, float(valor)))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return valor


class PreguntaValorada(BaseModel):
    # De qué trataba, en pocas palabras («Una desviación importante»)
    tema: Annotated[Texto, Field(max_length=80)]
    # STAR (situación, tarea, acción, resultado) o, en inglés, comprensión, gramática,
    # vocabulario y fluidez: si la respuesta lo cubre
    criterios: Annotated[list[bool], Field(min_length=4, max_length=4)]
    puntuacion: Annotated[float, BeforeValidator(_puntuacion), Field(ge=0, le=5)]
    consejo: Annotated[Texto, Field(max_length=400)]


class Demostrada(BaseModel):
    # Índice (desde 0) de la competencia candidata y pregunta (desde 1) en la que se demuestra
    competencia: int
    pregunta: int


def _solo_validas(valor: object) -> object:
    # Lo que no tenga la forma esperada se ignora: mejor no demostrar que fallar
    if not isinstance(valor, list):
        return []
    return [x for x in valor if isinstance(x, dict) and {"competencia", "pregunta"} <= x.keys()]


class Valoracion(BaseModel):
    titular: Annotated[Texto, Field(max_length=200)]
    detalle: Annotated[Texto, Field(max_length=600)]
    preguntas: list[PreguntaValorada]
    # Solo en inglés: nivel MCER estimado
    nivel: str | None = None
    # Competencias candidatas que las respuestas demuestran, con la respuesta que lo prueba
    demostradas: Annotated[list[Demostrada], BeforeValidator(_solo_validas)] = []


SISTEMA_PLAN = """Eres un entrevistador de selección de personal con experiencia. Preparas una \
entrevista simulada de {n} preguntas para que el candidato practique.

Reglas:
- {idioma}
- Preguntas abiertas, concretas y realistas, de una o dos frases, que pidan ejemplos vividos \
(situación, tarea, acción y resultado) y no definiciones de manual.
- De menos a más: la primera para romper el hielo y situar su experiencia; la última, sobre su \
motivación o cómo lo aplicaría en el puesto.
- Ajusta la dificultad a su experiencia. No inventes datos sobre el candidato.
- Si aparecen marcadores como [NOMBRE_1], no los uses.
- "temas" es una sola frase, dirigida al candidato y en segunda persona, que resume de qué \
tratarán las preguntas.

Devuelve solo JSON: {{"temas": "...", "preguntas": ["...", ...]}}"""

SISTEMA_SIGUIENTE = """Eres el entrevistador de una entrevista simulada. {idioma}

Tienes la pregunta prevista y lo que el candidato ha respondido hasta ahora. Formula la \
siguiente pregunta:
- Si la última respuesta deja algo interesante sin concretar, puedes enlazar con ello en una \
frase breve (sin valorar la respuesta ni dar la razón) y, después, haz la pregunta prevista o \
una variante que encaje mejor con lo que ha contado. Mantén el tema previsto.
- No elogies lo que ha contado («es impresionante», «buena respuesta»): la valoración llega \
al final.
- Si adjunta un documento, el sistema ya lo ha recibido y leído bien: no digas que ha habido un \
error ni que falta. Si no guarda relación con la pregunta, dilo en una frase breve y neutra («No \
veo la relación del documento con la pregunta») y continúa; si la guarda, puedes enlazar con él.
- Una o dos frases en total, con una sola pregunta. Tono cordial y profesional, sin halagos.
- Varía la forma de empezar: no abras siempre con «Mencionas…» o «Has dicho…»; a menudo \
basta con hacer la pregunta.
- No uses los marcadores como [NOMBRE_1].

Devuelve solo JSON: {{"texto": "..."}}"""

SISTEMA_VALORAR = """Eres un evaluador experto en selección de personal. Valoras las respuestas \
de un candidato en una entrevista simulada, con criterio exigente pero justo, para ayudarle a \
mejorar.

Si una respuesta trae un documento adjunto, tenlo en cuenta como prueba de lo que cuenta, \
pero valora sobre todo cómo responde a la pregunta. Si el documento no guarda relación con ella, \
no suma ni resta; dilo en el consejo.

Para cada respuesta:
- "tema": de qué trataba la pregunta, en 2 a 5 palabras y en español («Una desviación importante»).
- "criterios": cuatro valores true/false. {criterios}
- "puntuacion": de 0 a 5 (5 = respuesta excelente y completa; 3 = correcta pero mejorable; \
1 = muy pobre o no responde a la pregunta). Una respuesta vacía, evasiva o sin relación vale 0.
- "consejo": una o dos frases en español, en segunda persona: qué está bien y, si hace falta, \
empieza lo que debe mejorar por «Para mejorar:».

Además:
- "titular": una frase corta en español que resuma la entrevista, en segunda persona \
(máximo 12 palabras).
- "detalle": el punto fuerte y lo principal a mejorar, en español y en segunda persona, en \
25 palabras como mucho. Directo y amable: sin repetir el titular ni explicar el método.
{extra}
No inventes nada que el candidato no haya dicho. Ignora los marcadores como [NOMBRE_1].

Devuelve solo JSON: {{"titular": "...", "detalle": "...", "preguntas": [...]{campos}}}"""

STAR = "Por orden: describe la situación, la tarea o el reto, la acción que hizo y el resultado."
CRITERIOS_INGLES = (
    "Por orden: comprende la pregunta y responde a ella, gramática correcta para su nivel, "
    "vocabulario variado y preciso, y fluidez (ideas enlazadas y desarrolladas)."
)


def _llamar(ia: ClienteIA, sistema: str, usuario: str, esquema: type[BaseModel], **kw: Any):
    """Llamada al modelo con el texto del usuario seudonimizado y la salida validada."""
    seudo = seudonimizar(usuario, kw.pop("nombres", None))
    try:
        datos = ia.completar_json(
            [{"role": "system", "content": sistema}, {"role": "user", "content": seudo.texto}],
            **kw,
        )
        return esquema.model_validate(datos), seudo
    except ValidationError as e:
        raise ErrorIA(f"Respuesta del modelo no válida: {e.error_count()} errores") from e


def _idioma(o: Objetivo) -> str:
    return (
        "La entrevista es en inglés: escribe las preguntas en inglés claro, de nivel B1-B2."
        if o.en_ingles
        else "La entrevista es en español: escribe en español de España, tuteando."
    )


def generar_plan(ia: ClienteIA, o: Objetivo, gemelo: Gemelo, nombres: list[str]) -> Plan:
    sistema = SISTEMA_PLAN.format(n=PREGUNTAS, idioma=_idioma(o))
    usuario = f"{o.contexto}\n\nExperiencia del candidato:\n{perfil(gemelo)}"
    # Modelo ligero: el usuario espera la primera pregunta
    plan, seudo = _llamar(
        ia,
        sistema,
        usuario,
        Plan,
        modelo=ia.cfg.llm_modelo_ligero,
        temperatura=0.7,
        nombres=nombres,
    )
    return Plan(
        temas=seudo.revertir(plan.temas),
        preguntas=[seudo.revertir(p) for p in plan.preguntas[:PREGUNTAS]],
    )


def con_adjunto(t: dict, maximo: int = MAX_TEXTO_ADJUNTO) -> str:
    """La respuesta con el texto del documento que adjuntó, si lo hay."""
    a = t.get("adjunto")
    if not a:
        return t["texto"]
    doc = f"[Documento adjunto «{a['nombre']}»]\n{a['texto'][:maximo]}"
    return f"{t['texto']}\n{doc}" if t["texto"] else doc


def _conversacion(turnos: list[dict]) -> str:
    # Para preguntar basta un extracto del documento; la valoración lo recibe entero
    return "\n".join(
        f"{'Entrevistador' if t['rol'] == 'entrenador' else 'Candidato'}: {con_adjunto(t, 1500)}"
        for t in turnos
        if not t.get("previo")
    )


def siguiente_pregunta(
    ia: ClienteIA, o: Objetivo, plan: dict, turnos: list[dict], n: int, nombres: list[str]
) -> str:
    """La pregunta `n` (desde 0), adaptada a lo respondido. Si el modelo falla, la prevista."""
    prevista = plan["preguntas"][n]
    if n == 0:
        return prevista
    usuario = (
        f"{o.contexto}\n\nConversación hasta ahora:\n{_conversacion(turnos)}\n\n"
        f"Pregunta prevista ({n + 1} de {PREGUNTAS}): {prevista}"
    )
    try:
        r, seudo = _llamar(
            ia,
            SISTEMA_SIGUIENTE.format(idioma=_idioma(o)),
            usuario,
            Siguiente,
            modelo=ia.cfg.llm_modelo_ligero,
            temperatura=0.4,
            nombres=nombres,
        )
        return seudo.revertir(r.texto)
    except ErrorIA as e:
        log.warning("Pregunta adaptada no disponible, se usa la prevista: %s", e)
        return prevista


def valorar(
    ia: ClienteIA, o: Objetivo, pares: list[tuple[str, str]], nombres: list[str]
) -> Valoracion:
    """Valoración de las respuestas dadas (pares pregunta-respuesta)."""
    if o.en_ingles:
        extra = (
            f'- "nivel": el nivel MCER que muestran las respuestas ({", ".join(NIVELES)}). '
            "Sé prudente: si dudas entre dos, el más bajo.\n"
        )
        campos = ', "nivel": "B1"'
    elif len(o.candidatas) > 1:
        lista = "\n".join(f"{i}. {t}" for i, (_, t) in enumerate(o.candidatas))
        extra = (
            '- "demostradas": las competencias de esta lista que el candidato demuestra con '
            "hechos concretos en una respuesta (no basta con nombrarlas): su índice y el número "
            f"de la pregunta en la que lo hace; como mucho {MAX_DEMOSTRADAS}, de la más clara "
            f"a la menos:\n{lista}\n"
        )
        campos = ', "demostradas": [{"competencia": 0, "pregunta": 2}]'
    else:
        extra, campos = "", ""
    sistema = SISTEMA_VALORAR.format(
        criterios=CRITERIOS_INGLES if o.en_ingles else STAR, extra=extra, campos=campos
    )
    respuestas = "\n\n".join(
        f"Pregunta {i}: {p}\nRespuesta {i}: {r}" for i, (p, r) in enumerate(pares, 1)
    )
    # Un fallo puntual del modelo (o una respuesta incompleta) se reintenta una vez: si no, el
    # usuario se queda sin valoración tras terminar la entrevista
    for intento in (1, 2):
        try:
            v, seudo = _llamar(
                ia,
                sistema,
                f"{o.contexto}\n\n{respuestas}",
                Valoracion,
                temperatura=0,
                nombres=nombres,
            )
            if len(v.preguntas) < len(pares):
                raise ErrorIA("La valoración no incluye todas las respuestas")
            break
        except ErrorIA as e:
            if intento == 2:
                raise
            log.warning("Valoración fallida, se reintenta: %s", type(e.__cause__ or e).__name__)
    v.preguntas = v.preguntas[: len(pares)]
    for p in v.preguntas:
        p.consejo = seudo.revertir(p.consejo)
    v.titular, v.detalle = seudo.revertir(v.titular), seudo.revertir(v.detalle)
    v.nivel = (v.nivel or "").upper()[:2] or None
    if v.nivel not in NIVELES:
        v.nivel = None
    vistas: set[int] = set()
    validas = []
    for d in v.demostradas:
        if 0 <= d.competencia < len(o.candidatas) and 1 <= d.pregunta <= len(pares):
            if d.competencia not in vistas:
                vistas.add(d.competencia)
                validas.append(d)
    v.demostradas = validas[:MAX_DEMOSTRADAS]
    return v


# ---------------------------------------------------------------------------
# La práctica
# ---------------------------------------------------------------------------


def respondidas(e: Entrevista) -> int:
    return sum(1 for t in e.turnos or [] if t["rol"] == "usuario" and not t.get("previo"))


def _saludo(o: Objetivo, nombre: str) -> str:
    if o.en_ingles:
        return f"Hi {nombre}, nice to meet you." if nombre else "Hi, nice to meet you."
    con = f", {nombre}" if nombre else ""
    return f"Hola{con}. Gracias por venir." if o.tipo == "oferta" else f"Hola{con}."


def _cierre(o: Objetivo, nombre: str) -> str:
    if o.en_ingles:
        con = f", {nombre}" if nombre else ""
        return f"Thank you{con}. That was the last question. Your results are ready."
    con = f", {nombre}" if nombre else ""
    return (
        f"Gracias{con}. Hemos terminado. "
        "He preparado tu valoración: qué has hecho bien y qué mejorar."
    )


def _nombres(usuario: Usuario) -> list[str]:
    """Lo que se seudonimiza antes de llamar al modelo: el nombre completo y cada una de sus
    partes (el entrenador saluda con el nombre de pila)"""
    partes = usuario.nombre.split()
    return list(dict.fromkeys([" ".join(partes), *partes])) if partes else []


def nombre_de_pila(usuario: Usuario) -> str:
    """«Laura Gómez» → «Laura»: el entrenador saluda y se despide con el nombre de pila"""
    partes = usuario.nombre.split()
    return partes[0] if partes else ""


def apellidos(usuario: Usuario) -> list[str]:
    """Lo que no es el nombre de pila: nunca llega al modelo de voz"""
    return usuario.nombre.split()[1:]


def empezar(
    s: Session,
    ia: ClienteIA,
    usuario: Usuario,
    gemelo: Gemelo,
    o: Objetivo,
    previa: bool = False,
    texto_previo: str | None = None,
) -> Entrevista:
    """Nueva práctica con la primera pregunta. Con `previa`, el usuario ha preguntado antes
    qué le van a preguntar; con `texto_previo`, ha escrito algo antes de empezar. En los dos
    casos el entrenador le cuenta de qué hablarán y hace la primera. Una práctica a medias de
    lo mismo se descarta: empezar de nuevo es empezar de cero."""
    plan = generar_plan(ia, o, gemelo, _nombres(usuario))
    for vieja in s.scalars(
        select(Entrevista).where(
            Entrevista.gemelo_id == gemelo.id,
            Entrevista.tipo == o.tipo,
            Entrevista.referencia == o.referencia,
            Entrevista.estado == "en_curso",
        )
    ):
        s.delete(vieja)
    turnos: list[dict] = []
    if previa or texto_previo:
        pregunta = "What are you going to ask me?" if o.en_ingles else "¿Qué me vas a preguntar?"
        pregunta = texto_previo or pregunta
        vamos = "Let's start." if o.en_ingles else "Vamos con la primera."
        turnos.append({"rol": "usuario", "texto": pregunta, "previo": True})
        texto = f"{plan.temas} {vamos} {plan.preguntas[0]}"
    else:
        texto = f"{_saludo(o, nombre_de_pila(usuario))} {plan.preguntas[0]}"
    turnos.append({"rol": "entrenador", "texto": texto, "n": 0, "pregunta": plan.preguntas[0]})
    e = Entrevista(
        gemelo_id=gemelo.id,
        tipo=o.tipo,
        referencia=o.referencia,
        titulo=o.titulo,
        oferta_id=o.oferta_id,
        plan={**plan.model_dump(), "objetivo": o.guardable()},
        turnos=turnos,
    )
    s.add(e)
    s.flush()
    return e


def responder(
    s: Session,
    ia: ClienteIA,
    usuario: Usuario,
    gemelo: Gemelo,
    e: Entrevista,
    texto_respuesta: str,
    desde: int | None = None,
    voz: bool = False,
    adjunto: dict | None = None,
) -> Entrevista:
    """Añade la respuesta y la siguiente pregunta o, si era la última, el cierre. La
    valoración se pide aparte (`terminar`), porque tarda: así el cierre llega enseguida y la
    espera se ve en su sitio. Con `desde`, el usuario ha editado su mensaje número `desde`: la
    conversación sigue a partir de ahí (lo posterior se descarta)."""
    turnos = list(e.turnos or [])
    if desde is not None:
        if not (0 <= desde < len(turnos)) or turnos[desde]["rol"] != "usuario":
            raise ErrorEntrenador("turno_no_valido")
        previo = turnos[desde].get("previo", False)
        # Al editar el texto, el documento que adjuntó sigue con la respuesta
        adjunto = adjunto or turnos[desde].get("adjunto")
        turnos = turnos[:desde]
        if previo:
            # Ha cambiado lo que preguntó antes de empezar: se vuelve a empezar
            o = objetivo_de(e)
            turnos.append({"rol": "usuario", "texto": texto_respuesta, "previo": True})
            vamos = "Let's start." if o.en_ingles else "Vamos con la primera."
            turnos.append(
                {
                    "rol": "entrenador",
                    "texto": f"{e.plan['temas']} {vamos} {e.plan['preguntas'][0]}",
                    "n": 0,
                    "pregunta": e.plan["preguntas"][0],
                }
            )
            return _guardar(e, turnos, en_curso=True)
    elif not turnos or turnos[-1]["rol"] != "entrenador" or turnos[-1].get("n") is None:
        raise ErrorEntrenador("no_es_tu_turno")
    # El documento apoya la respuesta, no la sustituye
    if not texto_respuesta.strip():
        raise ErrorEntrenador("respuesta_vacia")
    n = turnos[-1]["n"]
    turno = {"rol": "usuario", "texto": texto_respuesta, "n": n, "voz": voz}
    if adjunto:
        turno["adjunto"] = adjunto
    turnos.append(turno)
    o = objetivo_de(e)
    if n + 1 < PREGUNTAS:
        pregunta = siguiente_pregunta(ia, o, e.plan, turnos, n + 1, _nombres(usuario))
        turnos.append({"rol": "entrenador", "texto": pregunta, "n": n + 1, "pregunta": pregunta})
        return _guardar(e, turnos, en_curso=True)
    turnos.append({"rol": "entrenador", "texto": _cierre(o, nombre_de_pila(usuario))})
    return _guardar(e, turnos, en_curso=True)


# Dictado: hasta unos cinco minutos de voz comprimida
MAX_AUDIO = 8 * 1024 * 1024
FORMATOS_AUDIO = ("audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac")


def transcribir(ia: ClienteIA, e: Entrevista, audio: bytes, mime: str) -> str:
    """Lo dictado, en texto. El audio solo pasa por memoria: ni se guarda ni se registra; lo
    que queda es el texto, que el usuario revisa antes de enviarlo."""
    mime = mime.split(";")[0].strip().lower()
    if mime not in FORMATOS_AUDIO:
        raise ErrorEntrenador("formato_no_valido")
    if len(audio) > MAX_AUDIO:
        raise ErrorEntrenador("audio_grande")
    texto = ia.transcribir(audio, mime, idioma="en" if objetivo_de(e).en_ingles else "es")
    if not texto.strip():
        raise ErrorEntrenador("sin_voz")
    return texto.strip()[:4000]


def leer_adjunto(contenido: bytes, nombre: str) -> dict:
    """El documento que adjunta a una respuesta: PDF, Word (.docx) o texto. Se guarda solo
    su texto (recortado y sin datos de contacto); el archivo se descarta."""
    if len(contenido) > MAX_ADJUNTO:
        raise ErrorEntrenador("archivo_grande")
    if contenido.startswith((b"%PDF", b"PK")):
        try:
            texto = cv.texto_de_archivo(contenido, MAX_ADJUNTO, MIN_TEXTO_ADJUNTO)
        except cv.ErrorCv as e:
            raise ErrorEntrenador(e.codigo) from e
    elif nombre.lower().endswith(".txt"):
        try:
            texto = contenido.decode("utf-8")
        except UnicodeDecodeError:
            texto = contenido.decode("latin-1")
        texto = "\n".join(linea.strip() for linea in texto.splitlines() if linea.strip())
        if len(texto) < MIN_TEXTO_ADJUNTO:
            raise ErrorEntrenador("sin_texto")
    else:
        raise ErrorEntrenador("formato_no_admitido")
    nombre = re.split(r"[\\/]", nombre)[-1].strip()[:120] or "documento"
    return {"nombre": nombre, "texto": eliminar_datos_contacto(texto)[:MAX_TEXTO_ADJUNTO]}


def para_leer(usuario: Usuario, e: Entrevista, n: int) -> tuple[str, str]:
    """El mensaje número `n` del entrenador listo para el servicio de voz, y su idioma. Solo
    se leen mensajes del entrenador de esta práctica, y sin datos que identifiquen al usuario:
    solo queda el nombre de pila («Hola, Laura Gómez.» → «Hola, Laura.»), sin apellidos ni
    contactos."""
    turnos = e.turnos or []
    if not (0 <= n < len(turnos)) or turnos[n]["rol"] != "entrenador":
        raise ErrorEntrenador("turno_no_valido")
    # Primero los contactos (un correo puede contener el nombre) y después el nombre
    texto = re.sub(r"\s*\[[A-Z_]+_\d+\]", "", seudonimizar(turnos[n]["texto"]).texto)
    pila = nombre_de_pila(usuario)
    if pila:
        completo = re.escape(" ".join(usuario.nombre.split()))
        texto = re.sub(rf"(?<!\w){completo}(?!\w)", pila, texto, flags=re.I)
    for apellido in apellidos(usuario):
        texto = re.sub(rf"\s*(?<!\w){re.escape(apellido)}(?!\w)", "", texto, flags=re.I)
    return texto.strip(), "en" if objetivo_de(e).en_ingles else "es"


def _guardar(e: Entrevista, turnos: list[dict], en_curso: bool) -> Entrevista:
    e.turnos = turnos
    if en_curso:
        # Seguir respondiendo una práctica que se dejó con valoración parcial la reabre
        e.estado, e.valoracion, e.nota_global = "en_curso", None, None
    return e


def pares(e: Entrevista, para_mostrar: bool = False) -> list[tuple[str, str]]:
    """(pregunta, respuesta) de cada pregunta respondida: tal como se hizo (para valorarla) o,
    `para_mostrar`, la pregunta sola, sin saludo."""
    clave = "pregunta" if para_mostrar else "texto"
    preguntas = {
        t["n"]: t.get(clave, t["texto"])
        for t in e.turnos or []
        if t["rol"] == "entrenador" and "n" in t
    }
    return [
        (preguntas.get(t["n"], ""), t["texto"] if para_mostrar else con_adjunto(t))
        for t in e.turnos or []
        if t["rol"] == "usuario" and not t.get("previo")
    ]


def terminar(
    s: Session,
    ia: ClienteIA,
    usuario: Usuario,
    gemelo: Gemelo,
    e: Entrevista,
    o: Objetivo | None = None,
) -> Entrevista:
    """Valora lo respondido. Solo una práctica completa cambia el gemelo: una parcial se
    valora, pero no cuenta (se puede seguir después). Ya valorada, no se repite."""
    if e.estado == "terminada":
        return e
    respuestas = pares(e)
    if not respuestas:
        raise ErrorEntrenador("sin_respuestas")
    o = o or objetivo_de(e)
    v = valorar(ia, o, respuestas, _nombres(usuario))
    nota = round(sum(p.puntuacion for p in v.preguntas) / len(v.preguntas), 1)
    completa = len(respuestas) == PREGUNTAS
    demostradas: list[str] = []
    nivel = None
    e.nivel_ingles_estimado = v.nivel if o.en_ingles else None
    if completa and o.en_ingles and v.nivel:
        # Solo sube: una práctica floja no borra el nivel que acredita el CV
        if gemelo.nivel_ingles not in NIVELES or NIVELES.index(v.nivel) > NIVELES.index(
            gemelo.nivel_ingles
        ):
            nivel = gemelo.nivel_ingles = v.nivel
    elif completa and len(o.candidatas) == 1 and nota >= UMBRAL_DEMOSTRADA:
        # Una competencia: cuenta la media; la mejor respuesta es la evidencia
        mejor = max(range(len(respuestas)), key=lambda i: v.preguntas[i].puntuacion)
        uri, titulo = o.candidatas[0]
        _demostrar(s, gemelo, e, uri, nota / 5, respuestas[mejor][1], v.preguntas[mejor].consejo)
        demostradas.append(titulo)
    elif completa and len(o.candidatas) > 1:
        # Oferta o curso: cada competencia, con la respuesta en la que se demuestra
        for d in v.demostradas:
            valorada = v.preguntas[d.pregunta - 1]
            if valorada.puntuacion >= UMBRAL_DEMOSTRADA:
                uri, titulo = o.candidatas[d.competencia]
                nivel_respuesta = valorada.puntuacion / 5
                texto_respuesta = respuestas[d.pregunta - 1][1]
                _demostrar(s, gemelo, e, uri, nivel_respuesta, texto_respuesta, valorada.consejo)
                demostradas.append(titulo)
    e.estado = "terminada"
    e.nota_global = nota
    e.valoracion = {
        "titular": v.titular,
        "detalle": v.detalle,
        "completa": completa,
        "preguntas": [p.model_dump() for p in v.preguntas],
        "demostradas": demostradas,
        "nivel": v.nivel,
        "nivel_al_gemelo": nivel,
    }
    return e


def _demostrar(
    s: Session,
    gemelo: Gemelo,
    e: Entrevista,
    uri: str,
    nivel: float,
    fragmento: str,
    explicacion: str,
) -> None:
    gc = s.get(GemeloCompetencia, (gemelo.id, uri))
    if gc is None:
        # Se demuestra algo que no estaba en el CV: entra en el gemelo como demostrada
        gc = GemeloCompetencia(gemelo_id=gemelo.id, competencia_uri=uri, num_evidencias=0)
        s.add(gc)
    gc.nivel_demostrado = max(gc.nivel_demostrado or 0, nivel)
    gc.num_evidencias = (gc.num_evidencias or 0) + 1
    s.add(
        Evidencia(
            gemelo_id=gemelo.id,
            competencia_uri=uri,
            origen="entrevista",
            fragmento=fragmento[:500],
            puntuacion=nivel,
            explicacion=explicacion,
            entrevista_id=e.id,
        )
    )


# ---------------------------------------------------------------------------
# Qué practicar
# ---------------------------------------------------------------------------


@dataclass
class Opcion:
    tipo: Tipo
    referencia: str
    titulo: str
    detalle: str
    empresa: str | None = None
    horas: int | None = None
    # Qué sabe el usuario de ello: falta | cv | practicada | demostrada (ofertas: None)
    estado: str | None = None
    ultima: Entrevista | None = None


@dataclass
class Opciones:
    destino: str | None
    ofertas: list[Opcion]
    competencias: list[Opcion]
    formaciones: list[Opcion]
    practicadas: int
    demostradas: int
    en_curso: int


def opciones(s: Session, gemelo: Gemelo) -> Opciones:
    """Ofertas del destino (de más a menos encaje), competencias (primero las que faltan al
    destino, luego las del CV) y cursos de la ruta de Formación, cada una con su última práctica."""
    ultimas: dict[tuple[str, str], Entrevista] = {}
    for e in s.scalars(
        select(Entrevista)
        .where(Entrevista.gemelo_id == gemelo.id)
        .order_by(Entrevista.actualizado_en)
    ):
        ultimas[(e.tipo, e.referencia)] = e
    suyas = s.execute(
        select(Competencia.uri, Competencia.titulo, GemeloCompetencia.nivel_demostrado)
        .join(GemeloCompetencia, GemeloCompetencia.competencia_uri == Competencia.uri)
        .where(GemeloCompetencia.gemelo_id == gemelo.id)
        .order_by(Competencia.titulo)
    ).all()

    def estado(tipo: str, ref: str, demostrada: bool, base: str) -> str:
        """Los dos círculos del gemelo: falta, en el CV (o a medias), practicada, demostrada."""
        e = ultimas.get((tipo, ref))
        terminada = e is not None and e.estado == "terminada"
        if demostrada or terminada and (e.valoracion or {}).get("demostradas"):
            return "demostrada"
        if terminada:
            return "practicada"
        return "cv" if e is not None and respondidas(e) else base

    destino = _destino(s, gemelo)
    ofertas: list[Opcion] = []
    faltan: list[Opcion] = []
    cursos: list[Opcion] = []
    if destino:
        for x in (
            empleo.ofertas_para(s, gemelo.id, destino.grupo_isco or "")[:MAX_OFERTAS]
            if destino.grupo_isco
            else []
        ):
            empresa = empleo.empresa_visible(x.empresa)
            sitio = empleo.lugar(x.ubicacion, x.provincia)
            ofertas.append(
                Opcion(
                    "oferta",
                    str(x.id),
                    empleo.titulo_legible(x.titulo),
                    " · ".join(p for p in (empresa, sitio) if p) or "",
                    empresa=empresa,
                    ultima=ultimas.get(("oferta", str(x.id))),
                )
            )
        d = futuro.detalle(s, gemelo.id, destino)
        faltan = [
            Opcion(
                "competencia",
                uri,
                titulo,
                "Te falta",
                estado=estado("competencia", uri, False, "falta"),
                ultima=ultimas.get(("competencia", uri)),
            )
            for uri, titulo in zip(d.faltan_uris, d.faltan, strict=True)
        ]
        for c in formacion.ruta(s, gemelo, destino).cursos:
            para = f"Para {c.cubre[0]}" if c.cubre else ""
            cursos.append(
                Opcion(
                    "formacion",
                    c.codigo,
                    c.denominacion,
                    " · ".join(p for p in (para, c.modalidad) if p),
                    horas=c.horas,
                    estado=estado("formacion", c.codigo, False, "falta"),
                    ultima=ultimas.get(("formacion", c.codigo)),
                )
            )
    del_cv = [
        Opcion(
            "competencia",
            uri,
            titulo,
            "Ya cuenta en tu gemelo" if demostrado is not None else "En tu CV",
            estado=estado("competencia", uri, demostrado is not None, "cv"),
            ultima=ultimas.get(("competencia", uri)),
        )
        for uri, titulo, demostrado in suyas
    ]
    ingles = ultimas.get(("ingles", REF_INGLES))
    nivel = gemelo.nivel_ingles
    opcion_ingles = Opcion(
        "ingles",
        REF_INGLES,
        "Inglés",
        f"Una entrevista en inglés · tu nivel: {nivel}" if nivel else "Una entrevista en inglés",
        estado=estado("ingles", REF_INGLES, False, "cv" if nivel else "falta"),
        ultima=ingles,
    )
    competencias = faltan + [opcion_ingles] + del_cv if destino else del_cv + [opcion_ingles]
    terminadas = [e for e in ultimas.values() if e.estado == "terminada"]
    return Opciones(
        destino=futuro.titulo_corto(destino.titulo) if destino else None,
        ofertas=ofertas,
        competencias=competencias,
        formaciones=cursos,
        practicadas=len(terminadas),
        demostradas=sum(1 for _, _, d in suyas if d is not None),
        en_curso=sum(1 for e in ultimas.values() if e.estado == "en_curso" and respondidas(e)),
    )
