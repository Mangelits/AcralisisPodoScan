# 05 · Arquitectura del sistema

Detalle técnico: [`../architecture.md`](../architecture.md) · Docker: [`../docker.md`](../docker.md).

## Microservicios pedidos y cómo se cubren

| Requisito | Servicio | Qué hace |
|---|---|---|
| **Ingesta** | MS1 `ms1-ingesta` | Recibe la imagen, comprueba el formato real (no la extensión), tamaño ≤ 15 MB y resolución ≥ 224 px, mide brillo y nitidez (avisos de captura), elimina EXIF, guarda PNG en el volumen compartido. Sirve los marcadores genómicos del paquete de derivación |
| **Preprocesado** | MS2 `ms2-procesamiento` | `prepare_input`: recorte centrado en la lesión + redimensionado + normalización, **el mismo código** que el entrenamiento. Devuelve el tensor y una vista previa del recorte |
| **Modelo propio** | MS4 `ms4-modelo` | Carga `acralis_model.onnx` + `model_card.json`; devuelve logit, probabilidad calibrada, nivel de riesgo, versión del modelo y **mapa de calor CAM** (`app/cam.py`) |
| **Orquestador** | `orquestador` | Único punto de entrada; encadena MS1 → MS2 → MS4, añade el paquete de derivación, guarda en Firestore y traduce errores |
| Frontend | MS3 `ms3-frontend` | Interfaz clínica; nginx sirve la web y reenvía `/api` al orquestador |
| Datos y cuentas | Firebase (plan Spark gratuito) | **Authentication** (correo y contraseña) y **Firestore** en Madrid: perfiles, licencias e historial privado de cada colegiado, protegidos por reglas de seguridad ([`../firebase.md`](../firebase.md)) |

**Entrenamiento por notebooks en Kaggle** (GPU), fuera de los contenedores: el resultado
(ONNX + model card) se despliega copiándolo a `models/`, montado en MS4 en solo lectura.

## Docker

- Un `Dockerfile` por servicio: `python:3.12-slim`, dependencias fijadas, **usuario sin
  privilegios** (uid 1000), `HEALTHCHECK` sobre `/health`.
- Frontend multi-etapa: Node compila → imagen final nginx sin root (más pequeña y segura).
- `docker-compose.yml`: red privada, volumen `uploads` compartido (MS1 escribe, MS2 solo lee),
  arranque ordenado por `depends_on: condition: service_healthy`, servicios internos solo en
  `127.0.0.1`, reinicio automático.

## Contratos (API)

| Servicio | Endpoint | Entrada → salida |
|---|---|---|
| Orquestador | `POST /api/analyze` | multipart (`image`, `patient_code`, `site`) → informe completo |
| | `GET /api/analyses?patient_code=` · `GET /api/analyses/{id}` | historial |
| | `GET /api/health` · `GET /api/model` | estado agregado · model card resumida |
| MS1 | `POST /ingest` · `GET /images/{id}` · `GET /markers` | imagen → `image_id` + calidad |
| MS2 | `POST /preprocess` | `image_id`, tamaños → tensor base64 + recorte |
| MS4 | `POST /predict` · `GET /model-card` | tensor → logit, probabilidad, riesgo |

Documentación interactiva (OpenAPI/Swagger) generada por FastAPI en `/docs` de cada servicio.

## Seguridad y privacidad

- Código de paciente **seudonimizado** (validado: solo `[A-Za-z0-9_-]`, nunca el nombre).
- **EXIF eliminado** (puede contener GPS, fecha, dispositivo).
- Contenedores sin root; servicios internos no expuestos fuera del equipo.
- Cabeceras de seguridad en nginx (CSP, `X-Frame-Options`, `nosniff`, `no-referrer`).
- Reglas de Firestore/Storage restrictivas por defecto (`infra/firebase/*.rules`).
- Texto del servidor insertado con `textContent` en el frontend (sin inyección de HTML).

## Calidad y pruebas

- 15 tests de punta a punta (`tests/test_e2e.py`): salud, model card, **paridad numérica con el
  notebook en 8 imágenes**, persistencia e historial, formato no válido (415), resolución
  insuficiente (422), imagen oscura (aviso), código de paciente no válido (422).
- Notebook 04 con `assert` de igualdad entrenamiento/inferencia y ONNX/PyTorch.
- Latencia medida: **331 ms** por análisis completo en CPU.

## Cuentas y licencias (Firebase)

- Cada colegiado tiene cuenta propia; su historial (`users/{uid}/analyses`) solo lo ve él.
- Licencias por tiempo emitidas por un administrador (`licenses/{code}`); el colegiado las activa en
  un **lote atómico** validado por las reglas (no se pueden inventar, reutilizar ni alargar).
- El orquestador exige un **token de Firebase** válido y **licencia vigente** para analizar: verifica
  la firma con las claves públicas de Google y lee la licencia con el token del usuario, sin claves
  secretas en el servidor.
- Todo gratuito: sin Cloud Functions ni Cloud Storage (requieren el plan de pago).
- 9 tests de seguridad contra los emuladores de Firebase (`tests/test_auth_licencias.py`).
