"""Tests de seguridad: Firebase Auth + reglas de Firestore + licencias + orquestador.

Se ejecutan contra los EMULADORES de Firebase (nunca contra el proyecto real):

    docker compose -f docker-compose.yml -f docker-compose.emulators.yml up -d --build
    pytest tests/test_auth_licencias.py -v

Cubren: acceso sin sesión, perfil propio vs ajeno, que un colegiado no pueda crear ni listar
licencias, la activación atómica de un código (y que no se pueda reutilizar), revocación,
caducidad, guardar análisis solo con licencia, y el análisis completo con un token válido.
"""
import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest

API = os.getenv("ACRALIS_API", "http://localhost:8000")
AUTH = "http://localhost:9099"
FS = "http://localhost:8080"
PROJECT = "acralisispodoscan"
DOCS = f"{FS}/v1/projects/{PROJECT}/databases/(default)/documents"
OWNER = {"Authorization": "Bearer owner"}           # el emulador ignora las reglas con este token
PARITY = Path(__file__).resolve().parents[1] / "models" / "parity"


def emulators_up() -> bool:
    try:
        return httpx.get(FS, timeout=2).status_code == 200 and \
            httpx.get(f"{API}/api/health", timeout=5).json()["services"]["auth"]["mode"] == "emulador"
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not emulators_up(), reason="requiere el stack en modo emuladores")


# ----------------------------------------------------------------- utilidades REST
def fs_value(v):
    if v is None:
        return {"nullValue": None}
    if isinstance(v, bool):
        return {"booleanValue": v}
    if isinstance(v, int):
        return {"integerValue": str(v)}
    if isinstance(v, datetime):
        return {"timestampValue": v.isoformat().replace("+00:00", "Z")}
    if isinstance(v, dict):
        return {"mapValue": {"fields": {k: fs_value(x) for k, x in v.items()}}}
    return {"stringValue": str(v)}


def fields(d):
    return {k: fs_value(v) for k, v in d.items()}


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def sign_up():
    email = f"test-{uuid.uuid4().hex[:8]}@acralis.test"
    r = httpx.post(f"{AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key",
                   json={"email": email, "password": "contrasena-de-prueba", "returnSecureToken": True})
    r.raise_for_status()
    return r.json()["localId"], r.json()["idToken"], email


def profile(email):
    return {"displayName": "Colegiada de Prueba", "role": "podologia", "colegiadoNumber": "28/1234",
            "colegio": "COPOMA", "center": "Clínica de prueba", "defaultSite": "planta", "theme": "light",
            "email": email, "license": None}


def create_profile(uid, token, email):
    return httpx.patch(f"{DOCS}/users/{uid}", headers=bearer(token), json={"fields": fields(profile(email))})


def commit(token, writes):
    return httpx.post(f"{DOCS.rsplit('/documents', 1)[0]}/documents:commit", headers=bearer(token), json={"writes": writes})


def doc_name(path):
    return f"projects/{PROJECT}/databases/(default)/documents/{path}"


def make_admin():
    uid, token, email = sign_up()
    assert create_profile(uid, token, email).status_code == 200
    httpx.patch(f"{DOCS}/admins/{uid}", headers=OWNER, json={"fields": fields({"email": email})}).raise_for_status()
    return uid, token


def admin_create_license(admin_uid, admin_token, days=365):
    code = "ACR-TEST-" + uuid.uuid4().hex[:8].upper()
    r = commit(admin_token, [{
        "update": {"name": doc_name(f"licenses/{code}"),
                   "fields": fields({"days": days, "status": "available", "note": "test", "createdBy": admin_uid})},
        "currentDocument": {"exists": False},
        "updateTransforms": [{"fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME"}],
    }])
    return code, r


def activate(uid, token, email, code, days=365):
    """Activación atómica: lo mismo que hace el frontend con writeBatch."""
    return commit(token, [
        {"update": {"name": doc_name(f"licenses/{code}"),
                    "fields": fields({"status": "active", "usedBy": uid, "usedByEmail": email})},
         "updateMask": {"fieldPaths": ["status", "usedBy", "usedByEmail", "activatedAt"]},
         "updateTransforms": [{"fieldPath": "activatedAt", "setToServerValue": "REQUEST_TIME"}]},
        {"update": {"name": doc_name(f"users/{uid}"), "fields": {"license": fs_value({"code": code, "days": days})}},
         "updateMask": {"fieldPaths": ["license.code", "license.days", "license.activatedAt", "updatedAt"]},
         "updateTransforms": [{"fieldPath": "license.activatedAt", "setToServerValue": "REQUEST_TIME"},
                              {"fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME"}]},
    ])


def analyze(token=None):
    img = PARITY / json.loads((PARITY / "expected.json").read_text())["cases"][-1]["file"]
    headers = bearer(token) if token else {}
    return httpx.post(f"{API}/api/analyze", headers=headers, timeout=60,
                      files={"image": (img.name, img.read_bytes(), "image/jpeg")})


@pytest.fixture(scope="module")
def admin():
    return make_admin()


# ----------------------------------------------------------------- tests
def test_analyze_requires_login():
    assert analyze().status_code == 401


def test_user_without_profile_cannot_analyze():
    _, token, _ = sign_up()
    r = analyze(token)
    assert r.status_code == 403 and "perfil" in r.json()["detail"]


def test_profile_is_private():
    uid_a, tok_a, email_a = sign_up()
    uid_b, tok_b, _ = sign_up()
    assert create_profile(uid_a, tok_a, email_a).status_code == 200
    assert httpx.get(f"{DOCS}/users/{uid_a}", headers=bearer(tok_a)).status_code == 200
    assert httpx.get(f"{DOCS}/users/{uid_a}", headers=bearer(tok_b)).status_code == 403


def test_user_cannot_self_assign_license_on_signup():
    uid, token, email = sign_up()
    data = profile(email) | {"license": {"code": "INVENTADA", "days": 365}}
    r = httpx.patch(f"{DOCS}/users/{uid}", headers=bearer(token), json={"fields": fields(data)})
    assert r.status_code == 403


def test_user_cannot_create_or_list_licenses(admin):
    uid, token, email = sign_up()
    create_profile(uid, token, email)
    _, r = admin_create_license(uid, token)      # un colegiado intentando emitir una licencia
    assert r.status_code == 403
    assert httpx.get(f"{DOCS}/licenses", headers=bearer(token)).status_code == 403


def test_without_license_cannot_analyze_nor_save():
    uid, token, email = sign_up()
    create_profile(uid, token, email)
    r = analyze(token)
    assert r.status_code == 403 and "licencia" in r.json()["detail"]
    r = commit(token, [{"update": {"name": doc_name(f"users/{uid}/analyses/{uuid.uuid4().hex}"),
                                   "fields": fields({"result": {"risk": "low"}, "model_version": "x"})},
                        "updateTransforms": [{"fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME"}]}])
    assert r.status_code == 403


def test_full_flow_activate_analyze_save_and_revoke(admin):
    admin_uid, admin_token = admin
    code, r = admin_create_license(admin_uid, admin_token)
    assert r.status_code == 200, r.text
    uid, token, email = sign_up()
    create_profile(uid, token, email)

    assert activate(uid, token, email, code).status_code == 200
    me = httpx.get(f"{API}/api/me", headers=bearer(token)).json()
    assert me["license_ok"] is True and me["license_code"] == code

    res = analyze(token)
    assert res.status_code == 200, res.text
    expected = json.loads((PARITY / "expected.json").read_text())["cases"][-1]
    assert abs(res.json()["result"]["probability"] - expected["probability"]) < 1e-3

    r = commit(token, [{"update": {"name": doc_name(f"users/{uid}/analyses/{uuid.uuid4().hex}"),
                                   "fields": fields({"result": {"risk": res.json()["result"]["risk"]},
                                                     "model_version": res.json()["model_version"]})},
                        "updateTransforms": [{"fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME"}]}])
    assert r.status_code == 200, r.text

    # Otro colegiado no puede reutilizar el mismo código.
    uid2, token2, email2 = sign_up()
    create_profile(uid2, token2, email2)
    assert activate(uid2, token2, email2, code).status_code == 403

    # Revocación por el admin: deja de poder analizar.
    r = httpx.patch(f"{DOCS}/licenses/{code}?updateMask.fieldPaths=status", headers=bearer(admin_token),
                    json={"fields": fields({"status": "revoked"})})
    assert r.status_code == 200, r.text
    r = analyze(token)
    assert r.status_code == 403 and "revocada" in r.json()["detail"]


def test_user_cannot_extend_own_license(admin):
    admin_uid, admin_token = admin
    code, _ = admin_create_license(admin_uid, admin_token, days=30)
    uid, token, email = sign_up()
    create_profile(uid, token, email)
    assert activate(uid, token, email, code, days=30).status_code == 200
    r = httpx.patch(f"{DOCS}/users/{uid}?updateMask.fieldPaths=license.days", headers=bearer(token),
                    json={"fields": {"license": fs_value({"days": 3650})}})
    assert r.status_code == 403


def test_expired_license_blocks_analysis(admin):
    admin_uid, admin_token = admin
    code, _ = admin_create_license(admin_uid, admin_token, days=30)
    uid, token, email = sign_up()
    create_profile(uid, token, email)
    assert activate(uid, token, email, code, days=30).status_code == 200
    past = datetime.now(timezone.utc) - timedelta(days=40)   # simula que se activó hace 40 días
    httpx.patch(f"{DOCS}/users/{uid}?updateMask.fieldPaths=license", headers=OWNER,
                json={"fields": {"license": fs_value({"code": code, "days": 30, "activatedAt": past})}}).raise_for_status()
    r = analyze(token)
    assert r.status_code == 403 and "caducado" in r.json()["detail"]
