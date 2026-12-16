# Orquestador · API Gateway

Único punto de entrada del frontend. Coordina cada análisis:

```
POST /api/analyze ─► (token Firebase + licencia) ─► MS1 /ingest ─► MS2 /preprocess ─► MS4 /predict
                                                                     └► (si deriva) MS1 /markers
```

- **Seguridad (`app/auth.py`):** exige `Authorization: Bearer <ID token de Firebase>`. El token se
  verifica con las claves públicas de Google (sin cuentas de servicio ni secretos) y la licencia se
  lee de Firestore **con el token del propio usuario**, así que aplican las mismas reglas de
  seguridad que en el navegador. Sin licencia vigente → 403 con el motivo (sin licencia, caducada,
  revocada). Con los emuladores de Firebase acepta sus tokens sin firmar (solo en ese modo).
- Lee de la model card de MS4 los parámetros de preprocesado: MS2 siempre prepara la imagen
  como espera el modelo cargado.
- Traduce los errores de los servicios a mensajes claros (401 sesión, 403 licencia, 415 formato,
  422 resolución, 503 servicio caído).
- **No guarda datos de pacientes:** el informe se guarda desde el navegador en el historial privado
  del colegiado en Firestore (`users/{uid}/analyses`).

## Endpoints

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/api/health` | público | Estado de los servicios y modo de autenticación (firebase / emulador) |
| GET | `/api/model` | público | Versión, métricas, umbrales y limitaciones del modelo |
| GET | `/api/me` | token | Usuario de la sesión y estado de su licencia |
| POST | `/api/analyze` | token + licencia | `multipart`: `image`, `patient_code` (seudónimo), `site` (`planta`/`palma`/`uña`/`otro`) |

Documentación interactiva: http://localhost:8000/docs
