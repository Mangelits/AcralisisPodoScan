# Protocolo de validación externa · Acralis AI

> Fijado **antes** de ejecutar la evaluación (16-12-2026). El modelo, la calibración y los umbrales
> están **congelados** (`models/model_card.json`, versión `4.0.0+202612152337`). Nada se ajusta
> después de ver estos resultados.

## Objetivo

Medir el rendimiento del modelo final en imágenes acrales **de otros centros y países**, que no
pertenecen a DERM12345 (Turquía). Es la limitación principal del proyecto: la validez externa.

## Datos

- **Fuente:** ISIC Archive, API pública (`api.isic-archive.com/api/v2`).
- **Inclusión:**
  - `image_type = dermoscopic`
  - `anatom_site_special` ∈ {`acral palms or soles`, `acral NOS`}
  - `melanocytic = true` y `diagnosis_1` ∈ {`Malignant` → clase sospechoso, `Benign` → clase benigno}
- **Exclusión:** todas las imágenes de DERM12345 (12.345 `isic_id` de `derm12345.csv`), para que
  ninguna imagen vista en el entrenamiento o la validación entre en la evaluación.
- Se guardan colección/atribución, licencia, diagnóstico detallado, `patient_id` y `lesion_id`
  cuando existen.

Script: `scripts/validation/external_isic.py` (descarga reanudable + evaluación).

## Evaluación

- Preprocesado idéntico al del servicio (`prepare_input`) y el ONNX de producción (ensemble de 5 + TTA).
- Probabilidad calibrada con el Platt de la *model card*; umbrales de la *model card*
  (derivación y riesgo alto), **sin recalibrar**.
- **Métricas:** AUC, sensibilidad, especificidad, VPP y VPN al umbral de derivación; Brier;
  distribución de niveles de riesgo por clase.
- **IC95** por *bootstrap* agrupando por paciente (o por lesión, o por imagen si no hay ninguno).
- **Desgloses:** localización (palmas/plantas vs acral NOS), fuente, diagnóstico detallado.
- **Explicabilidad:** con el CAM se mide si el máximo del mapa cae dentro de la caja de la lesión
  detectada (*pointing game*) y qué fracción de la evidencia hacia melanoma queda dentro de ella.

## Interpretación prevista

Se espera **una caída respecto a la CV interna**, por cambio de dominio (otras cámaras,
dermatoscopios y poblaciones). Se informa tal cual. Una caída moderada con sensibilidad aún útil
apoya la generalización; una caída grande indica que hace falta entrenar con más centros.
