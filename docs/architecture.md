# Arquitectura · Acralis AI

## Microservicios

| Servicio | Responsabilidad | Tecnología | Puerto |
|---|---|---|---|
| **MS1 · Ingesta** | Validación, control de calidad y almacenamiento de imágenes; marcadores genómicos | Python · FastAPI · OpenCV | 8001 |
| **MS2 · Preprocesado** | `prepare_input`: recorte centrado en la lesión + normalización (idéntico al entrenamiento) | Python · FastAPI · OpenCV | 8002 |
| **MS4 · Modelo propio** | Inferencia ONNX (ensemble 5 × EfficientNet-B0 + TTA), calibración y umbrales | Python · FastAPI · ONNX Runtime | 8004 |
| **Orquestador** | API Gateway: coordina el flujo y persiste los análisis | Python · FastAPI · httpx | 8000 |
| **MS3 · Frontend** | Interfaz clínica accesible (WCAG 2.2 AA) | Vite · JavaScript · nginx | 5173 |
| **Firebase** | Firestore (historial), emuladores en local | Firebase Emulator Suite | 4000/8080 |

Cada servicio es un contenedor independiente (`Dockerfile` propio, usuario sin privilegios,
*healthcheck*). `docker-compose.yml` los conecta en una red privada y los arranca en orden: el
orquestador espera a que MS1, MS2, MS4 y Firestore estén sanos; el frontend espera al orquestador.

## Flujo de un análisis

```
1. Frontend ── POST /api/analyze (imagen, código de paciente, localización) ──► Orquestador
2. Orquestador ── GET /model-card ──► MS4          (qué tamaño de entrada y recorte espera el modelo)
3. Orquestador ── POST /ingest ──► MS1             valida, mide calidad, quita EXIF, guarda PNG → image_id
4. Orquestador ── POST /preprocess {image_id} ──► MS2   lee del volumen compartido → tensor + vista previa
5. Orquestador ── POST /predict {tensor} ──► MS4   logit → probabilidad calibrada → nivel de riesgo
6. Si riesgo ≥ intermedio: Orquestador ── GET /markers ──► MS1  (paquete de derivación)
7. Orquestador ── guarda el análisis en Firestore (colección `analyses`) ──► respuesta al frontend
```

## Decisiones técnicas

| Decisión | Motivo |
|---|---|
| Preprocesado en **un único módulo** (`ms2-procesamiento/app/preprocessing.py`) usado por el notebook y por MS2 | Evitar el desajuste entrenamiento/producción; el notebook lo verifica con `assert` y los tests de paridad de punta a punta |
| Modelo servido en **ONNX** (no PyTorch) | Imagen de MS4 ligera (sin PyTorch), inferencia rápida en CPU, independiente del framework de entrenamiento |
| Comportamiento clínico en **`model_card.json`** | Cambiar de modelo = cambiar la carpeta `models/`; calibración y umbrales viajan con el modelo |
| **Orquestador** como único punto de entrada | El frontend no conoce la topología interna; los errores se traducen a mensajes claros |
| nginx hace de **proxy de `/api`** | Mismo origen para web y API: sin CORS en producción |
| Persistencia con **respaldo en memoria** | Un fallo de Firestore no pierde el resultado del análisis |
| Imagen guardada en **PNG sin EXIF** | Privacidad (el EXIF puede llevar GPS/fecha/dispositivo) y píxeles exactos para MS2 |
| Servicios internos publicados solo en **127.0.0.1** | Solo la web y la API son accesibles desde fuera |

ADR: [`adr/0001-microservicios-docker-firebase.md`](adr/0001-microservicios-docker-firebase.md).

## Modelo de datos (Firestore · colección `analyses`)

| Campo | Contenido |
|---|---|
| `id`, `created_at` | Identificador y fecha (UTC) |
| `patient_code`, `site` | Seudónimo del paciente y localización |
| `quality` | Brillo, nitidez y avisos de captura |
| `crop`, `crop_preview_png_b64` | Región analizada |
| `result` | `probability`, `risk`, `refer`, `message`, `thresholds` |
| `referral` | Prioridad y marcadores genómicos (si procede) |
| `model_version`, `timings` | Trazabilidad: qué modelo generó el resultado y cuánto tardó |
