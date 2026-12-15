# Docker en Acralis AI · guía para empezar

## 1 · Qué es Docker (en 1 minuto)

- **Imagen:** una "plantilla" de solo lectura con todo lo que necesita un programa para
  funcionar: sistema base (p. ej. Debian mínimo), Python 3.12, las librerías y nuestro código.
  Se construye a partir de un fichero de recetas, el **`Dockerfile`**.
- **Contenedor:** una imagen **en ejecución**. Es como un proceso aislado con su propio sistema de
  ficheros y su propia red. Si lo borras y lo vuelves a crear, arranca exactamente igual.
- **Por qué lo usamos:** cada microservicio lleva *sus* dependencias (OpenCV, ONNX Runtime,
  nginx…) sin pelearse con las de los demás ni con las de tu ordenador. "En mi máquina funciona"
  deja de ser un problema: funciona igual en cualquier PC con Docker.
- **Docker Compose:** describe en **un solo fichero** (`docker-compose.yml`) todos los
  contenedores del sistema, cómo se conectan y en qué orden arrancan. Un comando lo levanta todo.

| Concepto | En este proyecto |
|---|---|
| Imagen | Una por servicio: `acralisispodoscan-ms1-ingesta`, `…-ms4-modelo`, etc. |
| Contenedor | `acralis-ms1`, `acralis-ms2`, `acralis-ms3`, `acralis-ms4`, `acralis-orquestador`, `acralis-firebase` |
| Red | Compose crea una red privada: los servicios se llaman por su nombre (`http://ms4-modelo:8004`) |
| Volumen | `uploads`: carpeta compartida donde MS1 guarda las imágenes y MS2 las lee. `./models` se monta en MS4 (solo lectura) |
| Puerto publicado | Lo que se ve desde tu navegador: `5173` (web), `8000` (API), `4000` (Firebase UI) |
| Healthcheck | Cada contenedor comprueba su `/health`; Compose no arranca el orquestador hasta que los demás están sanos |

## 2 · Cómo está montado aquí

```
                 tu navegador
                      │  http://localhost:5173
              ┌───────▼────────┐
              │ ms3-frontend   │  nginx: sirve la web y reenvía /api/* ↓
              └───────┬────────┘
                      │  http://orquestador:8000   (red interna de Docker)
              ┌───────▼────────┐
              │  orquestador   │───────────────► firebase-emulators (Firestore)
              └─┬─────┬─────┬──┘
                │     │     │
        ┌───────▼┐ ┌──▼─────┐ ┌▼──────────┐
        │  MS1   │ │  MS2   │ │   MS4     │
        │ingesta │ │preproc.│ │  modelo   │◄── ./models (ONNX + model card)
        └───┬────┘ └───▲────┘ └───────────┘
            └─volumen──┘
             "uploads"
```

Cada carpeta `ms*/` y `orquestador/` tiene su `Dockerfile`. Todos siguen el mismo patrón:

```dockerfile
FROM python:3.12-slim            # imagen base pequeña
COPY requirements.txt .
RUN pip install -r requirements.txt   # dependencias (se cachean: solo se repite si cambian)
COPY app ./app                   # nuestro código
USER appuser                     # NO se ejecuta como root (seguridad)
HEALTHCHECK ... /health          # Docker sabe si el servicio está sano
CMD ["uvicorn", "app.main:app", ...]  # qué se ejecuta al arrancar
```

El frontend usa un **build multi-etapa**: una etapa con Node compila la web (`npm run build`) y la
imagen final solo contiene nginx + los ficheros estáticos (mucho más ligera).

## 3 · Comandos del día a día

Siempre desde la raíz del repo, con **Docker Desktop abierto** (icono de la ballena en la barra de tareas).

```powershell
docker compose up -d --build        # construye (si hace falta) y arranca todo en segundo plano
docker compose ps                   # estado de cada contenedor (busca "healthy")
docker compose logs -f orquestador  # ver los logs de un servicio en vivo (Ctrl+C para salir)
docker compose restart ms4-modelo   # reiniciar un servicio (p. ej. tras cambiar models/)
docker compose up -d --build ms3-frontend   # reconstruir solo un servicio tras cambiar su código
docker compose down                 # parar y borrar los contenedores (los volúmenes se conservan)
```

URLs con todo levantado:

| Qué | URL |
|---|---|
| Aplicación | http://localhost:5173 |
| API (documentación interactiva) | http://localhost:8000/docs |
| Estado de todo el sistema | http://localhost:8000/api/health |
| Firebase Emulator UI (ver la colección `analyses`) | http://localhost:4000 |
| Docs de cada microservicio | http://localhost:8001/docs · :8002/docs · :8004/docs |

## 4 · Desarrollar el frontend sin reconstruir Docker

Para cambiar estilos y ver el resultado al instante (recarga automática):

```powershell
cd ms3-frontend
npm install        # solo la primera vez
npm run dev        # http://localhost:5174
```

- Con el sistema Docker levantado, `/api` se redirige al orquestador real.
- **Sin backend:** abre http://localhost:5174/?demo → respuestas simuladas (marcado como demostración).
- Cuando termines, `docker compose up -d --build ms3-frontend` para que el contenedor tenga tus cambios.

## 5 · Problemas típicos

| Síntoma | Causa / solución |
|---|---|
| `failed to connect to the docker API` | Docker Desktop no está abierto. Ábrelo y espera a que diga *Engine running*. |
| `port is already allocated` | Otro programa usa ese puerto. `docker compose down` o cierra el programa. |
| `ms4-modelo` en `degraded` | No hay modelo en `models/`. Ver `models/README.md`. |
| El historial dice `backend: memory` | Firestore (emulador) no estaba listo; `docker compose restart orquestador`. |
| Cambié código y no se ve | Reconstruye ese servicio: `docker compose up -d --build <servicio>`. |
