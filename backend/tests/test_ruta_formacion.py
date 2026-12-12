# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.api import cuenta
from app.main import app
from app.servicios import correo
from gemelo_core.modelos import (
    Competencia,
    EspecialidadFormativa,
    Gemelo,
    GemeloCompetencia,
    Ocupacion,
    OcupacionCompetencia,
    Oferta,
    OfertaCompetencia,
    Usuario,
)

DIMENSION = 1024
COMPETENCIAS = ["contabilidad", "fiscalidad", "estadística", "auditoría", "SAP", "orientación"]
# El destino pide las cuatro primeras; la usuaria solo tiene contabilidad
ESENCIALES = [0, 1, 2, 3]
CURSOS = [  # código, denominación, horas, modalidad, competencia que enseña
    ("E2", "ESTADÍSTICA", 30, "Solo Teleformación", 2),
    ("E3", "AUDITORÍA", 20, "Solo Presencial", 3),
    ("E4", "SAP", 40, "Presencial y teleformación", 4),
    ("E5", "ORIENTACIÓN LABORAL", 10, "Solo Presencial", 5),
]
OFERTAS = [  # ISCO, competencias
    ("2413", [0, 4, 2]),
    ("2413", [0, 4, 1]),
    ("2411", [3, 4, 0]),
    # Misma familia (24), otro puesto: no debe proponer cursos de orientación
    ("2423", [5, 0, 1]),
    ("2423", [5, 0, 2]),
]


def vector(eje: int) -> list[float]:
    v = [0.0] * DIMENSION
    v[eje] = 1.0
    return v


@pytest.fixture
def laura(bd, monkeypatch):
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
        for isco in ("2413", "2411", "2423"):
            s.add(Ocupacion(uri=f"o/{isco}", titulo=f"puesto {isco}/otro", grupo_isco=isco))
        for codigo, denominacion, horas, modalidad, eje in CURSOS:
            s.add(
                EspecialidadFormativa(
                    codigo=codigo,
                    denominacion=denominacion,
                    horas=horas,
                    modalidad=modalidad,
                    embedding=vector(eje),
                )
            )
        s.flush()
        for c in ESENCIALES:
            s.add(
                OcupacionCompetencia(
                    ocupacion_uri="o/2413", competencia_uri=f"c/{c}", relacion="essential"
                )
            )
        for n, (isco, competencias) in enumerate(OFERTAS):
            oferta = Oferta(
                fuente="feina_activa",
                id_externo=str(n),
                titulo=f"Oferta {n}",
                empresa="Nexo",
                provincia="Barcelona",
                publicada_en=date(2026, 12, 1),
                ocupacion_uri=f"o/{isco}",
            )
            oferta.competencias = [
                OfertaCompetencia(competencia_uri=f"c/{c}", confianza=0.9) for c in competencias
            ]
            s.add(oferta)
        usuario = s.query(Usuario).filter_by(email=datos["email"]).one()
        gemelo = s.query(Gemelo).filter_by(usuario_id=usuario.id).one()
        gemelo.destino_uri = "o/2413"
        s.add(GemeloCompetencia(gemelo_id=gemelo.id, competencia_uri="c/0", nivel_declarado=0.6))
        s.commit()
    yield cliente
    with bd() as s:
        s.execute(text("TRUNCATE ocupacion, oferta, especialidad_formativa, gemelo CASCADE"))
        s.commit()


def test_la_ruta_lleva_al_destino_curso_a_curso(laura):
    r = laura.get("/api/formacion/ruta")
    assert r.status_code == 200
    ruta = r.json()
    assert (ruta["destino"], ruta["cubiertas"], ruta["total"]) == ("Puesto 2413", 1, 4)
    en_ruta = [c for c in ruta["cursos"] if c["en_ruta"]]
    # Fiscalidad no tiene curso; a igualdad de competencias y ofertas, primero el más corto
    assert [(c["codigo"], c["antes"], c["llegas"]) for c in en_ruta] == [
        ("E3", 1, 2),
        ("E2", 2, 3),
    ]
    assert (en_ruta[0]["denominacion"], en_ruta[0]["cubre"]) == ("Auditoría", ["auditoría"])
    assert (en_ruta[0]["modalidad"], en_ruta[1]["modalidad"]) == ("Presencial", "Online")


def test_propone_lo_que_piden_las_ofertas_del_mismo_puesto(laura):
    extra = [c for c in laura.get("/api/formacion/ruta").json()["cursos"] if not c["en_ruta"]]
    # SAP lo piden las tres ofertas del puesto; orientación, solo las de otro puesto
    assert [(c["codigo"], c["ofertas"], c["antes"], c["llegas"]) for c in extra] == [
        ("E4", 3, 3, 3)
    ]


def test_sin_destino_no_hay_ruta(laura, bd):
    with bd() as s:
        s.execute(text("UPDATE gemelo SET destino_uri = NULL"))
        s.commit()
    assert laura.get("/api/formacion/ruta").json() == {
        "destino": None,
        "cubiertas": 0,
        "total": 0,
        "cursos": [],
        "oferta": None,
    }


def test_la_ruta_exige_sesion(bd):
    assert TestClient(app).get("/api/formacion/ruta").status_code == 401


def test_empleo_filtra_las_ofertas_que_cuenta_el_curso(laura):
    sap = next(c for c in laura.get("/api/formacion/ruta").json()["cursos"] if c["codigo"] == "E4")
    r = laura.get("/api/empleo/ofertas", params={"curso": "E4"}).json()
    assert (r["curso"], r["total"]) == ("Sap", sap["ofertas"])
    # Estadística: solo la primera oferta del puesto la pide
    assert laura.get("/api/empleo/ofertas", params={"curso": "E2"}).json()["total"] == 1
    r = laura.get("/api/empleo/ofertas", params={"curso": "NO"})
    assert (r.status_code, r.json()["detail"]) == (404, "curso_fuera_de_ruta")


def test_formacion_filtra_los_cursos_que_pide_la_oferta(laura):
    ofertas = {o["titulo"]: o["id"] for o in laura.get("/api/empleo/ofertas").json()["ofertas"]}
    # La primera oferta pide contabilidad (ya la tiene), SAP y estadística
    primera = ofertas["Oferta 0"]
    r = laura.get("/api/formacion/ruta", params={"oferta": primera}).json()
    assert r["oferta"] == {"titulo": "Oferta 0", "cursos": ["E2", "E4"]}
    # La lista completa sigue ahí, y la página de la oferta cuenta los mismos cursos
    assert len(r["cursos"]) > 2
    assert laura.get(f"/api/empleo/ofertas/{primera}").json()["cursos"] == 2
    assert laura.get("/api/formacion/ruta").json()["oferta"] is None
    r = laura.get("/api/formacion/ruta", params={"oferta": 999999})
    assert (r.status_code, r.json()["detail"]) == (404, "oferta_no_encontrada")
