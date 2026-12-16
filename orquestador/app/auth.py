"""Autenticación con Firebase y comprobación de licencia en el orquestador.

- El frontend envía `Authorization: Bearer <ID token de Firebase>`.
- El token se verifica con las claves públicas de Google (firma, emisor, audiencia = proyecto,
  caducidad). No hace falta ninguna cuenta de servicio ni clave secreta en el servidor.
- La licencia se comprueba leyendo Firestore **con el token del propio usuario** (API REST): se
  aplican las mismas reglas de seguridad que en el navegador (`infra/firebase/firestore.rules`).
- Con los emuladores de Firebase (FIREBASE_AUTH_EMULATOR_HOST / FIRESTORE_EMULATOR_HOST) los
  tokens no van firmados; solo se aceptan en ese modo, que es el de desarrollo y tests.
"""
import base64
import json
import os
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import Header, HTTPException

PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "acralisispodoscan")
AUTH_EMULATOR = os.getenv("FIREBASE_AUTH_EMULATOR_HOST")
FIRESTORE_EMULATOR = os.getenv("FIRESTORE_EMULATOR_HOST")
FIRESTORE_BASE = (f"http://{FIRESTORE_EMULATOR}/v1" if FIRESTORE_EMULATOR
                  else "https://firestore.googleapis.com/v1")
DOCS = f"{FIRESTORE_BASE}/projects/{PROJECT_ID}/databases/(default)/documents"
CACHE_S = int(os.getenv("AUTH_CACHE_S", "60"))   # segundos que se reutiliza la comprobación de licencia
_cache: dict[str, tuple[float, "User"]] = {}


@dataclass
class User:
    uid: str
    email: str | None
    license_code: str | None
    license_expires: datetime | None
    license_ok: bool
    reason: str | None = None


def _decode_unverified(token: str) -> dict:
    try:
        payload = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except Exception:
        raise HTTPException(401, "Token de sesión no válido.") from None


def verify_token(token: str) -> dict:
    if AUTH_EMULATOR:  # desarrollo/tests: el emulador emite tokens sin firmar
        claims = _decode_unverified(token)
        if claims.get("aud") != PROJECT_ID:
            raise HTTPException(401, "Token de otro proyecto.")
        return claims
    from google.auth.transport import requests as g_requests
    from google.oauth2 import id_token
    try:
        return id_token.verify_firebase_token(token, g_requests.Request(), audience=PROJECT_ID)
    except Exception:
        raise HTTPException(401, "Sesión caducada o no válida. Vuelve a iniciar sesión.") from None


def _value(field: dict):
    """Valor de un campo de la API REST de Firestore."""
    if not field:
        return None
    (kind, v), = field.items()
    if kind == "mapValue":
        return {k: _value(x) for k, x in v.get("fields", {}).items()}
    if kind == "integerValue":
        return int(v)
    if kind == "nullValue":
        return None
    return v


async def _get_doc(client: httpx.AsyncClient, path: str, token: str) -> dict | None:
    r = await client.get(f"{DOCS}/{path}", headers={"Authorization": f"Bearer {token}"})
    if r.status_code == 404:
        return None
    if r.status_code == 403:
        raise HTTPException(403, "Sin permiso para leer tu perfil.")
    if r.status_code >= 400:
        raise HTTPException(503, "No se pudo comprobar la licencia (Firestore no disponible).")
    return {k: _value(v) for k, v in r.json().get("fields", {}).items()}


async def load_user(token: str) -> User:
    claims = verify_token(token)
    uid = claims.get("user_id") or claims.get("sub")
    cached = _cache.get(uid)
    if cached and time.time() - cached[0] < CACHE_S:
        return cached[1]
    async with httpx.AsyncClient(timeout=10) as client:
        profile = await _get_doc(client, f"users/{uid}", token)
        lic = (profile or {}).get("license")
        user = User(uid=uid, email=claims.get("email"), license_code=None, license_expires=None, license_ok=False)
        if not profile:
            user.reason = "Completa tu perfil profesional antes de analizar."
        elif not lic:
            user.reason = "No tienes una licencia activa. Actívala en «Mi cuenta → Licencia»."
        else:
            doc = await _get_doc(client, f"licenses/{lic['code']}", token)
            activated = datetime.fromisoformat(lic["activatedAt"].replace("Z", "+00:00"))
            user.license_code = lic["code"]
            user.license_expires = activated + timedelta(days=int(lic["days"]))
            if not doc or doc.get("status") != "active" or doc.get("usedBy") != uid:
                user.reason = "Tu licencia ha sido revocada. Contacta con el administrador."
            elif datetime.now(timezone.utc) >= user.license_expires:
                user.reason = "Tu licencia ha caducado. Activa una nueva en «Mi cuenta → Licencia»."
            else:
                user.license_ok = True
    _cache[uid] = (time.time(), user)
    return user


async def require_licensed_user(authorization: str = Header(default="")) -> User:
    """Dependencia de FastAPI: usuario autenticado y con licencia vigente."""
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Inicia sesión para analizar imágenes.")
    user = await load_user(authorization.split(" ", 1)[1].strip())
    if not user.license_ok:
        raise HTTPException(403, user.reason)
    return user
