"""MS1 · Ingesta de imágenes clínicas y datos de apoyo.

Endpoints:
  - POST /ingest              recibe la foto de la lesión, la valida, mide su calidad y la guarda.
  - GET  /images/{image_id}   devuelve la imagen guardada (normalizada: orientación EXIF aplicada).
  - GET  /markers             marcadores genómicos de referencia del melanoma acral (paquete de derivación).

La imagen se guarda en un volumen compartido (UPLOAD_DIR) del que lee MS2. Se re-codifica a
JPEG sin metadatos: el EXIF puede contener datos personales (GPS, fecha, dispositivo).
"""
import io
import os
import uuid
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError

from .markers import MARKERS

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "/data/uploads"))
MAX_BYTES = int(os.getenv("MAX_UPLOAD_MB", "15")) * 1024 * 1024
MIN_SIDE = 224                  # por debajo, el modelo no tiene detalle suficiente
DARK, BRIGHT = 40, 225          # luminancia media fuera de rango → aviso
BLUR_VAR = 15.0                 # varianza del Laplaciano (a 512 px) por debajo → aviso de desenfoque
ALLOWED_FORMATS = {"JPEG", "PNG"}

app = FastAPI(
    title="Acralis AI · MS1 Ingesta",
    description="Ingesta y control de calidad de imágenes; marcadores genómicos de referencia.",
    version="1.0.0",
)


def quality_report(rgb: np.ndarray) -> dict:
    """Métricas simples de calidad de captura y avisos legibles para el clínico."""
    h, w = rgb.shape[:2]
    scale = 512 / max(h, w)
    small = cv2.resize(rgb, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    brightness = float(gray.mean())
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    warnings = []
    if brightness < DARK:
        warnings.append("Imagen muy oscura: repite la captura con más luz.")
    elif brightness > BRIGHT:
        warnings.append("Imagen sobreexpuesta: reduce la luz o evita reflejos.")
    if sharpness < BLUR_VAR:
        warnings.append("Imagen posiblemente desenfocada: mantén el dispositivo estable.")
    return {"brightness": round(brightness, 1), "sharpness": round(sharpness, 1),
            "ok": not warnings, "warnings": warnings}


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "ms1-ingesta", "upload_dir_writable": os.access(UPLOAD_DIR, os.W_OK)}


@app.post("/ingest")
async def ingest(image: UploadFile = File(...)) -> dict:
    data = await image.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, f"La imagen supera {MAX_BYTES // (1024 * 1024)} MB.")
    if not data:
        raise HTTPException(400, "Fichero vacío.")
    try:
        img = Image.open(io.BytesIO(data))
        fmt = img.format
        img.load()
    except (UnidentifiedImageError, OSError):
        raise HTTPException(415, "El fichero no es una imagen válida o está dañado.") from None
    if fmt not in ALLOWED_FORMATS:
        raise HTTPException(415, f"Formato no soportado: {fmt}. Usa JPEG o PNG.")

    img = ImageOps.exif_transpose(img).convert("RGB")
    if min(img.size) < MIN_SIDE:
        raise HTTPException(422, f"Resolución insuficiente ({img.width}×{img.height}); mínimo {MIN_SIDE} px por lado.")

    image_id = uuid.uuid4().hex
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    # PNG sin pérdidas y sin EXIF: MS2 ve exactamente estos píxeles (compresión rápida).
    img.save(UPLOAD_DIR / f"{image_id}.png", compress_level=1)
    return {"image_id": image_id, "width": img.width, "height": img.height,
            "original_format": fmt, "quality": quality_report(np.asarray(img))}


@app.get("/images/{image_id}")
def get_image(image_id: str):
    if not image_id.isalnum():
        raise HTTPException(400, "Identificador no válido.")
    path = UPLOAD_DIR / f"{image_id}.png"
    if not path.exists():
        raise HTTPException(404, "Imagen no encontrada.")
    return FileResponse(path, media_type="image/png")


@app.get("/markers")
def markers() -> dict:
    """Marcadores genómicos que la literatura asocia al melanoma acral (paquete de derivación)."""
    return MARKERS
