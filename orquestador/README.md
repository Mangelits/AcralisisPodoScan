# Orquestador · API Gateway

Único punto de entrada del frontend. Coordina cada análisis:

```
POST /api/analyze ─► MS1 /ingest ─► MS2 /preprocess ─► MS4 /predict ─► (si deriva) MS1 /markers
                                                                     └► Firestore (colección analyses)
```

- Lee de la model card de MS4 los parámetros de preprocesado: MS2 siempre prepara la imagen
  como espera el modelo cargado.
- Traduce los errores de los servicios a mensajes claros (415 formato, 422 resolución, 503 caído).
- Persiste en **Firestore** (emulador en local). Si Firestore no está disponible, guarda en
  memoria y lo indica en `/api/health`, sin perder el resultado.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado agregado de todos los servicios y del almacenamiento |
| GET | `/api/model` | Versión, métricas, umbrales y limitaciones del modelo |
| POST | `/api/analyze` | `multipart`: `image`, `patient_code` (seudónimo, opcional), `site` (`planta`/`palma`/`uña`/`otro`) |
| GET | `/api/analyses?patient_code=` | Historial de análisis |
| GET | `/api/analyses/{id}` | Un análisis |

Documentación interactiva: http://localhost:8000/docs
