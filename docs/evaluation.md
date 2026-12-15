# Protocolo de evaluación · Acralis AI

> Este protocolo se fija **antes** de entrenar el modelo final (`notebooks/04_final_model.ipynb`).
> Las reglas de selección no se cambian después de ver resultados: así el modelo elegido
> no está ajustado a una partición concreta (*overfitting* de selección).

## 1 · Tarea y población

- **Tarea:** triaje binario de lesiones pigmentadas acrales: *benigno* (nevus acral) frente a
  *sospechoso de melanoma* (ALM, ANM).
- **Datos:** subconjunto acral de DERM12345: 896 imágenes, 351 pacientes, 136 melanomas de
  **24 pacientes** (ver `docs/datasets.md`).
- **Uso previsto:** apoyo al podólogo para decidir la derivación. Un falso negativo (melanoma no
  derivado) es mucho más caro que una falsa alarma (biopsia o consulta innecesaria).

## 2 · Métricas

| Métrica | Papel | Por qué |
|---|---|---|
| **Sensibilidad** al umbral de derivación | **Principal (clínica)** | Fracción de melanomas que se derivan. Objetivo ≥ 0,90. |
| **AUC ROC** | **Principal (selección de modelo)** | No depende del umbral: compara modelos de forma justa. |
| Especificidad, VPP, VPN | Secundarias | Coste en falsas alarmas y fiabilidad de un "bajo riesgo". |
| Sensibilidad **por paciente** | Secundaria | ¿A cuántos de los 24 pacientes detectamos en al menos una imagen? |
| Brier score y diagrama de fiabilidad | Calibración | Que un "85 %" signifique realmente ~85 %. |
| Brecha train − validación (AUC y pérdida) | Overfitting | Diagnóstico explícito de sobreajuste. |

Todas las cifras se dan con **intervalo de confianza al 95 %**. El bootstrap se hace **por
paciente** (se remuestrean pacientes, no imágenes), porque las imágenes de un mismo paciente
no son independientes.

## 3 · Particiones (sin fuga de pacientes)

Ningún paciente aparece nunca en dos particiones a la vez (`StratifiedGroupKFold` por
`patient_id`, comprobado con `assert` en el notebook).

| Fase | Datos | Para qué | Qué **no** se hace |
|---|---|---|---|
| **F1 · Selección** | train del paper (715 img, 16 pacientes con melanoma), CV 5×3 por paciente | Comparar los 3 candidatos con los **mismos** repartos | No se mira el test |
| **F2 · Hold-out** | test del paper (181 img, 8 pacientes con melanoma) | Evaluar **una sola vez** el procedimiento ganador | No se reentrena ni se cambia nada tras verlo |
| **F3 · Estimación final** | las 896 imágenes, CV 5×3 por paciente | Cifra más precisa (los 24 pacientes pasan por validación) y modelo de producción | — |

## 4 · Candidatos (cerrados de antemano)

| Id | Arquitectura | Resolución | Regularización |
|---|---|---|---|
| **A** | EfficientNet-B0 (ImageNet) | 224 | dropout 0,2 |
| **B** | EfficientNet-B0 (ImageNet) | 224 | dropout 0,4 · *label smoothing* 0,1 · *mixup* α = 0,2 |
| **C** | EfficientNet-B2 (ImageNet) | 288 | dropout 0,3 |

Comunes: preprocesamiento `lesion_crop` (el mismo código que MS2), 20 épocas fijas sin
*early stopping*, AdamW (lr 3·10⁻⁴, wd 10⁻⁴), OneCycle, `pos_weight` por desbalance, aumento
geométrico libre y de color suave, inferencia con TTA de 4 volteos.

## 5 · Regla de selección (regla de una desviación típica)

1. Para cada candidato, AUC de cada fold de la CV 5×3 de F1 (15 valores, mismos repartos).
2. `mejor` = candidato con mayor AUC media; `SE` = desviación típica de sus AUC por fold / √n.
3. **Se elige el candidato más simple** (orden A → B → C) cuya AUC media sea
   ≥ AUC media de `mejor` − SE.

Un modelo más complejo solo gana si mejora de forma clara, no por ruido de partición.

## 6 · Umbrales, calibración y niveles de riesgo

- **Calibración:** escalado de Platt (regresión logística sobre el logit) ajustado con las
  predicciones *out-of-fold*. Nunca con el test.
- **Umbral de derivación** (riesgo ≥ medio): el que da sensibilidad ≥ 0,95 en *out-of-fold*.
- **Umbral de riesgo alto:** el que da especificidad ≥ 0,95 en *out-of-fold*.
- Niveles: **bajo** < umbral de derivación ≤ **medio** < umbral alto ≤ **alto**.

## 7 · Control de overfitting (resumen)

- Agrupación por paciente en todas las particiones.
- Número de épocas fijo, elegido antes; la validación solo se **observa**, no decide.
- Umbral y calibración con predicciones *out-of-fold*; el test del paper se usa una sola vez.
- Pocos candidatos y regla de una desviación típica: poco margen para sobreajustar la selección.
- Se informa de la brecha train/validación y de las curvas por época.
- Métricas por cámara y por imagen recortada/estándar para vigilar atajos.

## 8 · Modelo de producción y reproducibilidad

- **Producción:** *ensemble* de los 5 modelos de la repetición 0 de F3 (entrenados con todos los
  pacientes) con TTA, exportado a **ONNX**. La calibración y los umbrales salen de las
  predicciones *out-of-fold* de esa misma CV.
- `model_card.json` recoge arquitectura, preprocesamiento, calibración, umbrales y métricas.
- **Test de paridad:** imágenes de referencia con su probabilidad esperada; el servicio de modelo
  debe reproducirlas (tolerancia 10⁻³).

## 9 · Evaluación del sistema (microservicios)

| Criterio | Cómo se comprueba |
|---|---|
| Arranque con un solo comando | `docker compose up --build`: todos los servicios responden a `/health` |
| Flujo completo | Subir imagen → ingesta → preprocesado → modelo → orquestador → frontend |
| Paridad entrenamiento-inferencia | Test de paridad (§8) dentro del contenedor del modelo |
| Robustez | Formatos no válidos, imágenes corruptas o muy oscuras → error claro, no un fallo |
| Latencia | `/api/analyze` < 2 s en CPU |
| Accesibilidad del frontend | Lighthouse/axe ≥ 90, contraste ≥ 4,5:1, ARIA, modo oscuro |

## 10 · Limitaciones conocidas

- Solo 24 pacientes con melanoma, de un único país y centro: las cifras tienen mucha
  incertidumbre y la validez externa no está demostrada.
- No cubre hematoma/traumatismo ni lesiones subungueales.
- Herramienta de **triaje**, no de diagnóstico.
