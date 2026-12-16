# 01 · Cronología y registro de cambios

Fechas tomadas del historial de git (`main`). Cada cambio entró por *pull request* revisada
(convenciones en `CONTRIBUTING.md`: ramas `feature/*` / `fix/*`, Conventional Commits).

## Fase 0 · Planteamiento (septiembre–octubre 2026)

| Fecha | Cambio | Por qué |
|---|---|---|
| 2026-09-23 | README inicial: problema, objetivo y arquitectura prevista | Definir el alcance: triaje (no diagnóstico) del melanoma acral entre podología y oncología |
| 2026-10-14 | Esqueleto del monorepo: MS1, MS2, MS3, emuladores de Firebase, `docker-compose` | Separación de responsabilidades desde el inicio (ADR 0001) |
| 2026-10-14 | Inventario de datasets: DERM12345, BCN20000, HAM10000 | Buscar imágenes acrales etiquetadas; documentar licencias y huecos |

## Fase 1 · Datos y modelo base (21 de octubre de 2026)

| Cambio | Por qué |
|---|---|
| Script de descarga del **subconjunto acral** de DERM12345 (896 imágenes en vez del bundle de 1,9 GB) | Descarga reanudable e independiente del entorno (Colab/Kaggle/local) |
| **Notebook 01** · baseline EfficientNet-B0 | Primera referencia contra la que comparar todo |
| Detección del **atajo de recorte** (imágenes recortadas a mano ≈ melanoma) | El 69 % de los melanomas de train están recortados frente al 7 % de los nevus |
| **Notebook 02** · v2: recorte centrado en la lesión (`lesion_crop`) y umbral por CV | Quitar el atajo y estabilizar el umbral (v1 tenía sensibilidad 0,75) |
| Detección de que los 136 melanomas son **solo 24 pacientes** | Un único split train/test (8 pacientes en test) es demasiado ruidoso |
| **Notebook 03** · CV 5×3 repetida por paciente, comparando `resize` vs `lesion_crop` | Estimación robusta: los 24 pacientes pasan por validación |
| Mensaje de error claro cuando Kaggle no tiene Internet | El notebook clona el repo; fallaba sin explicación |

## Fase 2 · Cierre del proyecto (15–16 de diciembre de 2026)

| Cambio | Por qué |
|---|---|
| Eliminada la carpeta `app/` | Se había colado código de otro proyecto (predicción de consumo eléctrico) |
| **Protocolo de evaluación** (`docs/evaluation.md`) escrito **antes** de entrenar | Evitar el *overfitting* de selección: reglas fijadas antes de ver resultados |
| **Notebook 04** · modelo final: 3 candidatos, regla 1-SE, hold-out único, CV sobre 896, calibración Platt, ensemble + TTA → ONNX | Mejor modelo posible sin sobreajuste y listo para producción |
| `prepare_input` compartido entre notebook y MS2 (+ caché PNG sin pérdidas) | Garantizar que el modelo ve en producción exactamente lo mismo que al entrenar |
| Prueba rápida local del notebook 04 (modo `QUICK`) antes de Kaggle | Detectar errores en 10 min en vez de tras 2 h de GPU |
| **MS1** reescrito: ingesta de imágenes con validación, calidad y eliminación de EXIF | La ingesta pasa a ser la de las fotos clínicas; los marcadores genómicos quedan como datos curados |
| **MS2** `/preprocess`; **MS4** nuevo (modelo ONNX); **Orquestador** nuevo | Separar preprocesado, modelo y coordinación en servicios independientes |
| `docker-compose` con *healthchecks*, arranque ordenado, usuario sin privilegios | Arranque fiable con un comando; seguridad básica |
| 15 tests de punta a punta, incluida **paridad numérica** con el notebook | Demostrar que el sistema reproduce el modelo entrenado |
| **MS3** frontend accesible con nginx (proxy `/api`) | Interfaz clínica utilizable y conforme a WCAG 2.2 AA |
| PR #11 integrada en `main` | Entrega del sistema completo |
| **Mapa de calor CAM** exacto en MS4 y superpuesto en el informe | Explicabilidad: ver dónde se fija el modelo, sin reentrenar |
| Modelo final de Kaggle instalado; cifras reales en la documentación | Cierre de la evaluación (CV 896: AUC 0,984, sens 0,926) |
| Modo demo del frontend, guía de Docker, README y material de la defensa | Desarrollo visual sin backend y documentación final |

## Fase 3 · Validación externa y experimento v5

| Cambio | Por qué |
|---|---|
| Protocolo de **validación externa** escrito antes de evaluar y script `scripts/validation/external_isic.py` | Medir la validez externa, la limitación principal, sin ajustar nada al ver los datos |
| **Notebook 05** · v4 congelado sobre 1.151 imágenes acrales del ISIC de otros países | AUC externa **0,903**: el modelo generaliza; la especificidad cae (0,77) y hay que recalibrar fuera del dominio |
| Protocolo del **v5** con regla de decisión fijada de antemano | Probar si un preentreno con ~25.000 imágenes no acrales del ISIC mejora la validez externa |
| **Notebook 06** · preentreno ISIC + ajuste fino idéntico al v4, comparación pareada | Mejora externa pequeña (+0,013 AUC) y no significativa; la sensibilidad interna baja 2,45 pt → **se mantiene el v4** |
| Rediseño visual del frontend (AcralisisPodoScan): secciones, perfiles locales, *skeletons*, animaciones | Interfaz más seria y usable en consulta, sin tocar la lógica |
