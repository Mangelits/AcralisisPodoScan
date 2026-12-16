# 04 · Evaluación, resultados y análisis de overfitting

Protocolo completo (fijado antes de entrenar): [`../evaluation.md`](../evaluation.md).

## Métricas y por qué

- **Sensibilidad** (principal clínica): en un triaje, un melanoma no derivado es el error más caro.
- **AUC ROC** (principal para elegir modelo): no depende del umbral.
- Especificidad, VPP, VPN, pacientes detectados, Brier score (calibración).
- **IC95 por bootstrap de pacientes**: las imágenes de un paciente no son independientes.

## Fases

| Fase | Datos | Uso |
|---|---|---|
| F1 · Selección | train del paper (715 img, 16 pacientes con melanoma), CV 5×3 | Elegir candidato |
| F2 · Hold-out | test del paper (181 img, 8 pacientes con melanoma), **una sola vez** | Evaluación honesta del procedimiento |
| F3 · Estimación final | 896 img (24 pacientes con melanoma), CV 5×3 | Cifra principal + modelo de producción |

## Resultados

### F2 · Hold-out (test del paper, evaluado una sola vez)

| Métrica | Valor | IC95 por paciente |
|---|---|---|
| AUC | **0,915** | 0,72–1,00 |
| Sensibilidad | **0,821** | 0,53–1,00 |
| Especificidad | **0,967** | 0,92–1,00 |
| VPP | 0,821 | — |
| VPN | 0,967 | — |
| Pacientes con melanoma detectados | **6 / 8** | — |
| Umbral de derivación (de F1 OOF) | 0,342 | — |

Por subgrupo (hold-out): **estándar** (168 img, 25 melanomas) AUC 0,907, sensibilidad 0,80,
especificidad 0,972 · **recortada** (13 img, 3 melanomas) AUC 1,000, sensibilidad 1,00.

Comparación en este mismo test: v1 sensibilidad 0,75 · v3 (CV) 0,79–0,81 · **v4 0,821**.

### F3 · CV 5×3 por paciente sobre las 896 imágenes (cifra principal)

| Métrica | Media ± desv. | IC95 (rep 0, por paciente) |
|---|---|---|
| AUC | **0,984 ± 0,004** | 0,961–0,997 |
| Sensibilidad | **0,926 ± 0,019** | 0,825–0,985 |
| Especificidad | **0,950 ± 0,008** | 0,920–0,964 |
| VPP | 0,767 ± 0,031 | — |
| VPN | 0,986 ± 0,004 | — |
| Pacientes con melanoma detectados | **23 / 24** (en las 3 repeticiones) | — |
| AUC por fold (15 folds) | 0,980 ± 0,039 | — |
| Brier (calibración cruzada) | **0,031** | — |

Por repetición: AUC 0,984 / 0,980 / 0,989 · sensibilidad 0,919 / 0,949 / 0,912 ·
especificidad 0,942 / 0,958 / 0,949 (estable: la cifra no depende del reparto).

Referencia v3 (mismo protocolo de CV, sin TTA ni ensemble): AUC 0,982, sens 0,917, esp 0,943 →
**v4 mejora sensibilidad (+0,9 pt) y especificidad (+0,7 pt)** con menos variabilidad entre repeticiones
(desv. de sensibilidad 0,019 frente a 0,044).

### Desgloses (F3, 3 repeticiones juntas)

| Subgrupo | AUC | Sensibilidad | Especificidad |
|---|---|---|---|
| **Cámara estándar** (775 img, 66 melanomas) | **0,973** | **0,889** | 0,953 |
| Recortada a mano (121 img, 70 melanomas) | 0,994 | 0,962 | 0,908 |
| Pacientes del **test del paper** dentro de la CV | 0,938 | 0,798 | 0,950 |
| Pacientes del train del paper dentro de la CV | 0,996 | 0,960 | 0,949 |

| Tipo de lesión | Sensibilidad / especificidad |
|---|---|
| Melanoma acral **nodular** (ANM, 76 img) | sensibilidad **0,996** |
| Melanoma acral **lentiginoso** (ALM, 60 img) | sensibilidad **0,839** ⚠️ |
| Nevus juncional (ajb) / displásico juncional (ajd) | especificidad 0,956 / 0,949 |
| Nevus compuesto (acb) / **displásico compuesto** (acd, 9 img) | especificidad 0,928 / **0,741** |

| Cámara (resolución original) | AUC | Sensibilidad | Especificidad |
|---|---|---|---|
| 768×576 (440 img, 40 mel.) | 0,971 | 0,850 | 0,953 |
| 3264×2448 (139 img, 9 mel.) | 0,933 | 0,889 | 0,962 |
| 4032×3024 (110 img, 9 mel.) | 0,999 | 1,000 | 0,941 |
| 2048×1536 (11 img, 8 mel.) | 0,991 | 0,958 | 0,667 |
| 1920×1080 (75 img, 0 mel.) | — | — | 0,960 |
| irregular / recortada (121 img, 70 mel.) | 0,994 | 0,962 | 0,908 |

**Lecturas clave:**
- El **ALM (lentiginoso, plano)** es el más difícil (sens 0,84) frente al nodular (0,996). Es
  clínicamente relevante: el ALM es el subtipo más frecuente en el pie y el que más interesa
  detectar pronto. Principal punto débil del modelo.
- Los **nevus displásicos compuestos** generan más falsas alarmas (esp 0,74), lo esperable: son
  los benignos que más se parecen al melanoma (y solo hay 9).
- Los pacientes del test del paper son más difíciles también dentro de la CV (0,938): el hold-out
  bajo no es mala suerte ni sobreajuste, son casos más difíciles.

### Niveles de riesgo (OOF rep 0, probabilidad calibrada)

| | Bajo | Intermedio | Alto |
|---|---|---|---|
| Benignos (760) | 709 (93,3 %) | 21 | 30 |
| Melanomas (136) | 6 (4,4 %) | 1 | **129 (94,9 %)** |

Umbrales: derivación p ≥ 0,057 · alto p ≥ 0,134. Son bajos porque la prevalencia de melanoma es
~15 % y el objetivo es no dejar pasar melanomas: con una probabilidad calibrada del 6 % ya
compensa derivar.

## ¿Hay overfitting? — análisis

**No en el sentido clásico** (memorizar el entrenamiento y fallar con pacientes nuevos):

1. **Brecha train/validación pequeña y estable:** AUC train 1,0 vs validación 0,996 en F1 y 0,982
   en F3. En las **curvas de aprendizaje** (`resultados/figuras/02_curvas_aprendizaje.png`) la pérdida
   de validación baja y se estabiliza sin repuntar al final: no hay sobreajuste con 20 épocas.
2. **Sin fuga de pacientes:** ningún paciente está en dos particiones (comprobado con `assert`).
3. **Sin overfitting de selección:** 3 candidatos fijados de antemano y regla 1-SE, que eligió el
   **más simple**: los tres candidatos empataron en AUC OOF media por fold (**0,9976** los tres, SE ≈ 0,001),
   así que más capacidad (B2, 288 px) o más regularización no aportan nada con estos datos.
4. **Umbral y calibración** salen de predicciones *out-of-fold*; el test se miró **una vez**.
5. Épocas fijas (20); la validación solo se **observa** (curvas), nunca decide.

**Sí hay una caída CV (0,984) → hold-out (0,915)**, explicada por:

1. **Cambio de distribución:** el subgrupo *recortada* es casi perfecto (AUC ≈ 1,0) y el
   *estándar* es más difícil (~0,91). En el train del paper el 69 % de los melanomas son
   recortados; en el test, el 11 %. La CV se infla con los fáciles. Es el atajo de recorte,
   mitigado con `lesion_crop` pero no eliminado del todo.
2. **Tamaño:** 8 pacientes con melanoma; un paciente mueve la sensibilidad ~12 puntos.
3. **Transferencia del umbral:** fijado para sensibilidad 0,95 en validación, da 0,82 en test.

**Conclusión para la defensa:** la cifra realista para uso clínico es la del **subgrupo de cámara
estándar** (AUC ~0,90–0,97), no la global de 0,99. Lo que mejoraría el modelo son **más pacientes
con melanoma**, no más ajuste; reentrenar para subir el hold-out sería sobreajustar al test.

## Evaluación del sistema

| Criterio | Resultado |
|---|---|
| Arranque con un comando | `docker compose up` → 6 contenedores *healthy* |
| Tests de punta a punta | 15/15 |
| Paridad notebook ↔ API | 8 imágenes, |Δp| < 10⁻³ **con el modelo entrenado en Kaggle servido en Docker** |
| Latencia | 331 ms por análisis completo en CPU (ingesta 26 · preprocesado 47 · modelo 249) |
| Robustez | 415 formato no válido · 422 imagen < 224 px · aviso de imagen oscura/desenfocada |
| Accesibilidad | Contraste ≥ 4,5:1 medido en modo claro y oscuro |

## Validación externa

Resultados del v4 en 1.151 imágenes acrales del ISIC de otros países (AUC 0,903) y del experimento
v5: [11_validacion_externa_v5.md](11_validacion_externa_v5.md).
