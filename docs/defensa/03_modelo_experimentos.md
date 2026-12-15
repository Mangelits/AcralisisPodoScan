# 03 · Desarrollo del modelo: experimentos y decisiones

Todos los modelos: **EfficientNet-B0/B2 preentrenada en ImageNet** (*transfer learning*), salida
binaria (logit), `BCEWithLogitsLoss` con `pos_weight` por el desbalance ~1:6, AdamW (lr 3·10⁻⁴,
wd 10⁻⁴), OneCycle, precisión mixta, GPU T4 (Colab/Kaggle).

## Resumen de versiones

| Versión | Notebook | Qué cambia | Resultado | Lección |
|---|---|---|---|---|
| **v1** | `01_baseline_derm12345` | Baseline: resize, split del paper, validación = 1/6 de pacientes de train, umbral para sensibilidad ≥ 0,90 en validación | Test: **AUC 0,976**, sensibilidad **0,75** (21/28), especificidad 0,993 (1 falsa alarma de 153) | Buena AUC pero umbral demasiado alto (0,793): elegido con solo ~18 melanomas de validación. Y se descubre el atajo de recorte |
| **v2** | `02_baseline_v2_derm12345` | `lesion_crop` para todas las imágenes; umbral con CV 5 folds por paciente sobre el train (108 melanomas OOF); objetivo 0,95; 20 épocas fijas | Sensibilidad ~0,90 en CV pero ~0,76 en el test **dentro del mismo subgrupo** | El test del paper (8 pacientes) es demasiado pequeño: el resultado depende de qué pacientes caen ahí |
| **v3** | `03_repeated_cv_derm12345` | CV **5×3 repetida por paciente sobre las 896** imágenes; compara `resize` vs `lesion_crop` con los mismos repartos; umbral de cada fold elegido con los otros folds | `lesion_crop`: **AUC 0,982 ± 0,003**, sensibilidad **0,917 ± 0,044**, especificidad 0,943 ± 0,019, **22–23 de 24 pacientes** detectados. `resize`: AUC 0,983, sens 0,914, esp 0,952 | Ambos preprocesados rinden igual en media; `lesion_crop` se mantiene porque **elimina el atajo** y es el que usa producción. Subgrupo estándar (AUC ~0,97) peor que recortado (~0,995) |
| **v4 (final)** | `04_final_model` | Protocolo fijado de antemano: 3 candidatos, regla 1-SE, hold-out único, CV 896, calibración Platt, TTA, ensemble 5 modelos → ONNX | Gana **A (B0 224)**. CV 896: **AUC 0,984 ± 0,004, sens 0,926 ± 0,019, esp 0,950 ± 0,008, 23/24 pacientes**, Brier 0,031. Hold-out: AUC 0,915, sens 0,821, esp 0,967, 6/8 | Mejor y más estable que v3; el ALM es el subtipo más difícil (sens 0,84) |

## v4 · Candidatos y selección (F1)

| Id | Modelo | Regularización | **AUC OOF por fold (media ± desv., SE)** | Sens. / esp. OOF | AUC train / val (último epoch) |
|---|---|---|---|---|---|
| **A** | EfficientNet-B0, 224 px | dropout 0,2 | **0,9976** ± 0,0039 (SE 0,0010) | 0,938 / 0,968 | 1,0 / 0,9960 |
| **B** | EfficientNet-B0, 224 px | dropout 0,4 · *label smoothing* 0,1 · *mixup* 0,2 | **0,9976** ± 0,0034 (SE 0,0009) | 0,957 / 0,980 | 1,0 / 0,9973 |
| **C** | EfficientNet-B2, 288 px | dropout 0,3 | **0,9976** ± 0,0039 (SE 0,0010) | 0,941 / 0,981 | 1,0 / 0,9978 |

(15 folds de F1, solo train del paper, mismos repartos. Fuente: `resultados/v4_final_report.json` → `f1`.
Figura: `resultados/figuras/01_seleccion.png`.)

**Regla de una desviación típica:** gana el candidato **más simple** cuya AUC media no esté por
debajo de la del mejor menos un error estándar. Los tres **empatan** (0,9976) → **A**, el más simple.
Interpretación: con 24 pacientes, más capacidad (B2, más resolución) o más regularización no
aportan una mejora distinguible del azar de la partición.

## v4 · Técnicas añadidas y su motivo

| Técnica | Motivo |
|---|---|
| TTA de 4 volteos (media de logits) | Las lesiones no tienen orientación; estabiliza la predicción sin coste de entrenamiento |
| Ensemble de los 5 modelos de la CV | Reduce varianza; usa todos los pacientes sin necesidad de un reentrenamiento adicional |
| Calibración de Platt sobre predicciones OOF | `pos_weight` desplaza las probabilidades; la calibración hace que "26 %" signifique ~26 % |
| Dos umbrales (derivación: sens ≥ 0,95; alto: esp ≥ 0,95) | Tres niveles de riesgo útiles para el triaje, no solo sí/no |
| Exportación ONNX + `model_card.json` + imágenes de paridad | Servir sin PyTorch y comprobar que producción reproduce el notebook (diferencia de logit ~3·10⁻⁷) |
| Caché PNG (sin pérdidas) en vez de JPEG | Que el camino de entrenamiento sea bit a bit el de inferencia |

## Explicabilidad: mapa de calor CAM (sin reentrenar)

EfficientNet termina en *Global Average Pooling* → capa lineal. Por eso, para cada modelo *m* y vista
de TTA *v*: `logit = w·media(A) + b = media(w·A) + b`, donde *A* son los mapas de características
finales (1280 × 7 × 7). El mapa `w·A`, deshaciendo el volteo de cada vista y promediando como el
ensemble, es una **descomposición exacta del logit por regiones**.

- Se calcula en MS4 añadiendo esos mapas como salidas del **mismo** grafo ONNX desplegado y leyendo
  los pesos del clasificador (`ms4-modelo/app/cam.py`). No cambia el modelo ni sus métricas.
- **Validado:** en las 8 imágenes de paridad, `media(CAM) + media(b)` reproduce el logit exacto; y
  la vista 0 de la imagen volteada coincide con la vista 1 de la original (orden de vistas correcto).
- Coste: ninguno apreciable (latencia del modelo ~230 ms, igual que sin mapa).
- Uso: mostrar si el modelo mira la lesión y no el fondo o el borde (control visual del atajo de recorte).

## Configuración final

| Parámetro | Valor |
|---|---|
| Arquitectura | EfficientNet-B0 (torchvision, ImageNet) + Dropout 0,2 + Linear(1280→1) |
| Entrada | 224×224, recorte centrado en la lesión (margen 1,5), normalización ImageNet |
| Entrenamiento | 20 épocas fijas, batch 32, AdamW 3·10⁻⁴, wd 10⁻⁴, OneCycle (15 % calentamiento), AMP |
| Validación | StratifiedGroupKFold por paciente, 5 folds × 3 repeticiones |
| Producción | 5 modelos × 4 volteos, ONNX opset 17, CPU |
