# models · Modelo de producción

Aquí va el modelo que sirve **MS4** (montado en el contenedor como `/models`, solo lectura).
No se versiona (pesa ~80–160 MB): sale de la ejecución de `notebooks/04_final_model.ipynb` en Kaggle.

## Cómo actualizarlo

1. En Kaggle, al terminar la ejecución: pestaña *Output* → descarga `outputs/model/`.
2. Copia su contenido aquí, de forma que quede:

   ```
   models/
   ├── acralis_model.onnx     ensemble de 5 modelos + TTA (entrada "image", salida "logit")
   ├── model_card.json        preprocesado, calibración, umbrales, métricas y limitaciones
   └── parity/
       ├── expected.json      probabilidades esperadas de las imágenes de referencia
       └── ISIC_*.jpg         imágenes de referencia
   ```

3. Reinicia el servicio: `docker compose restart ms4-modelo`.
4. Comprueba la paridad de punta a punta: `pytest tests/` (con el sistema levantado).

`/api/health` muestra la versión cargada. Si termina en `-quick`, es un modelo de prueba
del modo rápido y **sus cifras no valen**.
