# Cronología del proyecto · Acralis AI

> Registro de cada paso, bueno o malo, para poder explicar cómo evolucionó el proyecto.
> Las entradas nuevas se añaden al final de cada fecha. Los errores no se borran: si algo
> resulta ser falso más adelante, se añade una entrada que lo corrige.
>
> Las entradas hasta el 2026-11-04 se reconstruyeron ese día a partir de git y de las
> conversaciones de trabajo.

**Leyenda:** ✅ avance · ❌ error o intento fallido · 🔎 hallazgo · ⚖️ decisión · ⏭️ pendiente

---

## 2026-09-23 · Inicio

- ✅ Primer commit con el README: triaje de melanoma lentiginoso acral con microservicios.

## 2026-10-14 · Esqueleto e inventario de datos

- ✅ Esqueleto del monorepo: MS1, MS2, MS3, Docker y Firebase (tareas 1.1 y 1.2).
- ✅ Inventario de datos con DERM12345, BCN20000 y HAM10000 (tarea 2.1).
- ⚖️ HAM10000 queda como opcional: casi no tiene casos acrales.

## 2026-10-21 · Primeros modelos

### Descarga de datos

- ❌ La descarga del ZIP de DERM12345 con `curl` iba a unos 16 KB/s: más de 30 horas.
- ⚖️ Se escribe un script para bajar solo las imágenes acrales.
- ❌ En el Mac, ese script no bajó ninguna imagen: el Python de python.org no tenía certificados
  HTTPS. No se detectó en el momento; se vio más tarde.
- ✅ El ZIP se descargó con el navegador y el script ganó la opción `--zip`.
- ❌ La regla `datasets/` de `.gitignore` también ignoraba `scripts/datasets/`. Corregida.
- 🔎 Las cifras del inventario estaban mal. Las reales son 136 melanomas, 760 nevus y 896 imágenes
  acrales (antes: 132 y ~725).
- 🔎 El split train/test del paper no mezcla pacientes.

### Modelo v1

- ⚖️ Se entrena en Colab: PyTorch 2.4 no está disponible para Mac Intel.
- ❌ El primer intento en Colab falló con `acral.csv` vacío. Nunca se confirmó la causa. Se cambió la
  descarga a S3 directo y el notebook ahora se detiene si faltan imágenes.
- ✅ **v1** (EfficientNet-B0, test del paper): AUC 0,976, sensibilidad 0,75 (21/28), especificidad 0,993.
- ❌ La sensibilidad queda lejos del objetivo de 0,90: el umbral elegido en validación era muy alto.
- 🔎 **Sesgo de recorte:** en train, el 69 % de los melanomas están recortados a mano frente al 7 % de
  los nevus; en test, solo el 11 % de los melanomas.

### Modelo v2

- ✅ **v2** (recorte centrado en la lesión y umbral por validación cruzada): AUC 0,928, sensibilidad 0,786
  (22/28), especificidad 0,967.
- ❌ La v2 no mejora con claridad a la v1. Además se cambiaron dos cosas a la vez, así que no se pudo saber
  cuál influía.
- ❌ El recorte se publicó sin probarlo con imágenes reales.
- 🔎 **Los 136 melanomas son solo 24 pacientes** (16 en train y 8 en test; uno aporta 22 imágenes). Es la
  limitación más importante de DERM12345.
- ❌ Se descarta la hipótesis de que el recorte explicaba la caída entre validación y test: también ocurre
  dentro de las imágenes estándar.

### Modelo v3

- ⚖️ Evaluar con validación cruzada repetida por paciente fue idea del autor del proyecto: varios repartos
  en lugar de uno solo.
- ⚖️ Se pasa a Kaggle: ejecuta en segundo plano y da una cuota clara.
- ❌ La primera ejecución en Kaggle falló porque Internet estaba desactivado.
- ✅ **v3** (5 folds × 3 repeticiones, 32 minutos en una T4; se había estimado 1,5–2 h):

  | | `resize` | `lesion_crop` |
  |---|---:|---:|
  | AUC | 0,983 | 0,982 |
  | Sensibilidad | 0,914 | 0,917 |
  | Especificidad | 0,952 | 0,943 |
  | Melanomas detectados | 373/408 | 374/408 |
  | Falsas alarmas | 109/2280 | 129/2280 |

- ⚖️ Se mantiene `resize`: el recorte no mejora y da más falsas alarmas.
- 🔎 Las imágenes recortadas siguen siendo más fáciles: sensibilidad 0,98 frente a 0,84 en las estándar
  (`resize`).
- ❌ Se descarta la hipótesis del atajo por la cámara 3264×2448: detecta 24/27. La más floja es 768×576 (96/120).
- 🔎 Los 4 pacientes más difíciles son ALM, el objetivo del proyecto. `IP_1087262` no se detecta nunca.
- ❌ Por error entraron en `main` la carpeta `app/`, de otro proyecto (PR #10), y un commit directo desde
  Kaggle, sin PR. El commit de Kaggle solo añadió salidas al notebook; el código no cambió.

## 2026-11-04 · Más datos

- 🔎 Tablero de Notion revisado. Desfases respecto al repo: Docker figura sin empezar con sus ficheros ya
  creados; `Contacto clínico` y `Lesiones ungueales` figuran como hechas, pero `docs/datasets.md` las tenía
  pendientes.
- ✅ Se crea esta cronología.
- ✅ Script `scripts/datasets/count_isic_acral.py`: cuenta casos acrales desde los metadatos de ISIC.
- 🔎 **BCN20000 acral:** 316 imágenes de melanoma primario de **42 lesiones** y 211 de nevus de 55 lesiones.
  Se excluyen 21 imágenes de metástasis. No trae `patient_id` ni imágenes marcadas como uña.
- 🔎 **Licencia de BCN20000:** el paper y Figshare dicen CC BY 4.0; ISIC marca las 18.946 imágenes como
  CC BY-NC; el GitHub muestra ambas.
- ⚖️ BCN20000 se trata como **CC BY-NC** mientras los autores no aclaren: sirve para uso académico, no
  comercial.
- 🔎 **Nuevo dataset, BALD:** 666 imágenes acrales (144 melanomas, 522 nevus) de 7 centros de 5 países. CC BY-NC.
  No trae `lesion_id` ni `patient_id`, así que aún no se sabe cuántos casos independientes son.
- 🔎 Entre las imágenes con localización acral, DERM12345, BCN20000 y BALD no comparten ningún ID de ISIC. Falta
  comprobar duplicados por contenido.
- ❌ La edición de Notion no se pudo hacer: el enlace exige iniciar sesión con una cuenta de Notion.
- ✅ Se quita `app/` del repo.
- ❌ `Contacto clínico` y `Lesiones ungueales` estaban en `Done` en Notion sin resultado registrado: sus
  fichas no tienen detalles ni responsable, y el repo tampoco guarda ningún contacto o dataset.
- 🔎 **Hueco en las clases del proyecto:** ISIC tiene 0 imágenes marcadas como uña y una búsqueda web no
  encontró ningún dataset público de hematoma subungueal. La clase traumatismo sigue sin datos, y distinguir
  traumatismo de melanoma es el objetivo central del proyecto.
- ⚖️ **Corrección de la entrada anterior:** las dos tareas sí estaban hechas. Se contactó para usar algunos
  repositorios, pero no convenían, y las fuentes de lesiones ungueales tampoco servían. El resultado no estaba
  apuntado en ningún sitio. Ambas siguen en `Done`.
- ⚖️ Las lesiones ungueales se retiran de las fuentes de datos actuales.
- ⏭️ Pendiente: la clase traumatismo sigue sin imágenes.
- ✅ Preparado el test externo: `scripts/datasets/download_external_acral.py` y
  `notebooks/04_test_externo_bcn_bald.ipynb`. Entrena solo con DERM12345, congela el umbral y evalúa en
  BCN20000 (527 imágenes) y BALD (666). Descarga probada con 4 imágenes; el notebook aún no se ha ejecutado.
- ⏭️ Siguiente: ejecutar el notebook 04 en Kaggle.
