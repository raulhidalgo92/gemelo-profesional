# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.api import cuenta
from app.api.deps import obtener_cliente_ia
from app.main import app
from app.servicios import correo
from app.servicios.futuro import (
    Candidato,
    destinos_validos,
    elegir_caminos,
    por_que,
    titulo_corto,
    ultimas_experiencias,
)
from gemelo_core.modelos import (
    Competencia,
    EspecialidadFormativa,
    Gemelo,
    GemeloCompetencia,
    MapeoEscoOnet,
    Ocupacion,
    OcupacionCompetencia,
    OcupacionOnet,
    TransicionOnet,
    Usuario,
)

DIMENSION = 1024


def candidato(isco: str, encaje: float, nivel: str = "Primary-Short", uri: str = "") -> Candidato:
    return Candidato(
        uri=uri or f"o/{isco}-{encaje}",
        titulo=isco,
        isco=isco,
        nivel_onet=nivel,
        desde_actual=True,
        total=10,
        cubiertas=round(encaje * 10),
    )


# ---------------------------------------------------------------------------
# Reglas
# ---------------------------------------------------------------------------


def test_titulo_corto_toma_la_primera_forma():
    assert titulo_corto("analista financiero/analista financiera") == "Analista financiero"
    assert titulo_corto("contable") == "Contable"


def test_no_se_proponen_puestos_de_menor_nivel_ni_de_la_trayectoria():
    lista = [
        candidato("4311", 0.9),  # menor nivel que el actual (gran grupo 4 > 3)
        candidato("3313", 0.9),  # ocupación de la propia trayectoria
        candidato("0110", 0.9),  # fuerzas armadas
        candidato("2411", 0.7),
    ]
    assert [c.isco for c in destinos_validos(lista, "3341", {"3341", "3313"})] == ["2411"]


def test_cada_camino_tiene_un_sentido_distinto():
    lista = [
        candidato("2411", 0.88),
        candidato("2413", 0.73),
        candidato("1211", 0.72, "Primary-Long"),
        candidato("1219", 0.60),
        candidato("2621", 0.71),
    ]
    caminos = dict(elegir_caminos(lista, "3341"))
    assert caminos["giro"].isco == "2411"  # el de más encaje
    assert caminos["crecer"].isco == "1219"  # dirección; antes las relaciones directas
    assert caminos["nuevo"].isco == "2621"  # otra familia: ni 33, ni 24, ni 12


def test_sin_destinos_no_hay_caminos():
    assert elegir_caminos([], "3341") == []


def test_sin_puestos_de_direccion_crecer_es_un_gran_grupo_superior():
    caminos = dict(elegir_caminos([candidato("3313", 0.9), candidato("2411", 0.6)], "4311"))
    assert (caminos["giro"].isco, caminos["crecer"].isco) == ("3313", "2411")


def test_el_por_que_se_construye_con_los_datos():
    c = candidato("2411", 0.88)
    assert por_que("giro", c, mas_demanda=True) == (
        "Salida directa de tu puesto (O*NET), el que más encaja contigo, el de más ofertas"
    )
    assert por_que("otro", None, mas_demanda=False).startswith(
        "No es una salida habitual de tu puesto (O*NET)"
    )
    assert por_que("otro", c, mas_demanda=False) == "Salida directa de tu puesto (O*NET)"


def test_ultimas_experiencias_terminan_en_la_actual():
    gemelo = Gemelo(
        trayectoria={
            "experiencias": [
                {"puesto": "Responsable", "inicio": 2026, "fin": None},
                {"puesto": "Auxiliar", "inicio": 2015, "fin": 2018},
                {"puesto": "Contable", "inicio": 2018, "fin": 2026},
                {"puesto": "Becaria", "inicio": 2014, "fin": 2015},
            ]
        }
    )
    assert [e.puesto for e in ultimas_experiencias(gemelo)] == [
        "Auxiliar",
        "Contable",
        "Responsable",
    ]


# ---------------------------------------------------------------------------
# API con datos de prueba
# ---------------------------------------------------------------------------


def vector(*ejes: int) -> list[float]:
    """Vector unitario repartido entre unos ejes: dos conceptos se parecen si comparten ejes."""
    v = [0.0] * DIMENSION
    for e in ejes:
        v[e] = 1 / len(ejes) ** 0.5
    return v


ESCO = "http://data.europa.eu/esco"
COMPETENCIAS = {  # título: eje
    "contabilidad": 1,
    "gestionar presupuestos": 2,
    "dirigir equipos": 3,
    "estadística": 4,
    "economía": 5,
    "archivística": 6,
    "liderazgo": 7,
}
OCUPACIONES = {  # uri: (título, ISCO, competencias esenciales)
    "actual": ("responsable de oficina", "3341", ["dirigir equipos", "contabilidad"]),
    "analista": (
        "analista financiero/analista financiera",
        "2413",
        ["contabilidad", "gestionar presupuestos", "dirigir equipos", "liderazgo", "estadística"],
    ),
    "directora": (
        "director financiero/directora financiera",
        "1211",
        ["contabilidad", "gestionar presupuestos", "dirigir equipos", "economía", "estadística"],
    ),
    "archivero": (
        "archivero/archivera",
        "2621",
        ["archivística", "contabilidad", "dirigir equipos", "economía", "estadística"],
    ),
}


@pytest.fixture
def laura(bd, monkeypatch):
    """Usuaria con sesión, un gemelo con trayectoria y un pequeño mercado de prueba."""
    enviados = []
    monkeypatch.setattr(correo, "enviar", enviados.append)
    cuenta.limite_registro.reiniciar()
    cliente = TestClient(app, headers={"X-Requested-With": "gemelo"})
    datos = {"nombre": "Laura", "email": "laura@ejemplo.com", "contrasena": "una-clave-larga"}
    cliente.post("/api/cuenta/registro", json={**datos, "acepta_privacidad": True})
    codigo = enviados[-1]["Subject"][:6]
    cliente.post("/api/cuenta/verificar", json={"email": datos["email"], "codigo": codigo})

    with bd() as s:
        for titulo, eje in COMPETENCIAS.items():
            s.add(Competencia(uri=f"{ESCO}/skill/{eje}", titulo=titulo, embedding=vector(eje)))
        for clave, (titulo, isco, _) in OCUPACIONES.items():
            s.add(
                Ocupacion(
                    uri=f"{ESCO}/occupation/{clave}",
                    titulo=titulo,
                    grupo_isco=isco,
                    embedding=vector(10),
                )
            )
            s.add(OcupacionOnet(codigo=clave, titulo=titulo))
        s.flush()
        for clave, (_, _, esenciales) in OCUPACIONES.items():
            uri = f"{ESCO}/occupation/{clave}"
            s.add(MapeoEscoOnet(ocupacion_uri=uri, onet_codigo=clave))
            for nombre in esenciales:
                s.add(
                    OcupacionCompetencia(
                        ocupacion_uri=uri,
                        competencia_uri=f"{ESCO}/skill/{COMPETENCIAS[nombre]}",
                        relacion="essential",
                    )
                )
        s.flush()
        for indice, destino in enumerate(("analista", "directora", "archivero"), 1):
            s.add(
                TransicionOnet(
                    origen="actual", destino=destino, nivel="Primary-Short", indice=indice
                )
            )
        s.add(
            EspecialidadFormativa(
                codigo="ADGG0001",
                denominacion="ANÁLISIS ESTADÍSTICO",
                horas=30,
                embedding=vector(4),
            )
        )
        usuario = s.query(Usuario).filter_by(email=datos["email"]).one()
        # El registro ya crea el gemelo: se le pone la trayectoria de un CV
        gemelo = s.query(Gemelo).filter_by(usuario_id=usuario.id).one()
        gemelo.trayectoria = {
            "experiencias": [
                {"puesto": "Auxiliar administrativa", "inicio": 2018, "fin": 2020},
                {"puesto": "Responsable de oficina", "inicio": 2020, "fin": None},
            ]
        }
        for nombre in ("contabilidad", "gestionar presupuestos", "dirigir equipos", "liderazgo"):
            s.add(
                GemeloCompetencia(
                    gemelo_id=gemelo.id,
                    competencia_uri=f"{ESCO}/skill/{COMPETENCIAS[nombre]}",
                    nivel_declarado=0.6,
                )
            )
        s.commit()

    # Sin IA: el puesto se sitúa en ESCO por texto
    app.dependency_overrides[obtener_cliente_ia] = lambda: None
    yield cliente
    app.dependency_overrides.pop(obtener_cliente_ia, None)
    with bd() as s:
        s.execute(
            text("TRUNCATE ocupacion, ocupacion_onet, especialidad_formativa, gemelo CASCADE")
        )
        s.commit()


def test_mi_futuro_propone_caminos_explicados(laura):
    r = laura.get("/api/futuro")
    assert r.status_code == 200
    datos = r.json()
    assert [e["puesto"] for e in datos["experiencias"]] == [
        "Auxiliar administrativa",
        "Responsable de oficina",
    ]
    caminos = {c["tipo"]: c for c in datos["caminos"]}
    assert set(caminos) == {"crecer", "giro", "nuevo"}

    giro = caminos["giro"]
    assert (giro["titulo"], giro["encaje"], giro["competencias_total"]) == (
        "Analista financiero",
        80,
        5,
    )
    assert {"titulo": "contabilidad", "por": "contabilidad"} in giro["tiene"]
    assert giro["faltan"] == ["estadística"]
    # Lo que falta se cubre con un curso del SEPE parecido en significado
    assert giro["cursos"] == [
        {
            "codigo": "ADGG0001",
            "denominacion": "ANÁLISIS ESTADÍSTICO",
            "horas": 30,
            "cubre": ["estadística"],
        }
    ]
    assert (giro["horas_formacion"], giro["formacion_completa"]) == (30, True)
    assert giro["por_que"].startswith("Salida directa de tu puesto (O*NET)")

    assert (caminos["crecer"]["titulo"], caminos["crecer"]["encaje"]) == ("Director financiero", 60)
    assert (caminos["nuevo"]["titulo"], caminos["nuevo"]["encaje"]) == ("Archivero", 40)


def test_sin_cv_no_hay_caminos(bd, laura):
    with bd() as s:
        s.execute(text("UPDATE gemelo SET trayectoria = NULL"))
        s.commit()
    datos = laura.get("/api/futuro").json()
    assert (datos["experiencias"], datos["caminos"]) == ([], [])


def test_buscar_cualquier_puesto_con_su_encaje(laura):
    r = laura.get("/api/futuro/puestos", params={"q": "archiv"})
    assert r.status_code == 200
    assert [(p["titulo"], p["cubiertas"], p["competencias_total"]) for p in r.json()] == [
        ("Archivero", 2, 5)
    ]


def test_los_puestos_buscados_van_de_mas_a_menos_encaje(laura):
    puestos = laura.get("/api/futuro/puestos", params={"q": "fin"}).json()
    assert [p["titulo"] for p in puestos] == ["Analista financiero", "Director financiero"]


def test_el_camino_hasta_cualquier_puesto(laura):
    r = laura.get("/api/futuro/caminos", params={"ocupacion": f"{ESCO}/occupation/archivero"})
    assert r.status_code == 200
    camino = r.json()
    assert (camino["tipo"], camino["faltan"]) == (
        "otro",
        ["archivística", "economía", "estadística"],
    )
    # Solo hay curso para una de las tres: la formación no lo cubre todo
    assert (camino["horas_formacion"], camino["formacion_completa"]) == (30, False)
    # El archivero está relacionado en O*NET con el puesto actual
    assert camino["por_que"] == "Salida directa de tu puesto (O*NET)"
    r = laura.get("/api/futuro/caminos", params={"ocupacion": f"{ESCO}/occupation/no-existe"})
    assert r.status_code == 404


def test_elegir_un_destino(laura):
    uri = f"{ESCO}/occupation/archivero"
    assert laura.put("/api/futuro/destino", json={"ocupacion_uri": uri}).status_code == 204
    # El panel de «Mi gemelo» lo recibe con lo que necesita para orientar al usuario
    assert laura.get("/api/gemelo").json()["destino"] == {
        "titulo": "Archivero",
        "ofertas": 0,
        "cursos": 1,
        "horas_formacion": 30,
        "tiene": 2,
        "faltan": 3,
    }
    datos = laura.get("/api/futuro").json()
    # Es uno de los caminos propuestos: no se repite como «otro destino»
    assert (datos["destino_uri"], datos["otro_destino"]) == (uri, None)

    otro = f"{ESCO}/occupation/no-existe"
    assert laura.put("/api/futuro/destino", json={"ocupacion_uri": otro}).status_code == 404


def test_sin_sesion_no_hay_futuro(bd):
    assert TestClient(app).get("/api/futuro").status_code == 401
