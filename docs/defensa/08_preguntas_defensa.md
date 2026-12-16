# 08 · Preguntas probables del tribunal

**¿Tu modelo está sobreajustado? Tiene AUC 0,98.**
No en el sentido clásico: la brecha train/validación es pequeña (AUC 1,0 vs 0,98–0,996), la pérdida
de validación no repunta en las curvas de aprendizaje, ningún paciente se
repite entre particiones y el umbral sale de predicciones *out-of-fold*. La caída al hold-out
(0,915) se explica por cambio de distribución (las imágenes recortadas a mano son fáciles y
abundan en train, no en test) y por tener solo 8 pacientes con melanoma en test. Por eso la cifra
que defiendo para uso clínico es la del subgrupo de cámara estándar, no la global.

**¿Cuál es el punto débil del modelo?**
El melanoma acral **lentiginoso** (ALM): sensibilidad 0,84 frente a 0,996 del nodular. El ALM
es plano y en fases precoces se parece a un nevus; el nodular es más evidente. Es justo el que más
interesa detectar pronto, así que la prioridad sería conseguir más casos de ALM.

**¿Por qué los umbrales son tan bajos (derivar con un 6 %)?**
Son probabilidades **calibradas** y la prevalencia es ~15 %. El umbral se fijó para detectar el 95 %
de los melanomas en validación: en triaje compensa derivar aunque el riesgo sea moderado. Con esos
umbrales, el 93 % de los benignos queda en "bajo" y el 95 % de los melanomas en "alto".

**¿Cómo sabes en qué se fija el modelo?**
Con un **mapa de calor CAM exacto**: como EfficientNet acaba en un promedio global seguido de una
capa lineal, el logit se descompone exactamente en la contribución de cada región de la imagen.
Lo calculo en MS4 desde el propio ONNX (sin reentrenar) y la suma del mapa reproduce la puntuación
del modelo. En la demo se ve que la evidencia se concentra en la lesión, no en el borde.

**¿Por qué no usaste el test del paper como evaluación principal?**
Tiene solo 8 pacientes con melanoma: un paciente mueve la sensibilidad ~12 puntos. Lo uso como
hold-out **una sola vez**; la cifra principal es la CV 5×3 por paciente, donde pasan los 24.

**¿Por qué agrupar por paciente?**
Las imágenes de un mismo paciente se parecen mucho; si una cae en train y otra en validación, el
modelo "reconoce" al paciente y la métrica se infla. Un paciente aporta 22 imágenes.

**¿Por qué ganó el modelo más simple?**
Regla de una desviación típica fijada antes de entrenar: un modelo más complejo solo gana si
mejora claramente. B (regularizado) y C (B2 a 288 px) no mejoraban por encima del ruido.

**¿Qué es el atajo de recorte?**
En train, el 69 % de los melanomas son imágenes recortadas a mano frente al 7 % de los nevus: un
modelo puede aprender "recortada = melanoma". Lo mitigué recortando todas las imágenes igual
(centradas en la lesión) y midiendo por subgrupos.

**¿Por qué sensibilidad como métrica principal y no exactitud?**
Es un triaje: dejar pasar un melanoma es mucho más grave que una derivación innecesaria. Con un
desbalance 1:6, la exactitud sería engañosa (decir siempre "benigno" da 85 %).

**¿Qué significa "probabilidad calibrada"?**
Que si el modelo dice 30 % para un grupo de lesiones, ~30 % de ellas son melanoma. Lo consigo
con escalado de Platt sobre predicciones *out-of-fold*, y lo verifico con un diagrama de fiabilidad.

**¿Cómo garantizas que producción hace lo mismo que el notebook?**
El preprocesado es un único módulo compartido; el notebook comprueba con `assert` que el camino
de entrenamiento y el de inferencia dan el mismo tensor; exporta imágenes de referencia con su
probabilidad, y un test de punta a punta comprueba que la API devuelve esa misma probabilidad.

**¿Por qué microservicios y no una aplicación única?**
Responsabilidades con dependencias muy distintas (OpenCV, ONNX Runtime, nginx, Firebase);
cada uno se construye, prueba y escala por separado; cambiar el modelo no toca el resto.

**¿Por qué ONNX?**
Sirve el modelo sin PyTorch (imagen más ligera, ~0,25 s en CPU) y desacopla el entrenamiento
del despliegue.

**¿Qué pasa si se cae un servicio?**
Los *healthchecks* lo detectan, Docker lo reinicia, `/api/health` lo muestra en la interfaz y
el orquestador devuelve un error claro (503). Si cae Firestore, el resultado se guarda en memoria.

**¿Es accesible?**
WCAG 2.2 AA: contraste ≥ 4,5:1 medido en ambos temas, el riesgo no depende solo del color, todo
gráfico tiene su tabla/texto equivalente, navegación por teclado, `aria-live`, modo oscuro.

**¿Por qué no usaste BCN20000 o HAM10000?**
HAM10000 no es acral y es no comercial; BCN20000 tiene licencia ambigua, sus acrales no están
desglosados por diagnóstico y ambos comparten imágenes con ISIC (riesgo de duplicados entre train
y test). Son trabajo futuro con deduplicación.

**¿Se podría usar ya en clínica?**
No. Faltan validación externa, más pacientes, autenticación y certificación como producto
sanitario. Es una prueba de concepto de triaje, con sus límites declarados.

**¿Qué harías con más tiempo?**
Más pacientes con melanoma acral (lo que más mejoraría el modelo), validación externa, clase
hematoma, segmentación con U-Net y conectores reales a TCGA/Scopus.

**¿Cómo controlas quién puede usar la aplicación, sin pagar un servidor?**
Firebase Authentication para las cuentas y licencias por tiempo en Firestore. Como en el plan gratuito
no hay Cloud Functions, la lógica de permisos está en las **reglas de seguridad**: la activación de un
código es un lote atómico que las reglas validan comprobando ambos documentos (`getAfter`) y la hora
del servidor, así que no se puede falsificar, reutilizar ni alargar una licencia. Además, el
orquestador verifica el token de cada petición y la licencia antes de analizar. Lo demuestran 9 tests
de seguridad contra los emuladores de Firebase.
