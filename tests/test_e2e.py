"""Tests de punta a punta contra el sistema levantado en modo emuladores:

    docker compose -f docker-compose.yml -f docker-compose.emulators.yml up -d --build
    pip install -r tests/requirements.txt
    pytest tests/ -v

Los análisis se hacen con un colegiado de prueba con licencia (creado en el emulador de Auth).

Comprueba el flujo completo (orquestador → MS1 → MS2 → MS4), la paridad numérica con el
notebook de entrenamiento y la gestión de entradas no válidas.
"""
import io
import json
import os
from pathlib import Path

import httpx
import pytest
from PIL import Image

API = os.getenv("ACRALIS_API", "http://localhost:8000")
PARITY_DIR = Path(__file__).resolve().parents[1] / "models" / "parity"


@pytest.fixture(scope="session")
def client():
    from test_auth_licencias import activate, admin_create_license, create_profile, emulators_up, make_admin, sign_up
    if not emulators_up():
        pytest.skip("requiere el stack en modo emuladores (docker-compose.emulators.yml)")
    admin_uid, admin_token = make_admin()
    code, _ = admin_create_license(admin_uid, admin_token)
    uid, token, email = sign_up()
    create_profile(uid, token, email)
    activate(uid, token, email, code)
    with httpx.Client(base_url=API, timeout=60, headers={"Authorization": f"Bearer {token}"}) as c:
        yield c


def png_bytes(size, color=(120, 80, 60)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def test_health_all_services_up(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok", body
    assert body["services"]["ms4-modelo"]["model_loaded"] is True


def test_model_card_exposes_thresholds(client):
    card = client.get("/api/model").json()
    t = card["thresholds"]
    assert 0 < t["referral"] <= t["high"] < 1


def parity_cases():
    path = PARITY_DIR / "expected.json"
    if not path.exists():
        return []
    spec = json.loads(path.read_text(encoding="utf-8"))
    return [(c, spec["tolerance"]) for c in spec["cases"]]


@pytest.mark.parametrize("case,tol", parity_cases(), ids=lambda v: v["file"] if isinstance(v, dict) else "")
def test_parity_with_training_notebook(client, case, tol):
    """La probabilidad servida por el sistema == la calculada en el notebook 04 para la misma imagen."""
    data = (PARITY_DIR / case["file"]).read_bytes()
    r = client.post("/api/analyze", files={"image": (case["file"], data, "image/jpeg")},
                    data={"patient_code": "TEST-PARIDAD", "site": "planta"})
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert abs(result["probability"] - case["probability"]) < tol, (result["probability"], case["probability"])
    assert result["risk"] == {"bajo": "low", "medio": "medium", "alto": "high"}[case["risk"]]


def test_analysis_has_report_fields(client):
    r = client.post("/api/analyze", files={"image": ("lesion.png", png_bytes((600, 400)), "image/png")},
                    data={"patient_code": "TEST-HIST"})
    assert r.status_code == 200, r.text
    analysis = r.json()
    assert analysis["disclaimer"] and analysis["result"]["thresholds"] and analysis["explanation"]["shape"] == [7, 7]


def test_rejects_non_image(client):
    r = client.post("/api/analyze", files={"image": ("notas.txt", b"hola", "text/plain")})
    assert r.status_code == 415


def test_rejects_too_small_image(client):
    r = client.post("/api/analyze", files={"image": ("mini.png", png_bytes((100, 100)), "image/png")})
    assert r.status_code == 422


def test_dark_image_gets_quality_warning(client):
    r = client.post("/api/analyze", files={"image": ("oscura.png", png_bytes((400, 400), (5, 5, 5)), "image/png")})
    assert r.status_code == 200, r.text
    assert r.json()["quality"]["ok"] is False


def test_rejects_invalid_patient_code(client):
    r = client.post("/api/analyze", files={"image": ("l.png", png_bytes((400, 400)), "image/png")},
                    data={"patient_code": "Juan Pérez; DROP"})
    assert r.status_code == 422
