"""Orquestador / API Gateway · Acralis AI.

Único punto de entrada del frontend. Coordina el flujo de un análisis:

    MS1 /ingest  →  MS2 /preprocess  →  MS4 /predict  →  (si hay derivación) MS1 /markers

Seguridad: /api/analyze exige un token de Firebase de un colegiado con **licencia vigente**
(app/auth.py). El historial se guarda en Firestore desde el navegador, bajo users/{uid}/analyses,
protegido por las reglas de seguridad: el orquestador no guarda datos de pacientes.

Endpoints (prefijo /api):
  - GET  /api/health             estado agregado de todos los servicios (público)
  - GET  /api/model              resumen de la model card (público)
  - GET  /api/me                 usuario de la sesión y estado de su licencia (token)
  - POST /api/analyze            sube una imagen y devuelve el informe de triaje (token + licencia)
"""
import os
import time
import uuid
from datetime import datetime, timezone

import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .auth import AUTH_EMULATOR, PROJECT_ID, User, load_user, require_licensed_user

MS1_URL = os.getenv("MS1_URL", "http://ms1-ingesta:8001")
MS2_URL = os.getenv("MS2_URL", "http://ms2-procesamiento:8002")
MS4_URL = os.getenv("MS4_URL", "http://ms4-modelo:8004")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:8080").split(",")]
TIMEOUT = httpx.Timeout(float(os.getenv("DOWNSTREAM_TIMEOUT_S", "60")), connect=5.0)
SERVICES = {"ms1-ingesta": MS1_URL, "ms2-procesamiento": MS2_URL, "ms4-modelo": MS4_URL}
DISCLAIMER = ("Herramienta de apoyo al triaje. NO es un diagnóstico: la decisión clínica y, en su caso, "
              "la biopsia corresponden al profesional sanitario.")
RISK_TEXT = {
    "low": "Seguimiento habitual; reevaluar si la lesión cambia de tamaño, forma o color.",
    "medium": "Se recomienda derivación a dermatología para valoración.",
    "high": "Se recomienda derivación preferente a dermatología/oncología.",
}

app = FastAPI(
    title="Acralis AI · Orquestador",
    description="API Gateway: coordina ingesta, preprocesado, modelo y persistencia.",
    version="1.0.0",
)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])


async def call(client: httpx.AsyncClient, service: str, method: str, path: str, **kw) -> dict:
    """Llama a un microservicio y traduce sus errores a respuestas claras."""
    try:
        r = await client.request(method, SERVICES[service] + path, **kw)
    except httpx.HTTPError as e:
        raise HTTPException(503, f"{service} no disponible ({type(e).__name__}).") from None
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail", r.text)
        except ValueError:
            detail = r.text
        # Los errores de validación de la imagen se devuelven tal cual al usuario.
        raise HTTPException(r.status_code if r.status_code < 500 else 502, f"{service}: {detail}")
    return r.json()


@app.get("/api/health")
async def health() -> dict:
    out = {}
    async with httpx.AsyncClient(timeout=httpx.Timeout(3.0)) as client:
        for name, url in SERVICES.items():
            try:
                out[name] = (await client.get(url + "/health")).json()
            except (httpx.HTTPError, ValueError) as e:
                out[name] = {"status": "down", "error": type(e).__name__}
    out["auth"] = {"status": "ok", "project": PROJECT_ID, "mode": "emulador" if AUTH_EMULATOR else "firebase"}
    ok = all(v.get("status") == "ok" for v in out.values())
    return {"status": "ok" if ok else "degraded", "services": out}


@app.get("/api/models")
async def models() -> dict:
    """Modelos disponibles para analizar (el principal y los opcionales)."""
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        return await call(client, "ms4-modelo", "GET", "/models")


@app.get("/api/model")
async def model(name: str | None = None) -> dict:
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        params = {"model": name} if name else None
        card = await call(client, "ms4-modelo", "GET", "/model-card", params=params)
    return {k: card.get(k) for k in ("name", "version", "candidate", "task", "intended_use",
                                     "thresholds", "risk_levels", "metrics", "data", "limitations")}


@app.get("/api/me")
async def me(authorization: str = Header(default="")) -> dict:
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Inicia sesión.")
    u = await load_user(authorization.split(" ", 1)[1].strip())
    return {"uid": u.uid, "email": u.email, "license_ok": u.license_ok, "reason": u.reason,
            "license_code": u.license_code,
            "license_expires": u.license_expires.isoformat() if u.license_expires else None}


@app.post("/api/analyze")
async def analyze(image: UploadFile = File(...),
                  user: User = Depends(require_licensed_user),
                  patient_code: str = Form("", max_length=40, pattern=r"^[A-Za-z0-9_\-]*$"),
                  site: str = Form("planta", pattern=r"^(planta|palma|uña|otro)$"),
                  model: str = Form("v4", pattern=r"^[a-z0-9]{1,12}$")) -> dict:
    t0, timings = time.perf_counter(), {}
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        # El preprocesado lo dicta la model card del modelo elegido (no del principal).
        card = await call(client, "ms4-modelo", "GET", "/model-card", params={"model": model})
        inp = card["input"]

        t = time.perf_counter()
        files = {"image": (image.filename or "lesion", await image.read(), image.content_type or "application/octet-stream")}
        ingest = await call(client, "ms1-ingesta", "POST", "/ingest", files=files)
        timings["ingesta_ms"] = round((time.perf_counter() - t) * 1000)

        t = time.perf_counter()
        pre = await call(client, "ms2-procesamiento", "POST", "/preprocess", json={
            "image_id": ingest["image_id"], "img_size": inp["img_size"],
            "cache_size": inp["cache_size"], "crop_margin": inp["crop_margin"]})
        timings["preprocesado_ms"] = round((time.perf_counter() - t) * 1000)

        t = time.perf_counter()
        pred = await call(client, "ms4-modelo", "POST", "/predict", json={"tensor": pre["tensor"], "model": model})
        timings["modelo_ms"] = round((time.perf_counter() - t) * 1000)

        referral = None
        if pred["refer"]:
            markers = await call(client, "ms1-ingesta", "GET", "/markers")
            referral = {"recommended": True, "priority": "preferente" if pred["risk"] == "high" else "ordinaria",
                        "genomic_markers": markers}

    timings["total_ms"] = round((time.perf_counter() - t0) * 1000)
    analysis = {
        "id": uuid.uuid4().hex,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "patient_code": patient_code or None,
        "site": site,
        "image_id": ingest["image_id"],
        "quality": ingest["quality"],
        "crop": pre["crop"],
        "crop_preview_png_b64": pre["crop_preview_png_b64"],
        "result": {
            "probability": pred["probability"],
            "risk": pred["risk"],
            "refer": pred["refer"],
            "message": RISK_TEXT[pred["risk"]],
            "thresholds": pred["thresholds"],
        },
        "explanation": pred.get("cam"),   # mapa de calor (CAM) sobre la región analizada
        "referral": referral,
        "model": pred["model"],
        "model_version": pred["model_version"],
        "timings": timings,
        "disclaimer": DISCLAIMER,
    }
    return analysis
