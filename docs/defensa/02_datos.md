# 02 · Datos: usados, descartados y por qué

Inventario completo con enlaces y licencias: [`../datasets.md`](../datasets.md).

## Problema de partida

Necesitamos imágenes **acrales** (planta, palma, uña) etiquetadas como benignas o melanoma. Son
escasas: la mayoría de datasets dermatoscópicos públicos son de piel no acral (tronco, cara…).

Clases objetivo previstas: **benigno** (nevus acral), **traumatismo/hematoma** y **sospechoso de
melanoma**. Con los datos disponibles el modelo final es **binario**: benigno vs sospechoso
(no hay imágenes etiquetadas de hematoma).

## Dataset usado: DERM12345 ✅

| Aspecto | Valor |
|---|---|
| Origen | ISIC Archive, imágenes de Turquía |
| Referencia | Yilmaz et al., *Scientific Data* 11, 1302 (2024) |
| Licencia | **CC BY 4.0** (uso permitido con atribución) |
| Total | 12.345 imágenes dermatoscópicas, 40 subclases |
| **Subconjunto acral usado** | **896 imágenes · 351 pacientes** |
| Benignos (nevus acrales: `ajb`, `ajd`, `acb`, `acd`) | 760 |
| Melanomas (ALM `alm` 60 + ANM `anm` 76) | **136, de solo 24 pacientes** (uno aporta 22 imágenes) |
| Split del paper | train 715 (108 melanomas, 16 pacientes) · test 181 (28 melanomas, 8 pacientes) |
| Descarga | `scripts/datasets/download_derm12345.py` (solo las 896 acrales, reanudable) |

**Por qué este:** es el único con subclases acrales explícitas, licencia abierta y `patient_id`
(imprescindible para no mezclar pacientes entre entrenamiento y evaluación).

## Datasets evaluados y descartados

| Dataset | Qué aportaría | Por qué no se usó |
|---|---|---|
| **BCN20000** (Hospital Clínic Barcelona, *Sci Data* 2024) | 380 imágenes de palmas/plantas, casos difíciles, uñas | Licencia ambigua (CC BY vs CC BY-NC); los acrales no vienen desglosados por diagnóstico (pocos melanomas acrales reales); solapamiento con ISIC → riesgo de duplicados entre train y test. Queda como trabajo futuro |
| **HAM10000** (Tschandl et al., *Sci Data* 2018) | 10.015 imágenes, 1.113 melanomas (no acrales) | No es acral (subconjunto acral mínimo); licencia oficial CC BY-NC; base de ISIC → duplicados. Solo serviría para preentreno general |
| Imágenes de hematoma/traumatismo | Clase traumatismo | No se encontró ningún dataset público etiquetado |
| Datos clínicos propios | Imágenes reales de podología | Requieren acuerdo con centros y aprobación ética; fuera del plazo |

## Sesgos detectados en los datos (y qué se hizo)

| Sesgo | Evidencia | Mitigación |
|---|---|---|
| **Atajo de recorte** | Train: 69 % de melanomas recortados a mano vs 7 % de nevus. Test: 11 % vs 8 % | Recorte cuadrado centrado en la lesión para **todas** las imágenes (`lesion_crop`); métricas por subgrupo estándar/recortada |
| **Atajo de cámara** | 8 de 28 melanomas del test son 3264×2448, resolución casi siempre de nevus en train | Métricas por cámara (resolución original) en los notebooks 03 y 04 |
| **Pocos pacientes** | 24 pacientes con melanoma; 8 en el test del paper | Validación cruzada repetida por paciente; IC95 por *bootstrap* de pacientes |
| **Población única** | Un país / centros de Turquía | Declarado como limitación; validez externa no demostrada |
| **Modalidad** | Solo dermatoscopia | La guía de captura del frontend pide dermatoscopio |

## Preprocesado

1. Orientación EXIF y conversión a RGB.
2. `lesion_crop`: detección de la lesión (Otsu sobre luminancia, ignorando la viñeta negra del
   dermatoscopio) y recorte cuadrado de 1,5× su lado mayor. Si no la encuentra, cuadrado central.
3. Redimensionado a 384 px (caché sin pérdidas) → 224 px → normalización ImageNet.
4. Aumento de datos solo en entrenamiento: volteos, rotación libre (las lesiones no tienen
   orientación canónica), recorte aleatorio suave, *jitter* de color suave (el color es diagnóstico).
