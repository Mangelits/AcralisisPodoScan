# 09 · Material para la presentación

## Cifras clave

| Dato | Valor |
|---|---|
| Imágenes acrales / pacientes | 896 / 351 |
| Melanomas / pacientes con melanoma | 136 / **24** |
| Modelo final | Ensemble 5 × EfficientNet-B0 (224 px) + TTA, ONNX |
| Hold-out (test del paper, una vez) | AUC **0,915** · sensibilidad **0,821** · especificidad **0,967** · 6/8 pacientes |
| **CV 5×3 por paciente (896 img)** | AUC **0,984** · sensibilidad **0,926** · especificidad **0,950** · **23/24** pacientes · Brier 0,031 |
| Solo cámara estándar | AUC 0,973 · sensibilidad 0,889 · especificidad 0,953 |
| **Validación externa** (1.151 img ISIC, otros países) | AUC **0,903** · sensibilidad **0,851** · especificidad 0,767 · 72/96 lesiones |
| Experimento v5 (preentreno ISIC) | AUC externa 0,916 (+0,013, no significativo) → se mantiene el v4 |
| Punto débil | Melanoma lentiginoso (ALM): sensibilidad 0,84 (nodular 0,996) |
| Evolución de la sensibilidad en el test | v1 0,75 → v3 0,79–0,81 → **v4 0,82** |
| Latencia de un análisis completo | **~0,3 s** en CPU (modelo ~0,2 s) |
| Tests de punta a punta | **15/15** (incluida la paridad con el notebook) |
| Contenedores | 6 (5 microservicios + Firebase) |

## Figuras disponibles

Generadas por el notebook 04 en Kaggle, copiadas en [`resultados/figuras/`](resultados/figuras/):

| Fichero | Muestra |
|---|---|
| `00_recortes.png` | Ejemplos del recorte centrado en la lesión (benignos y melanomas) |
| `01_seleccion.png` | AUC por fold de los 3 candidatos + límite 1-SE, y ROC OOF |
| `02_curvas_aprendizaje.png` | Pérdida de train/validación y AUC por época (argumento contra el overfitting) |
| `03_final_roc_calibracion.png` | ROC final, diagrama de fiabilidad (calibración) e histograma con los umbrales |

Otras:
- Diagrama de arquitectura: `../docker.md` (ASCII) o redibujarlo a partir de `../architecture.md`.
- Capturas de la interfaz: http://localhost:5173 (sistema real) o http://localhost:5174/?demo.
- Tabla de sesgo de recorte: `../datasets.md` (69 % vs 7 %).

## Estructura sugerida (una idea por diapositiva)

1. Problema: el melanoma acral se diagnostica tarde; podología como primera línea.
2. Objetivo: triaje (no diagnóstico) con derivación justificada.
3. Datos: DERM12345 acral, 24 pacientes con melanoma, descartados y por qué.
4. Hallazgo clave: atajo de recorte y pocos pacientes → cómo cambió la metodología.
5. Iteraciones v1 → v4.
6. Protocolo sin overfitting (fases F1/F2/F3, regla 1-SE).
7. Resultados (hold-out + CV + subgrupos) con su incertidumbre.
8. Arquitectura de microservicios y Docker.
9. Demo en vivo.
10. Limitaciones y trabajo futuro.

## Guion de la demo (≈ 3 min)

Antes: `docker compose up -d` y comprobar http://localhost:8000/api/health (todo `ok`).
Plan B si algo falla: http://localhost:5174/?demo (con `npm run dev`).

1. Abrir http://localhost:5173 → señalar el estado del sistema y el aviso "no diagnostica".
2. Código de paciente `DEMO-01`, localización planta, subir un **nevus** (p. ej. una imagen de
   `models/parity/` con `target 0`) → riesgo bajo, explicar la barra con umbrales y la tabla.
3. Subir un **melanoma** del mismo paciente (`target 1`) → riesgo intermedio/alto, paquete de
   derivación con marcadores genómicos.
4. Historial → filtrar `DEMO-01` → gráfico de evolución.
5. Cambiar a modo claro (accesibilidad) y mostrar "Sobre el modelo" con métricas e IC95.
6. Opcional: http://localhost:8000/docs (API) y http://localhost:4000 (Firestore con los análisis).
