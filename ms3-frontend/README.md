# MS3 · Frontend

Interfaz clínica accesible (WCAG 2.2 AA) en **Vite + JavaScript** sin framework. En Docker se
sirve como estáticos con **nginx** (sin root), que además hace de proxy de `/api` hacia el
orquestador: mismo origen, sin CORS.

## Funcionalidad

Interfaz de **AcralisisPodoScan** organizada en secciones con rutas por hash (`#/inicio`,
`#/analisis`, `#/historial`, `#/modelo`, `#/perfil`). Sistema de diseño en `src/styles.css`
(tokens de color, tipografía, espaciado, radios, sombras y movimiento), iconos de línea en
`src/icons.js`, navegación, avisos y animaciones en `src/ui.js`.

- **Perfiles profesionales locales** (`src/profiles.js`): nombre, rol, centro, nº de colegiado,
  localización habitual y tema. Se guardan solo en `localStorage`; no son cuentas, no controlan el
  acceso y no se envían al servidor. Se usan para el saludo, el formulario y la cabecera del informe.
- **Estados diferenciados:** skeletons de carga, vacío (borde discontinuo) y error (borde rojo + icono + reintentar).

- **Nuevo análisis:** código de paciente seudonimizado, localización, subida por clic o arrastre
  con vista previa y guía de captura.
- **Resultado:** nivel de riesgo con icono + texto + color (nunca solo color), probabilidad
  calibrada, barra con los umbrales del modelo y **la misma información en tabla**, avisos de
  calidad de imagen, región analizada, paquete de derivación con marcadores genómicos e informe
  imprimible.
- **Historial** filtrable por paciente, con **evolución longitudinal** (gráfico + resumen textual).
- **Sobre el modelo:** versión, métricas de validación cruzada y hold-out con IC95, limitaciones.
  Avisa si el modelo cargado es de prueba.
- Estado del sistema en vivo (`/api/health`).

## Accesibilidad

Landmarks semánticos y enlace para saltar al contenido · etiquetas en todos los campos ·
regiones `aria-live` para el estado y los resultados · errores con `role="alert"` · foco
visible · objetivos táctiles ≥ 44 px · modo oscuro y claro (respeta `prefers-color-scheme`) ·
`prefers-reduced-motion` · contraste ≥ 4,5:1 medido en ambos temas · estilos de impresión.

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:5174 · /api → http://localhost:8000 (orquestador en Docker)
# Sin backend: http://localhost:5174/?demo (respuestas simuladas)
```

En Docker (`docker compose up --build`) queda en http://localhost:5173.
