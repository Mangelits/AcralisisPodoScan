# 11 · Validación externa del v4 y experimento v5

Protocolos fijados **antes** de ejecutar: [`../validacion_externa.md`](../validacion_externa.md) y
[`../modelo_v5.md`](../modelo_v5.md). Notebooks: `05_external_validation_v4.ipynb` y
`06_pretrain_isic_v5.ipynb` (Kaggle). Resultados brutos en [`resultados/`](resultados/).

## Validación externa del modelo v4 (congelado)

**Datos:** 1.151 imágenes dermatoscópicas acrales del ISIC Archive **fuera de DERM12345**
(451 melanomas, 700 benignos, 96 lesiones de melanoma) de otros centros y países: Hospital Clínic de
Barcelona (559), MILK study team (437), anónimas (119), Memorial Sloan Kettering (15), Sídney (12),
Viena (4). Modelo, calibración y umbrales **sin tocar**.

El resultado es **reproducible**: el notebook 05 y el 06 (que repite la evaluación del v4) dan
cifras idénticas.

| Métrica | CV interna (896) | Hold-out del paper | **Externa** |
|---|---|---|---|
| AUC | 0,984 | 0,915 | **0,903** (IC95 0,866–0,931) |
| Sensibilidad (umbral de derivación) | 0,926 | 0,821 | **0,851** (IC95 0,791–0,898) |
| Especificidad (umbral de derivación) | 0,950 | 0,967 | **0,767** (IC95 0,711–0,820) |
| VPP / VPN | 0,77 / 0,99 | 0,82 / 0,97 | 0,70 / 0,89 |
| Brier | 0,031 | — | 0,141 |
| Lesiones de melanoma detectadas | 23/24 pacientes | 6/8 pacientes | **72/96 lesiones** |

Con el umbral de riesgo alto: sensibilidad 0,774 · especificidad 0,860.

| Subgrupo | n (melanomas) | AUC | Sens. | Esp. |
|---|---|---|---|---|
| Palmas y plantas | 623 (368) | 0,891 | 0,894 | 0,651 |
| Acral sin precisar ("acral NOS") | 528 (83) | 0,865 | **0,663** | 0,834 |
| Hospital Clínic de Barcelona | 559 (348) | 0,882 | 0,894 | 0,621 |
| MILK study team | 437 (38) | 0,878 | **0,605** | 0,857 |
| Anónimas | 119 (58) | 0,823 | 0,793 | 0,639 |

**Explicabilidad (CAM) en los 450 melanomas:** el máximo del mapa cae dentro de la lesión en el
**92 %** (*pointing game*) y el 84 % de la evidencia hacia melanoma queda dentro de la caja de la
lesión, que ocupa el 70 % del recorte.

### Lectura

- **La capacidad de discriminar se mantiene fuera del dominio:** AUC 0,903, prácticamente igual
  que en el hold-out del paper (0,915). Es la evidencia más fuerte de que el modelo no aprendió un
  atajo propio de DERM12345.
- **Lo que no se traslada son los umbrales y la calibración:** la especificidad cae a 0,77 y el
  diagrama de fiabilidad muestra que el modelo **subestima** la probabilidad (prevalencia externa
  39 % frente al 15 % interno, otras cámaras). Un despliegue en otro centro necesitaría
  **recalibrar** (Platt con datos locales) antes de fijar umbrales.
- **Punto débil fuera del dominio: lesiones "acral NOS" y la colección MILK** (sensibilidad ~0,6).
  En los ejemplos no detectados el CAM se reparte por el borde del recorte en vez de por la lesión:
  son lesiones planas, poco pigmentadas, del tipo lentiginoso, que ya era el subtipo más difícil
  dentro de DERM12345.
- Matices del conjunto externo: incluye 21 imágenes de **metástasis cutáneas** de melanoma y 8
  **lentigos** como benignos; solo 49 imágenes tienen `patient_id`, así que el IC95 agrupa
  sobre todo por lesión y puede ser algo optimista.

## Experimento v5: preentreno con el ISIC no acral

**Hipótesis:** preentrenar con todos los melanomas y nevus del ISIC (no acrales) antes del ajuste
fino acral mejora la validez externa. **Único cambio:** la inicialización (ImageNet → preentreno
ISIC); el ajuste fino es idéntico al del v4 (mismos folds y semillas → comparación pareada).

**Limpieza del preentreno:** 58.245 → **25.048 imágenes** (8.359 melanomas). Fuera DERM12345,
fuera todo lo acral, fuera pacientes compartidos, diagnóstico coherente, resolución ≥ 300 px,
muestreo 2 nevus : 1 melanoma, y **dHash** para quitar 1.056 casi duplicados de imágenes de
DERM acral o del conjunto externo (fuga) y 1.550 duplicados internos. AUC de validación del
preentreno (piel general): 0,947.

### Regla de decisión (fijada de antemano)

| Condición | Resultado | |
|---|---|---|
| 1 · AUC externa mayor con IC95 de la diferencia pareada sin el 0 | 0,903 → 0,916 (+0,013), IC95 **[−0,001; +0,029]** | ❌ |
| 2 · AUC interna (media por fold) no peor que 1 error estándar | 0,980 → 0,978 (−0,002; ES 0,005) | ✅ |
| 3 · Sensibilidad interna no baja más de 2 puntos | 0,926 → 0,902 (**−2,45 pt**) | ❌ |

**Decisión: se mantiene el v4 en producción.** El v5 queda documentado como experimento.

### Lo que sí aporta el v5 (tendencia, no significativa)

| Externa | v4 | v5 |
|---|---|---|
| AUC | 0,903 | 0,916 |
| Sensibilidad / especificidad (umbral de derivación) | 0,851 / 0,767 | 0,854 / 0,794 |
| Brier | 0,141 | 0,119 |
| Lesiones detectadas | 72/96 | 70/96 |
| AUC acral NOS · palmas/plantas | 0,865 · 0,891 | 0,883 · 0,898 |

Mejora la AUC externa en todos los subgrupos grandes y la calibración, a igual sensibilidad. Pero
la sensibilidad interna cae (por repetición: −5,1, +0,7 y −2,9 pt; con 24 pacientes es ruido en
buena parte, pero la regla se respeta).

### Dos advertencias

1. **Fallo en los umbrales del v5:** el notebook 06 calcula `T_HIGH = max(umbral_esp, T_REFERRAL)`.
   Como el v5 separa mejor, su umbral de especificidad ≥ 0,95 quedó **por debajo** del de
   derivación y ambos coinciden (0,085): el v5 no tendría nivel intermedio ("Requiere revisión").
   No afecta a la decisión, pero habría que corregirlo antes de adoptar cualquier modelo futuro
   (por ejemplo, fijar el umbral alto por especificidad entre los puntos por encima del de derivación).
2. **La mejora externa del v5 no es del todo "externa":** el preentreno incluye imágenes **no
   acrales de los mismos centros** que el conjunto externo (Hospital Clínic, MILK). Parte de la
   ganancia puede ser familiaridad con esos centros y sus cámaras, no conocimiento acral. La
   validación externa del **v4** sí es limpia: el v4 solo vio imágenes de Turquía.

## Conclusión para la memoria y la defensa

- El **v4 generaliza**: AUC 0,90 en 1.151 imágenes de otros países, sin ajustar nada.
- Fuera del dominio **hay que recalibrar** los umbrales; la especificidad es la que más cae.
- Más datos generales (v5) dan una mejora pequeña y no concluyente: lo que falta siguen siendo
  **más pacientes con melanoma acral**, sobre todo lentiginoso.
