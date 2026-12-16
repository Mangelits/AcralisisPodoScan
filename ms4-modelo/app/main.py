"""MS4 · Modelo propio (inferencia).

Sirve el modelo entrenado en Kaggle (notebooks/04_final_model.ipynb): un ensemble de 5
EfficientNet con TTA exportado a ONNX. Todo lo que define el comportamiento clínico
(preprocesado, calibración y umbrales de riesgo) se lee de `model_card.json`, nunca se
codifica aquí: cambiar de modelo = cambiar la carpeta MODEL_DIR.

Endpoints:
  - GET  /health       estado y versión del modelo cargado
  - GET  /model-card   model card completa (métricas, límites, umbrales)
  - POST /predict      tensor preprocesado (MS2) → logit, probabilidad calibrada, nivel de riesgo
                       y mapa de calor (CAM exacto, ver cam.py)
"""
import base64
import json
import math
import os
import time
from pathlib import Path

import numpy as np
import onnx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .cam import add_cam_outputs, compute_cam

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
        onnx_path = model_dir / "acralis_model.onnx"
        # Mapa de calor (CAM): el mismo grafo con los mapas de características finales como salidas
        # extra. Si el grafo no tiene la estructura esperada, se sirve sin mapa de calor.
        self.taps, self.cam_error = [], None
        try:
            graph, self.taps = add_cam_outputs(onnx.load(str(onnx_path)))
            source = graph.SerializeToString()
        except Exception as e:
            self.cam_error, source = f"{type(e).__name__}: {e}", str(onnx_path)
        self.session = ort.InferenceSession(source, opts, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        self.output_name = self.session.get_outputs()[0].name
        self.img_size = int(self.card["input"]["img_size"])
        self.a = float(self.card["calibration"]["a"])
        self.b = float(self.card["calibration"]["b"])
        self.t_referral = float(self.card["thresholds"]["referral"])
        self.t_high = float(self.card["thresholds"]["high"])

    def predict(self, x: np.ndarray, explain: bool = True) -> dict:
        names = [self.output_name] + ([t.feature for t in self.taps] if explain and self.taps else [])
        out = self.session.run(names, {self.input_name: x[None]})
        logit = float(out[0].reshape(-1)[0])
        p = 1.0 / (1.0 + math.exp(-(self.a * logit + self.b)))
        risk = "high" if p >= self.t_high else "medium" if p >= self.t_referral else "low"
        result = {"logit": logit, "probability": p, "risk": risk, "refer": p >= self.t_referral, "cam": None}
        if len(names) > 1:
            cam, _ = compute_cam(dict(zip(names[1:], out[1:])), self.taps)
            result["cam"] = describe_cam(cam)
        return result


ZONES = [["superior izquierda", "superior", "superior derecha"],
         ["izquierda", "central", "derecha"],
         ["inferior izquierda", "inferior", "inferior derecha"]]


def describe_cam(cam: np.ndarray) -> dict:
    """Mapa (contribución de cada región al logit) + resumen textual de dónde está la evidencia."""
    pos = np.clip(cam, 0, None)
    total = float(pos.sum())
    rows = np.array_split(np.arange(cam.shape[0]), 3)
    cols = np.array_split(np.arange(cam.shape[1]), 3)
    mass = np.array([[pos[np.ix_(r, c)].sum() for c in cols] for r in rows])
    if total > 1e-6:
        i, j = np.unravel_index(mass.argmax(), mass.shape)
        top_zone, central = ZONES[i][j], float(mass[1, 1] / total)
        top_share = float(mass[i, j] / total)
    else:
        top_zone, central, top_share = None, 0.0, 0.0
    return {
        "grid": np.round(cam, 3).reshape(-1).tolist(),   # fila a fila (Firestore no admite listas anidadas)
        "shape": list(cam.shape),
        "positive_max": float(pos.max()),
        "negative_min": float(cam.min()),
        "top_zone": top_zone,
        "top_zone_share": round(top_share, 3),
        "central_share": round(central, 3),
        "method": "CAM exacto del ensemble (5 modelos × 4 volteos); suma = logit",
    }


# Modelos disponibles. El principal (v4) va en MODEL_DIR; los opcionales en subcarpetas
# (MODEL_DIR/v5, …). Todos comparten el preprocesado; cada uno aporta su propia model card.
DEFAULT_MODEL = "v4"
MODELS: dict[str, Model] = {}
LOAD_ERRORS: dict[str, str] = {}


def _discover() -> dict[str, Path]:
    found = {DEFAULT_MODEL: MODEL_DIR}
    if MODEL_DIR.exists():
        for sub in sorted(MODEL_DIR.iterdir()):
            if sub.is_dir() and (sub / "acralis_model.onnx").exists() and (sub / "model_card.json").exists():
                found[sub.name] = sub
    return found


@app.on_event("startup")
def load_models() -> None:
    for name, path in _discover().items():
        try:
            MODELS[name] = Model(path)
        except Exception as e:  # un modelo roto no tumba los demás; se informa en /health
            LOAD_ERRORS[name] = f"{type(e).__name__}: {e}"


def require_model(name: str | None = None) -> Model:
    name = name or DEFAULT_MODEL
    if name not in MODELS:
        if name in LOAD_ERRORS:
            raise HTTPException(503, f"El modelo «{name}» no se ha podido cargar: {LOAD_ERRORS[name]}")
        raise HTTPException(404, f"Modelo desconocido: «{name}». Disponibles: {', '.join(MODELS)}.")
    return MODELS[name]


@app.get("/health")
def health() -> dict:
    default = MODELS.get(DEFAULT_MODEL)
    if default is None:
        return {"status": "degraded", "service": "ms4-modelo", "model_loaded": False,
                "error": LOAD_ERRORS.get(DEFAULT_MODEL)}
    return {"status": "ok", "service": "ms4-modelo", "model_loaded": True,
            "model_version": default.card["version"], "candidate": default.card.get("candidate"),
            "heatmap": bool(default.taps), "heatmap_error": default.cam_error,
            "models": {n: m.card["version"] for n, m in MODELS.items()},
            "load_errors": LOAD_ERRORS}


@app.get("/models")
def models() -> dict:
    return {"default": DEFAULT_MODEL,
            "available": [{"name": n, "version": m.card["version"], "candidate": m.card.get("candidate")}
                          for n, m in MODELS.items()],
            "failed": LOAD_ERRORS}


@app.get("/model-card")
def model_card(model: str | None = None) -> dict:
    return require_model(model).card


class Tensor(BaseModel):
    dtype: str
    shape: list[int]
    data_b64: str


class PredictRequest(BaseModel):
    tensor: Tensor
    explain: bool = True   # devolver el mapa de calor (CAM)
    model: str | None = None   # nombre del modelo (por defecto, el principal)


@app.post("/predict")
def predict(req: PredictRequest) -> dict:
    model = require_model(req.model)
    name = req.model or DEFAULT_MODEL
    t = req.tensor
    expected = [3, model.img_size, model.img_size]
    if t.dtype != "float32" or t.shape != expected:
        raise HTTPException(422, f"Se esperaba float32 {expected}; llegó {t.dtype} {t.shape}.")
    try:
        x = np.frombuffer(base64.b64decode(t.data_b64), dtype="<f4").reshape(expected)
    except ValueError:
        raise HTTPException(422, "Los datos del tensor no coinciden con su forma.") from None
    t0 = time.perf_counter()
    out = model.predict(x, explain=req.explain)
    card = model.card
    return {
        **out,
        "model": name,
        "thresholds": {"referral": model.t_referral, "high": model.t_high},
        "model_version": card["version"],
        "inference_ms": round((time.perf_counter() - t0) * 1000, 1),
    }
