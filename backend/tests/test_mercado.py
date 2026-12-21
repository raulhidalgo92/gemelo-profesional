# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.api.deps import obtener_sesion
from app.main import app


def teardown_function():
    app.dependency_overrides.clear()


def test_el_resumen_es_publico_y_cuenta_lo_cargado():
    sesion = MagicMock()
    # En el orden en que se consultan
    sesion.scalar.side_effect = [2938, 13479, 18460, 7544, 5958]
    sesion.execute.return_value.tuples.return_value.all.return_value = [
        ("ecyl", 1202),
        ("feina_activa", 4756),
    ]
    app.dependency_overrides[obtener_sesion] = lambda: sesion
    r = TestClient(app).get("/api/mercado/resumen")
    assert r.status_code == 200
    assert r.json() == {
        "ocupaciones": 2938,
        "competencias": 13479,
        "transiciones": 18460,
        "formaciones": 7544,
        "ofertas": 5958,
        "ofertas_por_fuente": {"ecyl": 1202, "feina_activa": 4756},
    }
