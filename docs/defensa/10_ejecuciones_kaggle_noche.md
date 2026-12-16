# 10 · Ejecuciones nocturnas en Kaggle (16-12-2026)

Dos notebooks independientes, con protocolos fijados **antes** de ejecutarlos:

| Notebook | Qué hace | Protocolo | GPU | Duración | Resultado |
|---|---|---|---|---|---|
| `05_external_validation_v4.ipynb` | Validación externa del modelo v4 congelado con imágenes acrales del ISIC de otros centros (fuera de DERM12345) | [`../validacion_externa.md`](../validacion_externa.md) | No | ~30–60 min | `outputs/acralis_externa_v4.zip` |
| `06_pretrain_isic_v5.ipynb` | Modelo v5: limpieza del ISIC, preentreno con ~10.000 melanomas + nevus no acrales, ajuste fino acral idéntico al v4, comparación pareada, ONNX y validación externa de v4 y v5 | [`../modelo_v5.md`](../modelo_v5.md) | T4 | ~3–5 h | `acralis_v5.zip` |

## Antes de lanzar (una sola vez)

**Sube el modelo v4 como dataset de Kaggle.** Lo necesitan los dos notebooks:
*Datasets → New Dataset →* arrastra `acralis_outputs.zip` (en Descargas) → título `acralis-model-v4`
→ *Create*. Kaggle lo descomprime solo.

## Lanzar cada notebook

1. *Create → New Notebook → File → Import Notebook →* pega la URL:
   - 05: `https://github.com/Mangelits/AcralisisPodoScan/blob/feature/validacion-externa/notebooks/05_external_validation_v4.ipynb`
   - 06: `https://github.com/Mangelits/AcralisisPodoScan/blob/feature/validacion-externa/notebooks/06_pretrain_isic_v5.ipynb`
2. Panel derecho: *Add Input →* `acralis-model-v4` · *Internet → On* ·
   *Accelerator →* **None** para el 05, **GPU T4 x2** para el 06.
3. **Save Version → Save & Run All (Commit)**. Se ejecuta en los servidores de Kaggle: puedes
   cerrar el navegador y apagar el PC.

## Por la mañana

1. En cada notebook: *Your Work →* el notebook → pestaña **Output** → descarga el `.zip`.
2. Con los dos zips, se decide según la **regla fijada de antemano** (la imprime el notebook 06 al
   final: «ADOPTAR v5» o «MANTENER v4»):
   - **v5:** su carpeta `model/` sustituye a `models/` → `docker compose restart ms4-modelo` →
     `pytest tests` (los tests de paridad usan las imágenes de referencia del propio v5).
   - **v4:** no se toca nada; el v5 se documenta como experimento.
3. En ambos casos, los resultados externos van a la memoria (validez externa) y a la defensa.

## Resultado

Las dos ejecuciones terminaron sin errores. El notebook 06 imprimió **«MANTENER v4»** (fallan las
condiciones 1 y 3 de la regla). Análisis completo: [11_validacion_externa_v5.md](11_validacion_externa_v5.md).
