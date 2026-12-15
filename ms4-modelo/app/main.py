"""MS4 · Modelo propio (inferencia).

Sirve el modelo entrenado en Kaggle (notebooks/04_final_model.ipynb): un ensemble de 5
EfficientNet con TTA exportado a ONNX. Todo lo que define el comportamiento clínico
(preprocesado, calibración y umbrales de riesgo) se lee de `model_card.json`, nunca se
codifica aquí: cambiar de modelo = cambiar la carpeta MODEL_DIR.

Endpoints:
  - GET  /health       estado y versión del modelo cargado
  - GET  /model-card   model card completa (métricas, límites, umbrales)
  - POST /predict      tensor preprocesado (MS2) → logit, probabilidad calibrada y nivel de riesgo
"""
import base64
import json
import math
import os
import time
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

MODEL_DIR = Path(os.getenv("MODEL_DIR", "/models"))

app = FastAPI(
    title="Acralis AI · MS4 Modelo",
    description="Inferencia ONNX del modelo propio de triaje del melanoma acral.",
    version="1.0.0",
)


class Model:
    """Sesión ONNX + model card. Se carga una vez al arrancar."""

    def __init__(self, model_dir: Path):
        import onnxruntime as ort

        self.card = json.loads((model_dir / "model_card.json").read_text(encoding="utf-8"))
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = int(os.getenv("ORT_THREADS", "0"))  # 0 = todos los núcleos
        self.session = ort.InferenceSession(str(model_dir / "acralis_model.onnx"), opts,
                                            providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        self.img_size = int(self.card["input"]["img_size"])
        self.a = float(self.card["calibration"]["a"])
        self.b = float(self.card["calibration"]["b"])
        self.t_referral = float(self.card["thresholds"]["referral"])
        self.t_high = float(self.card["thresholds"]["high"])

    def predict(self, x: np.ndarray) -> dict:
        logit = float(self.session.run(None, {self.input_name: x[None]})[0].reshape(-1)[0])
        p = 1.0 / (1.0 + math.exp(-(self.a * logit + self.b)))
        risk = "high" if p >= self.t_high else "medium" if p >= self.t_referral else "low"
        return {"logit": logit, "probability": p, "risk": risk, "refer": p >= self.t_referral}


MODEL: Model | None = None
LOAD_ERROR: str | None = None


@app.on_event("startup")
def load_model() -> None:
    global MODEL, LOAD_ERROR
    try:
        MODEL = Model(MODEL_DIR)
    except Exception as e:  # el servicio arranca igualmente e informa en /health
        LOAD_ERROR = f"{type(e).__name__}: {e}"


def require_model() -> Model:
    if MODEL is None:
        raise HTTPException(503, f"Modelo no cargado desde {MODEL_DIR}: {LOAD_ERROR}")
    return MODEL


@app.get("/health")
def health() -> dict:
    if MODEL is None:
        return {"status": "degraded", "service": "ms4-modelo", "model_loaded": False, "error": LOAD_ERROR}
    return {"status": "ok", "service": "ms4-modelo", "model_loaded": True,
            "model_version": MODEL.card["version"], "candidate": MODEL.card.get("candidate")}


@app.get("/model-card")
def model_card() -> dict:
    return require_model().card


class Tensor(BaseModel):
    dtype: str
    shape: list[int]
    data_b64: str


class PredictRequest(BaseModel):
    tensor: Tensor


@app.post("/predict")
def predict(req: PredictRequest) -> dict:
    model = require_model()
    t = req.tensor
    expected = [3, model.img_size, model.img_size]
    if t.dtype != "float32" or t.shape != expected:
        raise HTTPException(422, f"Se esperaba float32 {expected}; llegó {t.dtype} {t.shape}.")
    try:
        x = np.frombuffer(base64.b64decode(t.data_b64), dtype="<f4").reshape(expected)
    except ValueError:
        raise HTTPException(422, "Los datos del tensor no coinciden con su forma.") from None
    t0 = time.perf_counter()
    out = model.predict(x)
    card = model.card
    return {
        **out,
        "thresholds": {"referral": model.t_referral, "high": model.t_high},
        "model_version": card["version"],
        "inference_ms": round((time.perf_counter() - t0) * 1000, 1),
    }
