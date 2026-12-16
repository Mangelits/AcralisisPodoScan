# Protocolo del modelo v5 · preentreno con todos los melanomas del ISIC + ajuste fino acral

> Fijado **antes** de entrenar (16-12-2026). Notebook: `notebooks/06_pretrain_isic_v5.ipynb`.

## Hipótesis

El v4 aprende de 896 imágenes acrales (24 pacientes con melanoma). Un preentreno con **todos los
melanomas y nevus dermatoscópicos del ISIC Archive** (~10.000 melanomas, de piel no acral sobre
todo) debería dar al modelo una noción general de "melanoma vs nevus" más robusta, que el ajuste
fino con DERM12345 acral adapta al pie. Se espera que mejore sobre todo la **validación externa**.

## Cambio respecto al v4 (uno solo)

Solo cambia la **inicialización**: pesos ImageNet → pesos preentrenados en ISIC. El ajuste fino
acral es **idéntico** al del v4 (EfficientNet-B0, 224 px, 20 épocas, mismos hiperparámetros, mismos
repartos de CV 5×3 por paciente y mismas semillas): la comparación es pareada fold a fold.

## Datos de preentreno y limpieza

Fuente: API del ISIC Archive. Embudo de limpieza (cada paso se cuenta y se informa):

1. `image_type = dermoscopic`, `melanocytic = true`, `diagnosis_1` ∈ {Malignant, Benign}.
2. Sin duplicados de `isic_id`.
3. **Fuera DERM12345 entera** (12.345 imágenes): ni una imagen de la evaluación interna.
4. **Fuera todo lo acral** (`anatom_site_special` acral, planta del pie, palma): queda reservado
   como conjunto de **validación externa** y no puede verse al entrenar.
5. **Fuera los pacientes** del conjunto externo y de DERM12345 acral (mismo `patient_id`).
6. Diagnóstico coherente: maligno = proliferación melanocítica maligna (melanoma); benigno =
   proliferación melanocítica benigna (nevus).
7. Resolución mínima de 300 px por lado.
8. Muestreo: todos los melanomas que queden (hasta 10.000) y 2 nevus por melanoma (semilla fija).
9. Mismo recorte centrado en la lesión que el resto del proyecto (`lesion_crop`).
10. **Duplicados casi idénticos** (hash perceptual dHash, distancia de Hamming ≤ 4):
    - se eliminan las imágenes del preentreno casi idénticas a cualquiera de DERM12345 acral o
      del conjunto externo (fuga de datos);
    - dentro del preentreno se deja una sola imagen por grupo de duplicados.

Preentreno: EfficientNet-B0 (ImageNet), 10 épocas, partición 90/10 agrupada por paciente solo
para observar la AUC (no decide nada).

## Regla de decisión (fijada de antemano)

Se **adopta el v5** en producción solo si se cumplen las tres condiciones:

1. **Validación externa** (ISIC acral, fuera de DERM12345): la AUC del v5 supera a la del v4 y el
   IC95 de la diferencia pareada (bootstrap por paciente/lesión) **no incluye el 0**.
2. **CV interna** (896 imágenes, mismos 15 folds): la AUC media por fold del v5 no es peor que la
   del v4 en más de un error estándar de la diferencia pareada.
3. **Sensibilidad** de la CV interna (umbral elegido fuera de cada fold) no baja más de 2 puntos.

Si no se cumplen las tres, **se mantiene el v4** y el v5 se documenta como experimento (resultado
igualmente válido para la memoria). En ambos casos se informa el desglose por subgrupo y por
tipo de melanoma (ALM/ANM).
