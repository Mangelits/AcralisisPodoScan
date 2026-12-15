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
| AUC | ⏳ | ⏳ |
| Sensibilidad | ⏳ | ⏳ |
| Especificidad | ⏳ | ⏳ |
| Pacientes detectados (de 24) | ⏳ | — |
| Brier (calibración cruzada) | ⏳ | — |

Desglose por subgrupo / cámara / split del paper: ⏳ (`v4_final_report.json` → `f3.desgloses`).
Referencia v3 (mismo protocolo de CV, sin TTA ni ensemble): AUC 0,982, sens 0,917, esp 0,943.

## ¿Hay overfitting? — análisis

**No en el sentido clásico** (memorizar el entrenamiento y fallar con pacientes nuevos):

1. **Brecha train/validación mínima:** AUC train 1,0 vs validación 0,996 (brecha 0,002–0,004).
   Con sobreajuste la validación caería.
2. **Sin fuga de pacientes:** ningún paciente está en dos particiones (comprobado con `assert`).
3. **Sin overfitting de selección:** 3 candidatos fijados de antemano y regla 1-SE, que eligió el
   **más simple** aunque B y C tuvieran AUC de validación algo mayores (0,9973 y 0,9978 frente a
   0,9960): diferencias dentro del ruido.
4. **Umbral y calibración** salen de predicciones *out-of-fold*; el test se miró **una vez**.
5. Épocas fijas (20); la validación solo se **observa** (curvas), nunca decide.

**Sí hay una caída CV (~0,99) → hold-out (0,915)**, explicada por:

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
| Paridad notebook ↔ API | 8 imágenes, |Δp| < 10⁻³ (ONNX vs PyTorch: Δlogit 3·10⁻⁷) |
| Latencia | 331 ms por análisis completo en CPU (ingesta 26 · preprocesado 47 · modelo 249) |
| Robustez | 415 formato no válido · 422 imagen < 224 px · aviso de imagen oscura/desenfocada |
| Accesibilidad | Contraste ≥ 4,5:1 medido en modo claro y oscuro |
