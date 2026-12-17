# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app.api import cuenta
from app.api import entrenador as api_entrenador
from app.api.deps import obtener_cliente_ia
from app.main import app
from app.servicios import correo, entrenador
from gemelo_core.ia import ErrorIA
from gemelo_core.modelos import (
    Competencia,
    Entrevista,
    Evidencia,
    Gemelo,
    GemeloCompetencia,
    Oferta,
    OfertaCompetencia,
)

ESCO = "http://data.europa.eu/esco/skill"
ESTADISTICA = f"{ESCO}/estadistica"
PRESUPUESTOS = f"{ESCO}/presupuestos"
EXCEL = f"{ESCO}/excel"
RESPUESTA_BUENA = "En marzo vi una desviación del 12 %, revisé las facturas y recuperamos 4.300 €."


class IAFalsa:
    """Modelo de lenguaje simulado: responde según la tarea y guarda lo que recibe."""

    def __init__(self, puntuaciones=(4, 4, 4, 4, 4), nivel=None, demostradas=()):
        self.cfg = SimpleNamespace(llm_modelo_ligero="ligero", llm_modelo="normal")
        self.puntuaciones, self.nivel, self.demostradas = puntuaciones, nivel, demostradas
        self.recibido: list[str] = []
        self.fallar_siguiente = False

    def sintetizar(self, texto, *, idioma="es"):
        self.leido = (texto, idioma)
        return b"mp3"

    def transcribir(self, audio, mime, *, idioma="es"):
        self.transcrito = (len(audio), mime, idioma)
        return "" if audio == b"silencio" else "  Lo que he dicho  "

    def completar_json(self, mensajes, **kwargs):
        sistema, usuario = mensajes[0]["content"], mensajes[1]["content"]
        self.recibido.append(usuario)
        if "Preparas una entrevista" in sistema:
            return {
                "temas": "Te preguntaré por tu experiencia.",
                "preguntas": [f"Pregunta prevista {i}" for i in range(1, 7)],
            }
        if "Formula la" in sistema:
            if self.fallar_siguiente:
                raise ErrorIA("caído")
            return {"texto": "Pregunta adaptada"}
        n = usuario.count("Respuesta ")
        return {
            "titular": "Buena entrevista.",
            "detalle": "Concretas bien.",
            "preguntas": [
                {
                    "tema": f"Tema {i}",
                    "criterios": [True, True, True, i % 2 == 0],
                    "puntuacion": str(self.puntuaciones[i]).replace(".", ","),
                    "consejo": "Para mejorar: di el resultado.",
                }
                for i in range(n)
            ],
            "nivel": self.nivel,
            "demostradas": list(self.demostradas),
        }


# ---------------------------------------------------------------------------
# Sin base de datos
# ---------------------------------------------------------------------------


def _objetivo(**kw):
    datos = {
        "tipo": "competencia",
        "referencia": ESTADISTICA,
        "titulo": "estadística",
        "contexto": "Competencia ESCO: estadística",
        "candidatas": [(ESTADISTICA, "estadística")],
    }
    return entrenador.Objetivo(**{**datos, **kw})


def test_la_valoracion_se_limpia():
    ia = IAFalsa(
        puntuaciones=(3.5, 9, 1, 2, 2),
        demostradas=[
            {"competencia": 1, "pregunta": 2},
            {"competencia": 1, "pregunta": 1},  # repetida
            {"competencia": 7, "pregunta": 1},  # no existe
            {"competencia": 0, "pregunta": 9},  # pregunta que no se hizo
            3,  # sin forma
        ],
    )
    o = _objetivo(tipo="oferta", candidatas=[(EXCEL, "excel"), (PRESUPUESTOS, "presupuestos")])
    v = entrenador.valorar(ia, o, [("P1", "R1"), ("P2", "R2")], [])
    assert [p.puntuacion for p in v.preguntas] == [3.5, 5.0]
    assert [(d.competencia, d.pregunta) for d in v.demostradas] == [(1, 2)]


def test_el_nivel_de_ingles_se_normaliza():
    ia = IAFalsa(nivel="b1+")
    v = entrenador.valorar(ia, _objetivo(tipo="ingles", candidatas=[]), [("Q", "A")], [])
    assert v.nivel == "B1"


def test_si_falla_la_pregunta_adaptada_se_hace_la_prevista():
    ia = IAFalsa()
    ia.fallar_siguiente = True
    plan = {"preguntas": ["Primera", "Segunda"]}
    turnos = [{"rol": "entrenador", "texto": "Primera", "n": 0}]
    assert entrenador.siguiente_pregunta(ia, _objetivo(), plan, turnos, 1, []) == "Segunda"
    # La primera no se adapta: no hay nada a lo que adaptarla
    assert entrenador.siguiente_pregunta(ia, _objetivo(), plan, [], 0, []) == "Primera"
    assert len(ia.recibido) == 1  # solo se intentó la segunda


def test_una_valoracion_incompleta_es_un_error():
    class Corta(IAFalsa):
        def completar_json(self, mensajes, **kwargs):
            datos = super().completar_json(mensajes, **kwargs)
            datos["preguntas"] = datos["preguntas"][:1]
            return datos

    with pytest.raises(ErrorIA):
        entrenador.valorar(Corta(), _objetivo(), [("P1", "R1"), ("P2", "R2")], [])


# ---------------------------------------------------------------------------
# Con base de datos
# ---------------------------------------------------------------------------


def _usuario(nombre: str, email: str) -> TestClient:
    enviados = []
    correo.enviar = enviados.append  # restaurado por el fixture
    cliente = TestClient(app, headers={"X-Requested-With": "gemelo"})
    datos = {"nombre": nombre, "email": email, "contrasena": "una-clave-larga"}
    cliente.post("/api/cuenta/registro", json={**datos, "acepta_privacidad": True})
    codigo = enviados[-1]["Subject"][:6]
    cliente.post("/api/cuenta/verificar", json={"email": email, "codigo": codigo})
    return cliente


@pytest.fixture
def ana(bd, monkeypatch):
    """Usuaria con sesión, dos competencias en su CV y el modelo de lenguaje simulado."""
    monkeypatch.setattr(correo, "enviar", correo.enviar)
    cuenta.limite_registro.reiniciar()
    api_entrenador.limite_llamadas.reiniciar()
    with bd() as s:
        s.add_all(
            [
                Competencia(uri=ESTADISTICA, titulo="estadística"),
                Competencia(uri=PRESUPUESTOS, titulo="gestionar presupuestos"),
                Competencia(uri=EXCEL, titulo="utilizar hojas de cálculo"),
            ]
        )
        s.commit()
    cliente = _usuario("Ana", "ana@ejemplo.com")
    with bd() as s:
        # El registro crea el gemelo
        gemelo = s.scalar(select(Gemelo))
        gemelo.nivel_ingles = "B1"
        s.add(GemeloCompetencia(gemelo_id=gemelo.id, competencia_uri=EXCEL, nivel_declarado=0.5))
        s.commit()
    ia = IAFalsa()
    app.dependency_overrides[obtener_cliente_ia] = lambda: ia
    yield cliente, ia
    app.dependency_overrides.pop(obtener_cliente_ia, None)
    with bd() as s:
        s.execute(text("TRUNCATE oferta CASCADE"))
        s.commit()


def _practicar(cliente, tipo, ref, respuestas=5, previa=False):
    r = cliente.post(
        "/api/entrenador/practicas", json={"tipo": tipo, "referencia": ref, "previa": previa}
    )
    assert r.status_code == 201, r.text
    p = r.json()
    for i in range(respuestas):
        r = cliente.post(
            f"/api/entrenador/practicas/{p['id']}/respuestas",
            json={"texto": f"{RESPUESTA_BUENA} Me llamo Ana, ana@correo.com ({i})"},
        )
        assert r.status_code == 200, r.text
        p = r.json()
    return p


def test_una_practica_completa_demuestra_la_competencia(ana, bd):
    cliente, ia = ana
    p = _practicar(cliente, "competencia", ESTADISTICA)
    assert p["turnos"][0]["texto"] == "Hola, Ana. Pregunta prevista 1"
    assert p["turnos"][2]["texto"] == "Pregunta adaptada"
    # Tras la quinta, el cierre; la valoración se pide aparte
    assert p["turnos"][-1]["texto"].startswith("Gracias, Ana. Hemos terminado.")
    assert (p["estado"], p["respondidas"], p["resultado"]) == ("en_curso", 5, None)

    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar").json()
    resultado = r["resultado"]
    assert (r["estado"], resultado["completa"], resultado["nota"]) == ("terminada", True, 4.0)
    assert resultado["demostradas"] == ["estadística"]
    # En el resultado, la pregunta sin el saludo
    assert resultado["preguntas"][0]["pregunta"] == "Pregunta prevista 1"

    with bd() as s:
        gc = s.scalar(
            select(GemeloCompetencia).where(GemeloCompetencia.competencia_uri == ESTADISTICA)
        )
        assert (gc.nivel_declarado, gc.nivel_demostrado, gc.num_evidencias) == (None, 0.8, 1)
        ev = s.scalar(select(Evidencia).where(Evidencia.origen == "entrevista"))
        assert ev.entrevista_id == p["id"] and RESPUESTA_BUENA in ev.fragmento

    # Al modelo no le llegan el nombre ni el correo
    for dato in ("Ana", "ana@correo.com"):
        assert all(dato not in enviado for enviado in ia.recibido)

    # Valorar dos veces no suma otra evidencia
    cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar")
    with bd() as s:
        assert s.query(Evidencia).filter_by(origen="entrevista").count() == 1

    # La lista lo refleja
    lista = cliente.get("/api/entrenador").json()
    estadistica = next(c for c in lista["competencias"] if c["referencia"] == ESTADISTICA)
    assert estadistica["estado"] == "demostrada"
    assert (lista["practicadas"], lista["demostradas"]) == (1, 1)


def test_con_nota_baja_no_se_demuestra(ana, bd):
    cliente, ia = ana
    ia.puntuaciones = (3, 3, 3, 4, 4)  # media 3,4
    p = _practicar(cliente, "competencia", EXCEL)
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar").json()
    assert (r["resultado"]["nota"], r["resultado"]["demostradas"]) == (3.4, [])
    with bd() as s:
        assert s.scalar(select(GemeloCompetencia.nivel_demostrado)) is None
    lista = cliente.get("/api/entrenador").json()
    excel = next(c for c in lista["competencias"] if c["referencia"] == EXCEL)
    assert excel["estado"] == "practicada"
    assert excel["ultima"]["nota"] == 3.4


def test_terminar_antes_no_cambia_el_gemelo_y_se_puede_seguir(ana, bd):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=2)
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar").json()
    assert (r["resultado"]["completa"], len(r["resultado"]["preguntas"])) == (False, 2)
    assert r["resultado"]["demostradas"] == []
    with bd() as s:
        assert s.get(GemeloCompetencia, (s.scalar(select(Gemelo.id)), ESTADISTICA)) is None

    # Seguir respondiendo la reabre
    r = cliente.post(
        f"/api/entrenador/practicas/{p['id']}/respuestas", json={"texto": "Sigo"}
    ).json()
    assert (r["estado"], r["resultado"], r["respondidas"]) == ("en_curso", None, 3)


def test_sin_respuestas_no_hay_valoracion(ana):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=0)
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar")
    assert (r.status_code, r.json()["detail"]) == (409, "sin_respuestas")


def test_tras_el_cierre_no_se_responde(ana):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA)
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/respuestas", json={"texto": "Otra"})
    assert (r.status_code, r.json()["detail"]) == (409, "no_es_tu_turno")


def test_editar_un_mensaje_sigue_desde_ahi(ana):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=3)
    assert len(p["turnos"]) == 7
    # Turno 3: la segunda respuesta
    r = cliente.post(
        f"/api/entrenador/practicas/{p['id']}/respuestas", json={"texto": "Mejor así", "desde": 3}
    ).json()
    assert [t["texto"] for t in r["turnos"][3:]] == ["Mejor así", "Pregunta adaptada"]
    assert r["respondidas"] == 2
    # Una pregunta del entrenador no se edita
    r = cliente.post(
        f"/api/entrenador/practicas/{p['id']}/respuestas", json={"texto": "No", "desde": 0}
    )
    assert r.status_code == 409


def test_que_me_vas_a_preguntar(ana):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=1, previa=True)
    assert p["turnos"][0] == {
        "rol": "usuario",
        "texto": "¿Qué me vas a preguntar?",
        "n": None,
        "previo": True,
        "voto": None,
        "voz": False,
    }
    assert p["turnos"][1]["texto"] == (
        "Te preguntaré por tu experiencia. Vamos con la primera. Pregunta prevista 1"
    )
    # Lo previo no cuenta como respuesta
    assert p["respondidas"] == 1


def test_escribir_antes_de_empezar(ana):
    cliente, _ = ana
    r = cliente.post(
        "/api/entrenador/practicas",
        json={"tipo": "competencia", "referencia": ESTADISTICA, "texto": "Estoy algo nerviosa"},
    )
    assert r.status_code == 201
    turnos = r.json()["turnos"]
    assert turnos[0]["texto"] == "Estoy algo nerviosa" and turnos[0]["previo"]
    assert turnos[1]["texto"].endswith("Vamos con la primera. Pregunta prevista 1")
    assert r.json()["respondidas"] == 0


def test_empezar_de_nuevo_descarta_la_practica_a_medias(ana, bd):
    cliente, _ = ana
    vieja = _practicar(cliente, "competencia", ESTADISTICA, respuestas=2)
    nueva = _practicar(cliente, "competencia", ESTADISTICA, respuestas=0)
    with bd() as s:
        assert [e.id for e in s.scalars(select(Entrevista))] == [nueva["id"]]
    assert vieja["id"] != nueva["id"]


def test_en_una_oferta_cuenta_la_respuesta_que_lo_demuestra(ana, bd):
    cliente, ia = ana
    with bd() as s:
        o = Oferta(fuente="usuario", id_externo="1", titulo="ANALISTA FINANCIERO", texto="…")
        s.add(o)
        s.flush()
        for uri in (EXCEL, PRESUPUESTOS):
            s.add(OfertaCompetencia(oferta_id=o.id, competencia_uri=uri))
        s.commit()
        oferta_id = o.id
    # Media 3, pero la segunda respuesta (5) demuestra presupuestos y la cuarta (2), Excel
    ia.puntuaciones = (2, 5, 3, 2, 3)
    ia.demostradas = [{"competencia": 0, "pregunta": 2}, {"competencia": 1, "pregunta": 4}]
    p = _practicar(cliente, "oferta", str(oferta_id))
    assert p["titulo"] == "Analista financiero"
    assert p["turnos"][0]["texto"].startswith("Hola, Ana. Gracias por venir.")
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar").json()
    # Las candidatas van por orden alfabético: gestionar presupuestos, utilizar hojas de cálculo
    assert r["resultado"]["demostradas"] == ["gestionar presupuestos"]
    with bd() as s:
        gc = s.get(GemeloCompetencia, (s.scalar(select(Gemelo.id)), PRESUPUESTOS))
        assert gc.nivel_demostrado == 1.0


def test_el_ingles_solo_sube(ana, bd):
    cliente, ia = ana
    ia.nivel = "A2"
    p = _practicar(cliente, "ingles", "ingles")
    assert p["turnos"][0]["texto"] == "Hi Ana, nice to meet you. Pregunta prevista 1"
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar").json()
    assert (r["resultado"]["nivel"], r["resultado"]["nivel_al_gemelo"]) == ("A2", None)
    with bd() as s:
        assert s.scalar(select(Gemelo.nivel_ingles)) == "B1"

    ia.nivel = "B2"
    p = _practicar(cliente, "ingles", "ingles")
    r = cliente.post(f"/api/entrenador/practicas/{p['id']}/terminar").json()
    assert r["resultado"]["nivel_al_gemelo"] == "B2"
    with bd() as s:
        assert s.scalar(select(Gemelo.nivel_ingles)) == "B2"


def test_votar_una_pregunta(ana, bd):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=0)
    ruta = f"/api/entrenador/practicas/{p['id']}/turnos/0/voto"
    assert cliente.put(ruta, json={"voto": "no"}).status_code == 204
    assert cliente.get(f"/api/entrenador/practicas/{p['id']}").json()["turnos"][0]["voto"] == "no"


def test_cada_cual_ve_solo_sus_practicas(ana):
    cliente, _ = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=0)
    otra = _usuario("Eva", "eva@ejemplo.com")
    assert otra.get(f"/api/entrenador/practicas/{p['id']}").status_code == 404


def test_sin_ia_no_se_practica(ana):
    cliente, _ = ana
    app.dependency_overrides[obtener_cliente_ia] = lambda: None
    r = cliente.post(
        "/api/entrenador/practicas", json={"tipo": "competencia", "referencia": ESTADISTICA}
    )
    assert (r.status_code, r.json()["detail"]) == (503, "ia_no_disponible")


def test_lo_que_no_existe(ana):
    cliente, _ = ana
    for tipo, ref in (("competencia", f"{ESCO}/no"), ("oferta", "999999"), ("formacion", "X")):
        r = cliente.post("/api/entrenador/practicas", json={"tipo": tipo, "referencia": ref})
        assert (r.status_code, r.json()["detail"]) == (404, "no_encontrado"), (tipo, r.text)


def test_sin_destino_solo_lo_del_cv_y_el_ingles(ana):
    cliente, _ = ana
    lista = cliente.get("/api/entrenador").json()
    assert lista["destino"] is None and lista["ofertas"] == [] and lista["formaciones"] == []
    assert [(c["tipo"], c["titulo"], c["estado"]) for c in lista["competencias"]] == [
        ("competencia", "utilizar hojas de cálculo", "cv"),
        ("ingles", "Inglés", "cv"),
    ]
    assert json.dumps(lista)  # serializable


def test_dictar_una_respuesta(ana):
    cliente, ia = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=0)
    url = f"/api/entrenador/practicas/{p['id']}/transcribir"
    r = cliente.post(url, files={"audio": ("voz.webm", b"audio", "audio/webm;codecs=opus")})
    assert r.status_code == 200 and r.json() == {"texto": "Lo que he dicho"}
    assert ia.transcrito == (5, "audio/webm", "es")
    # Lo dictado se envía como cualquier respuesta, marcado como voz
    r = cliente.post(
        f"/api/entrenador/practicas/{p['id']}/respuestas",
        json={"texto": "Lo que he dicho", "voz": True},
    )
    assert r.json()["turnos"][1]["voz"] is True
    # Sin voz, otro formato o demasiado grande
    vacio = cliente.post(url, files={"audio": ("v.webm", b"silencio", "audio/webm")})
    assert vacio.status_code == 422 and vacio.json()["detail"] == "sin_voz"
    otro = cliente.post(url, files={"audio": ("v.txt", b"hola", "text/plain")})
    assert otro.status_code == 415
    grande = b"x" * (entrenador.MAX_AUDIO + 1)
    assert cliente.post(url, files={"audio": ("v.webm", grande, "audio/webm")}).status_code == 413


def test_escuchar_al_entrenador_sin_datos_personales(ana):
    cliente, ia = ana
    p = _practicar(cliente, "competencia", ESTADISTICA, respuestas=0)
    r = cliente.get(f"/api/entrenador/practicas/{p['id']}/turnos/0/voz")
    assert r.status_code == 200 and r.content == b"mp3"
    assert r.headers["content-type"] == "audio/mpeg"
    texto, idioma = ia.leido
    assert idioma == "es" and texto.startswith("Hola.") and "Ana" not in texto
    # Solo mensajes del entrenador de esta práctica
    assert cliente.get(f"/api/entrenador/practicas/{p['id']}/turnos/5/voz").status_code == 409


def test_para_leer_quita_el_nombre_y_los_contactos():
    e = SimpleNamespace(
        turnos=[
            {"rol": "entrenador", "texto": "Gracias, Ana. Escríbeme a ana@correo.es si quieres."}
        ],
        plan={
            "objetivo": {
                "tipo": "competencia",
                "referencia": "x",
                "titulo": "x",
                "contexto": "",
                "candidatas": [],
            }
        },
        tipo="competencia",
        referencia="x",
        titulo="x",
        oferta_id=None,
    )
    usuario = SimpleNamespace(nombre="Ana")
    texto, _ = entrenador.para_leer(usuario, e, 0)
    assert texto == "Gracias. Escríbeme a si quieres."
