# MS4 · Modelo propio

Sirve el modelo de triaje entrenado en Kaggle con `notebooks/04_final_model.ipynb`: un
ensemble de 5 EfficientNet (validación cruzada por paciente) con TTA de 4 volteos, exportado a
**ONNX** e inferido en CPU con ONNX Runtime.

Todo el comportamiento clínico se lee de `models/model_card.json`: tamaño de entrada,
calibración (Platt) y umbrales de riesgo (`referral`, `high`). Para cambiar de modelo basta
con sustituir la carpeta `models/` y reiniciar el servicio (ver `models/README.md`).

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Estado y versión del modelo cargado (`degraded` si no hay modelo) |
| GET | `/model-card` | Model card completa: métricas, umbrales y limitaciones |
| POST | `/predict` | Tensor `float32 (3, S, S)` en base64 (sale de MS2) → logit, probabilidad calibrada y riesgo |

Riesgo: `low` (p < referral) · `medium` (referral ≤ p < high) · `high` (p ≥ high).
`refer = true` desde riesgo medio.
