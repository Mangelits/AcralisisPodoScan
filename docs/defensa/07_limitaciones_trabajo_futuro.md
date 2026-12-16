# 07 · Limitaciones y trabajo futuro

## Limitaciones

| Limitación | Impacto | Cómo se ha tratado |
|---|---|---|
| **24 pacientes con melanoma** | Intervalos de confianza anchos; el test del paper (8 pacientes) es muy ruidoso | CV repetida por paciente; IC95 por bootstrap de pacientes; se informa la incertidumbre |
| **Melanoma lentiginoso (ALM) peor detectado** | Sensibilidad 0,84 frente a 0,996 del nodular; el ALM es el subtipo acral más frecuente | Declarado; prioridad de datos: más casos de ALM, sobre todo en fase precoz |
| Entrenado con un único país | Fuera del dominio la AUC se mantiene (0,90) pero la especificidad cae a 0,77 y la calibración se desplaza | **Validación externa hecha** (1.151 imágenes ISIC de otros países); en un centro nuevo habría que recalibrar los umbrales |
| Atajo de recorte residual | La CV global sobrestima; el subgrupo estándar rinde menos | `lesion_crop` + métricas por subgrupo; se reporta la cifra del subgrupo estándar |
| Solo dermatoscopia | Fotos de móvil sin dermatoscopio fuera de distribución | Guía de captura en la interfaz; limitación en la model card |
| Sin clase hematoma/traumatismo ni subungueal | El modelo no distingue trauma de melanoma | Modelo binario; declarado |
| Marcadores genómicos estáticos | No se consulta TCGA/Scopus en vivo | Datos curados de la literatura con aviso y referencias |
| Sin autenticación ni roles | No apto para uso real con pacientes | Fuera del alcance de la entrega; reglas de Firebase preparadas |
| Despliegue solo local | Cloud Run requiere plan Blaze de pago | Todo reproducible con Docker + emuladores |
| No es un producto sanitario certificado | No puede usarse para decisiones clínicas reales | Avisos permanentes "no diagnostica" |

## Trabajo futuro (por prioridad)

1. **Más pacientes con melanoma acral, sobre todo ALM precoz** (el subtipo peor detectado): BCN20000 (resolver licencia y duplicados), consulta
   filtrada del ISIC Archive, colaboración con centros clínicos.
2. **Recalibración por centro** y validación prospectiva antes de cualquier uso clínico (la validación externa retrospectiva ya está hecha: AUC 0,90).
3. Clase **hematoma/traumatismo** y lesiones **subungueales** (dataset propio).
4. **Segmentación** (U-Net) en lugar del recorte por Otsu; mapas de atención (Grad-CAM) explicativos.
5. Conectores reales con **TCGA/GDC** y **Scopus** en MS1.
6. **Autenticación** (Firebase Auth) con roles podólogo/oncólogo y reglas de acceso por profesional.
7. Despliegue en la nube (Cloud Run + Firebase Hosting) y CI con los tests de punta a punta.
8. Registro longitudinal con imágenes alineadas y **tasa de crecimiento** de la lesión.
