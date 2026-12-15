"""MS2 · Preprocesado de imagen.

Endpoint:
  - POST /preprocess  {image_id, img_size, cache_size, crop_margin}
      → tensor float32 (3, S, S) normalizado, listo para el modelo (base64 de los bytes en bruto),
        información del recorte y una vista previa PNG del recorte centrado en la lesión.

Usa `prepare_input`, la MISMA función con la que se verificó el entrenamiento (notebook 04):
lo que ve el modelo en producción es idéntico a lo que vio al entrenar. Los parámetros
(img_size, cache_size, crop_margin) los dicta la model card del modelo cargado en MS4.
"""
import base64
import io
import os
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException
from PIL import Image
from pydantic import BaseModel, Field

from .preprocessing import prepare_input

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "/data/uploads"))

app = FastAPI(
    title="Acralis AI · MS2 Preprocesado",
    description="Recorte centrado en la lesión y normalización idéntica al entrenamiento.",
    version="1.0.0",
)


class PreprocessRequest(BaseModel):
    image_id: str = Field(pattern=r"^[a-zA-Z0-9]+$")
    img_size: int = Field(224, ge=64, le=1024)
    cache_size: int = Field(384, ge=64, le=2048)
    crop_margin: float = Field(1.5, gt=0.5, le=5.0)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "ms2-procesamiento", "upload_dir_readable": os.access(UPLOAD_DIR, os.R_OK)}


@app.post("/preprocess")
def preprocess(req: PreprocessRequest) -> dict:
    path = UPLOAD_DIR / f"{req.image_id}.png"
    if not path.exists():
        raise HTTPException(404, "Imagen no encontrada en el almacenamiento de ingesta.")
    image = Image.open(path)
    x, info = prepare_input(image, req.img_size, req.cache_size, req.crop_margin)

    # Vista previa del recorte para el visor clínico (no se usa para inferir).
    x0, y0, side = info.box
    preview = image.convert("RGB").crop((x0, y0, x0 + side, y0 + side)).resize((256, 256), Image.LANCZOS)
    buf = io.BytesIO()
    preview.save(buf, format="PNG")

    return {
        "image_id": req.image_id,
        "tensor": {"dtype": "float32", "shape": list(x.shape),
                   "data_b64": base64.b64encode(np.ascontiguousarray(x, dtype="<f4").tobytes()).decode()},
        "crop": {"lesion_found": info.found, "bbox": info.bbox, "box": info.box},
        "crop_preview_png_b64": base64.b64encode(buf.getvalue()).decode(),
    }
