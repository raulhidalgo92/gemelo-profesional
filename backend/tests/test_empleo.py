# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.api import cuenta, empleo
from app.api.deps import obtener_cliente_ia
from app.main import app
from app.servicios import correo, futuro
from app.servicios import empleo as servicio_empleo
from app.servicios.empleo import contrato, empresa_visible, jornada, lugar, salario, titulo_legible
from gemelo_core.modelos import (
    Competencia,
    EspecialidadFormativa,
    Gemelo,
    GemeloCompetencia,
    Ocupacion,
    Oferta,
    OfertaCompetencia,
    Usuario,
)

DIMENSION = 1024
TEXTO = """Portar la comptabilitat de l'empresa.

Contrato: Contracte laboral temporal (6 mesos)

Jornada: Jornada parcial matí (20 hores - jornada setmanal)"""


def test_los_textos_de_las_fuentes_se_limpian():
    assert titulo_legible("CONTROLLER  FINANCIERO/A") == "Controller financiero/a"
    assert titulo_legible("Analista SAP FI") == "Analista SAP FI"
    assert titulo_legible("CONDUCTOR/ORA DE CAMIÓ_34314") == "Conductor/ora de camió"
    assert empresa_visible("Oficina de Treball del SOC") is None
    assert empresa_visible("Nexo Asesores") == "Nexo Asesores"
    assert lugar("Sant Antoni De Vilamajor", "Barcelona") == "Sant Antoni de Vilamajor"
    assert lugar(None, "León") == "León"
    assert lugar("Bañeza (La)", "León") == "La Bañeza"
    assert lugar("Navas del Marqués (Las)", "Ávila") == "Las Navas del Marqués"
    assert lugar(None, None) is None


def test_jornada_contrato_y_salario():
    assert jornada(TEXTO) == "Jornada parcial"
    assert contrato(TEXTO) == "Temporal, 6 meses"
    assert contrato("Contrato: Contracte laboral indefinit") == "Indefinido"
    assert (jornada("Sin datos"), contrato(None)) == (None, None)
    assert salario(Decimal("2000"), Decimal("2300"), "mes") == "2.000 – 2.300 €/mes"
    assert salario(Decimal("2100"), Decimal("2100"), "mes") == "2.100 €/mes"
    assert salario(None, None, None) is None


# ---------------------------------------------------------------------------
# API con datos de prueba
# ---------------------------------------------------------------------------


COMPETENCIAS = ["contabilidad", "presupuestos", "estadística", "fiscalidad"]
OFERTAS = [  # título, empresa, provincia, ISCO, competencias
    ("ANALISTA", "Nexo", "Barcelona", "2413", [0, 1, 2]),
    ("Contable", "Trama", "León", "2411", [0, 1, 3]),
    ("Fiscalista", "Trama", "León", "2413", [2, 3, 0]),
    ("Analista", "Nexo", "Barcelona", "2413", [0, 1, 2]),  # repetida
    ("Con poca información", "Nexo", "León", "2413", [0, 1]),
    ("De otra familia", "Nexo", "León", "3313", [0, 1, 2]),
]


def vector(eje: int) -> list[float]:
    v = [0.0] * DIMENSION
    v[eje] = 1.0
    return v


@pytest.fixture
def laura(bd, monkeypatch):
    """Usuaria con contabilidad y presupuestos, cuyo destino es analista financiera."""
    enviados = []
    monkeypatch.setattr(correo, "enviar", enviados.append)
    cuenta.limite_registro.reiniciar()
    cliente = TestClient(app, headers={"X-Requested-With": "gemelo"})
    datos = {"nombre": "Laura", "email": "laura@ejemplo.com", "contrasena": "una-clave-larga"}
    cliente.post("/api/cuenta/registro", json={**datos, "acepta_privacidad": True})
    codigo = enviados[-1]["Subject"][:6]
    cliente.post("/api/cuenta/verificar", json={"email": datos["email"], "codigo": codigo})

    with bd() as s:
        for i, titulo in enumerate(COMPETENCIAS):
            s.add(Competencia(uri=f"c/{i}", titulo=titulo, embedding=vector(i)))
        for isco in ("2413", "2411", "3313"):
            s.add(Ocupacion(uri=f"o/{isco}", titulo=f"puesto {isco}/otro", grupo_isco=isco))
        s.add(
            EspecialidadFormativa(
                codigo="E1", denominacion="ESTADÍSTICA", horas=30, embedding=vector(2)
            )
        )
        s.flush()
        for n, (titulo, empresa, provincia, isco, competencias) in enumerate(OFERTAS):
            oferta = Oferta(
                fuente="feina_activa",
                id_externo=str(n),
                titulo=titulo,
                empresa=empresa,
                provincia=provincia,
                texto=TEXTO,
                url="https://ejemplo.com",
                publicada_en=date(2026, 11, 20 - n),
                ocupacion_uri=f"o/{isco}",
            )
            oferta.competencias = [
                OfertaCompetencia(competencia_uri=f"c/{c}", confianza=0.9) for c in competencias
            ]
            s.add(oferta)
        usuario = s.query(Usuario).filter_by(email=datos["email"]).one()
        gemelo = s.query(Gemelo).filter_by(usuario_id=usuario.id).one()
        gemelo.destino_uri = "o/2413"
        for c in (0, 1):
            s.add(
                GemeloCompetencia(
                    gemelo_id=gemelo.id, competencia_uri=f"c/{c}", nivel_declarado=0.6
                )
            )
        s.commit()
    yield cliente
    with bd() as s:
        s.execute(text("TRUNCATE ocupacion, oferta, especialidad_formativa, gemelo CASCADE"))
        s.commit()


def test_las_ofertas_del_destino_van_de_mas_a_menos_encaje(laura, bd):
    datos = laura.get("/api/empleo/ofertas").json()
    assert (datos["destino"], datos["total"]) == ("Puesto 2413", 3)
    assert datos["provincias"] == ["Barcelona", "León"]
    # Ni repetidas, ni de otra familia, ni con menos de tres competencias
    assert [(o["titulo"], o["cubiertas"], o["competencias_total"]) for o in datos["ofertas"]] == [
        ("Analista", 2, 3),
        ("Contable", 2, 3),
        ("Fiscalista", 1, 3),
    ]
    # El mismo número que anuncian «Mi gemelo» y «Mi futuro»
    with bd() as s:
        assert futuro.ofertas_del_grupo(s, "2413") == datos["total"]


def test_se_filtran_por_provincia_y_por_paginas(laura):
    leon = laura.get("/api/empleo/ofertas", params={"provincia": "León"}).json()
    assert [o["titulo"] for o in leon["ofertas"]] == ["Contable", "Fiscalista"]
    assert leon["provincias"] == ["Barcelona", "León"]
    resto = laura.get("/api/empleo/ofertas", params={"desde": 2}).json()
    assert (resto["total"], [o["titulo"] for o in resto["ofertas"]]) == (3, ["Fiscalista"])


def test_sin_destino_no_hay_ofertas(laura, bd):
    with bd() as s:
        s.execute(text("UPDATE gemelo SET destino_uri = NULL"))
        s.commit()
    datos = laura.get("/api/empleo/ofertas").json()
    assert (datos["destino"], datos["ofertas"]) == (None, [])


def test_el_detalle_explica_el_encaje(laura):
    primera = laura.get("/api/empleo/ofertas").json()["ofertas"][0]["id"]
    r = laura.get(f"/api/empleo/ofertas/{primera}")
    assert r.status_code == 200
    o = r.json()
    assert (o["cubiertas"], o["competencias_total"], o["cursos"]) == (2, 3, 1)
    assert {"titulo": "contabilidad", "por": "contabilidad"} in o["tiene"]
    assert o["faltan"] == ["estadística"]
    assert (o["jornada"], o["contrato"]) == ("Jornada parcial", "Temporal, 6 meses")
    assert [p["titulo"] for p in o["parecidas"]] == ["Contable", "Fiscalista"]


def test_una_oferta_retirada_de_su_web_no_enlaza(laura, bd, monkeypatch):
    primera = laura.get("/api/empleo/ofertas").json()["ofertas"][0]["id"]
    with bd() as s:
        s.execute(text("UPDATE oferta SET fuente = 'ecyl' WHERE id = :id"), {"id": primera})
        s.commit()
    monkeypatch.setattr(servicio_empleo, "enlace_publicado", lambda url: False)
    o = laura.get(f"/api/empleo/ofertas/{primera}").json()
    assert (o["url"], o["retirada"]) == (None, True)
    monkeypatch.setattr(servicio_empleo, "enlace_publicado", lambda url: True)
    o = laura.get(f"/api/empleo/ofertas/{primera}").json()
    assert (o["url"], o["retirada"]) == ("https://ejemplo.com", False)


class _Respuesta:
    def __init__(self, estado):
        self.status_code = estado

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


@pytest.mark.parametrize(("estado", "publicado"), [(200, True), (404, False), (410, False)])
def test_se_comprueba_si_el_enlace_sigue_publicado(monkeypatch, estado, publicado):
    monkeypatch.setattr(servicio_empleo, "_comprobados", {})
    pedidas = []

    def falso(metodo, url, **_):
        pedidas.append((metodo, url))
        return _Respuesta(estado)

    monkeypatch.setattr(servicio_empleo.httpx, "stream", falso)
    assert servicio_empleo.enlace_publicado("https://ejemplo.com/o") is publicado
    # La segunda vez se responde de memoria
    assert servicio_empleo.enlace_publicado("https://ejemplo.com/o") is publicado
    assert pedidas == [("GET", "https://ejemplo.com/o")]


def test_sin_respuesta_el_enlace_se_da_por_publicado(monkeypatch):
    monkeypatch.setattr(servicio_empleo, "_comprobados", {})

    def caido(*_, **__):
        raise servicio_empleo.httpx.ConnectTimeout("sin respuesta")

    monkeypatch.setattr(servicio_empleo.httpx, "stream", caido)
    assert servicio_empleo.enlace_publicado("https://ejemplo.com/o") is True


def test_una_oferta_que_no_existe_da_404(laura):
    assert laura.get("/api/empleo/ofertas/999999").status_code == 404


def test_empleo_exige_sesion(bd):
    assert TestClient(app).get("/api/empleo/ofertas").status_code == 401


# ---------------------------------------------------------------------------
# Oferta pegada (modelo de lenguaje simulado)
# ---------------------------------------------------------------------------

PEGADA = "Buscamos analista financiero/a. Contabilidad, estadística y fiscalidad. " * 2


@pytest.fixture
def con_ia(laura, monkeypatch):
    """La extracción devuelve el puesto 2413 y tres competencias, sin llamar al modelo."""
    empleo.limite_pegadas.reiniciar()
    monkeypatch.setattr(
        servicio_empleo, "analizar_pegada", lambda s, ia, texto: ("o/2413", ["c/0", "c/2", "c/3"])
    )
    app.dependency_overrides[obtener_cliente_ia] = lambda: object()
    yield laura
    app.dependency_overrides.pop(obtener_cliente_ia, None)


def test_una_oferta_pegada_se_compara_con_el_gemelo(con_ia):
    r = con_ia.post("/api/empleo/pegada", json={"texto": PEGADA})
    assert r.status_code == 200
    o = r.json()
    assert (o["titulo"], o["cubiertas"], o["competencias_total"]) == ("Puesto 2413", 1, 3)
    assert o["faltan"] == ["estadística", "fiscalidad"]
    assert o["cursos"] == 1
    assert [p["titulo"] for p in o["parecidas"]] == ["Analista", "Contable", "Fiscalista"]


def test_una_oferta_pegada_sin_competencias_no_se_puede_comparar(con_ia, monkeypatch):
    monkeypatch.setattr(servicio_empleo, "analizar_pegada", lambda s, ia, texto: (None, []))
    r = con_ia.post("/api/empleo/pegada", json={"texto": PEGADA})
    assert (r.status_code, r.json()["detail"]) == (422, "sin_competencias")


def test_un_texto_demasiado_corto_no_se_analiza(con_ia):
    assert con_ia.post("/api/empleo/pegada", json={"texto": "Analista"}).status_code == 422


def test_las_ofertas_pegadas_tienen_un_limite(con_ia, monkeypatch):
    monkeypatch.setattr(empleo, "limite_pegadas", empleo.seguridad.Limitador(1, 3600))
    assert con_ia.post("/api/empleo/pegada", json={"texto": PEGADA}).status_code == 200
    assert con_ia.post("/api/empleo/pegada", json={"texto": PEGADA}).status_code == 429


def test_sin_ia_no_se_analiza_la_oferta(laura):
    app.dependency_overrides[obtener_cliente_ia] = lambda: None
    try:
        r = laura.post("/api/empleo/pegada", json={"texto": PEGADA})
    finally:
        app.dependency_overrides.pop(obtener_cliente_ia, None)
    assert (r.status_code, r.json()["detail"]) == (503, "ia_no_disponible")


def test_la_oferta_pegada_se_seudonimiza_antes_del_modelo(monkeypatch):
    enviados = []

    def proponer(ia, texto):
        enviados.append(texto)
        return []

    monkeypatch.setattr(servicio_empleo, "proponer_terminos", proponer)
    monkeypatch.setattr(servicio_empleo, "asociar_a_esco", lambda *a, **k: [])
    monkeypatch.setattr(servicio_empleo, "ocupacion_probable", lambda s, ia, t: enviados.append(t))
    texto = "Analista financiero. Envía tu CV a rrhh@empresa.es o llama al 612 345 678."
    assert servicio_empleo.analizar_pegada(None, None, texto) == (None, [])
    assert all("rrhh@empresa.es" not in t and "612 345 678" not in t for t in enviados)
