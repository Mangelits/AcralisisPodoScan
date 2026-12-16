# Acralis AI

**Triaje con visión artificial del melanoma acral lentiginoso** a partir de imágenes dermatoscópicas
de la planta del pie, la palma o el lecho ungueal.

> ⚠️ Software de **apoyo a la decisión clínica**. **No diagnostica**: estima el riesgo para agilizar
> la derivación a dermatología/oncología. La decisión clínica y la biopsia corresponden al profesional.

El podólogo sube una foto de la lesión y en menos de un segundo recibe un **nivel de riesgo**
(bajo / intermedio / alto), la **probabilidad calibrada** de melanoma y, si procede, un **paquete de
derivación** con los marcadores genómicos que la literatura asocia al melanoma acral (*KIT*,
*NRAS*, *BRAF*, *NF1*, *CCND1*). Cada análisis queda en un historial por paciente para seguir la
evolución de la lesión.

Cada profesional tiene **su cuenta** (Firebase Authentication) y **su historial privado**. El acceso
al análisis se controla con **licencias por tiempo** que emite un administrador desde la propia
aplicación y que el colegiado activa en su cuenta. Todo con el plan gratuito de Firebase:
[`docs/firebase.md`](docs/firebase.md).

## Arquitectura

Cinco microservicios en contenedores Docker, más Firebase (Auth + Firestore):

```
Navegador ─► MS3 Frontend (nginx) ─► Orquestador ─┬─► MS1 Ingesta ──(volumen)──► MS2 Preprocesado
    │                                   (token +    └─► MS4 Modelo propio (ONNX)
    │                                    licencia)
    └─► Firebase Auth (cuentas) · Firestore (perfiles, licencias, historial; reglas de seguridad)
```

| Servicio | Responsabilidad | Tecnología | Puerto |
|---|---|---|---|
| **MS1 · Ingesta** | Recibe la imagen; valida formato real y resolución, mide la calidad (exposición, enfoque), elimina el EXIF; marcadores genómicos | FastAPI · OpenCV | 8001 |
| **MS2 · Preprocesado** | Recorte centrado en la lesión y normalización **idénticos al entrenamiento** | FastAPI · OpenCV · Pillow | 8002 |
| **MS4 · Modelo propio** | Ensemble de 5 EfficientNet-B0 + TTA en **ONNX**; calibración y umbrales desde la *model card*; mapa de calor (CAM) | FastAPI · ONNX Runtime | 8004 |
| **Orquestador** | API Gateway: verifica el token de Firebase y la licencia; encadena 1 → 2 → 4; paquete de derivación | FastAPI · httpx · google-auth | 8000 |
| **MS3 · Frontend** | Acceso, panel, análisis, historial, cuenta/licencia y administración; WCAG 2.2 AA, tema claro/oscuro | Vite · JS · Firebase SDK · nginx | 5173 |
| **Firebase** | Authentication (correo y contraseña) + Firestore (Madrid) con reglas de seguridad; plan Spark gratuito | Firebase | — |

Detalle: [`docs/architecture.md`](docs/architecture.md) · Docker explicado: [`docs/docker.md`](docs/docker.md).

## Puesta en marcha

Requisitos: **Docker Desktop**, el modelo entrenado en `models/` (ver [`models/README.md`](models/README.md)) y
`.env` con la configuración web pública de Firebase (copia `.env.example` y rellena `VITE_FIREBASE_API_KEY`).

```powershell
docker compose up -d --build
```

| Qué | URL |
|---|---|
| Aplicación | http://localhost:5173 |
| API + documentación interactiva | http://localhost:8000/docs |
| Estado del sistema | http://localhost:8000/api/health |

Primer administrador: crea tu cuenta en la aplicación y después el documento `admins/{tu UID}` en la
consola de Firebase (pasos en [`docs/firebase.md`](docs/firebase.md)).

Desarrollo sin tocar el Firebase real (emuladores locales con las mismas reglas):
`docker compose -f docker-compose.yml -f docker-compose.emulators.yml up -d --build` y, para el
frontend con recarga automática, `cd ms3-frontend; npm install; npm run dev` → http://localhost:5174.

## Modelo

Entrenado en Kaggle (GPU T4) con [`notebooks/04_final_model.ipynb`](notebooks/04_final_model.ipynb),
siguiendo un **protocolo de evaluación fijado antes de entrenar**: [`docs/evaluation.md`](docs/evaluation.md).

- **Datos:** subconjunto acral de **DERM12345** — 896 imágenes, 351 pacientes, 136 melanomas de **24 pacientes**.
- **Selección (F1):** 3 candidatos (B0-224, B0-224 regularizado, B2-288) con validación cruzada 5×3
  **agrupada por paciente**; regla de una desviación típica → gana **EfficientNet-B0 a 224 px**, el más simple.
- **Calibración:** escalado de Platt con predicciones *out-of-fold*. Umbrales: derivación (sensibilidad ≥ 0,95)
  y riesgo alto (especificidad ≥ 0,95).
- **Explicabilidad:** mapa de calor **CAM exacto** del ensemble, calculado en MS4 a partir del propio ONNX
  (sin reentrenar): cada región de la lesión muestra cuánto empuja hacia melanoma, y la suma de todas da la
  puntuación del modelo. Se superpone en el informe con resumen textual y reparto por zonas.
- **Producción:** ensemble de los 5 modelos de la CV + TTA de 4 volteos, exportado a ONNX. Latencia ~0,2 s de modelo y ~0,3 s por análisis completo en CPU.

### Resultados

| Evaluación | AUC | Sensibilidad | Especificidad | Pacientes con melanoma detectados |
|---|---|---|---|---|
| **Hold-out** (test del paper, 181 img, 8 pacientes con melanoma; evaluado una sola vez) | 0,915 (IC95 0,72–1,00) | 0,821 (0,53–1,00) | 0,967 (0,92–1,00) | 6 / 8 |
| **CV 5×3 por paciente** (896 img, 24 pacientes con melanoma) — cifra principal | **0,984 ± 0,004** (0,96–1,00) | **0,926 ± 0,019** (0,82–0,98) | **0,950 ± 0,008** (0,92–0,96) | **23 / 24** |
| ↳ solo imágenes de cámara estándar (uso clínico realista) | 0,973 | 0,889 | 0,953 | — |

IC95 por *bootstrap* de pacientes. Calibración: Brier 0,031. Las imágenes **recortadas a mano** son más
fáciles (AUC 0,994) que las de **cámara estándar** (0,973): la cifra realista para uso clínico es la del subgrupo estándar
(ver [`docs/defensa/04_evaluacion_resultados.md`](docs/defensa/04_evaluacion_resultados.md)).

## Tests

Con el sistema levantado en modo emuladores:

```powershell
docker compose -f docker-compose.yml -f docker-compose.emulators.yml up -d --build
pip install -r tests/requirements.txt
pytest tests -v
```

24 tests: **seguridad** (sesión, perfiles privados, licencias no falsificables ni reutilizables,
revocación, caducidad), **paridad numérica con el notebook** (la API da la misma probabilidad que el
entrenamiento para las mismas imágenes), informe completo y rechazo de entradas no válidas.

## Estructura

```
ms1-ingesta/  ms2-procesamiento/  ms4-modelo/  orquestador/  ms3-frontend/   microservicios
infra/firebase/        emuladores y reglas de seguridad
models/                modelo de producción (no versionado; sale de Kaggle)
notebooks/             01 baseline · 02 sin atajo de recorte · 03 CV repetida · 04 modelo final
scripts/datasets/      descarga del subconjunto acral de DERM12345
tests/                 tests de punta a punta
docs/                  arquitectura, datasets, evaluación, Docker, ADR y material de la defensa
```

## Limitaciones

- Solo **24 pacientes con melanoma**, de un único país: cifras con mucha incertidumbre y validez externa no demostrada.
- Entrenado con imágenes **dermatoscópicas**; fotos de móvil sin dermatoscopio quedan fuera de distribución.
- No cubre hematoma/traumatismo ni lesiones subungueales (no hay datos etiquetados).
- Los marcadores genómicos son datos curados de la literatura, no una consulta en vivo a TCGA/Scopus.

## Datos y licencia

DERM12345 — CC BY 4.0 · Yilmaz, A. et al. *DERM12345: A Large, Multisource Dermatoscopic Skin Lesion
Dataset with 40 Subclasses.* **Scientific Data** 11, 1302 (2024). Código del proyecto: ver [`LICENSE`](LICENSE).
