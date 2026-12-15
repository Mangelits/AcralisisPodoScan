# 06 · Frontend y accesibilidad

Código: `ms3-frontend/` (Vite + JavaScript sin framework; nginx en producción).

## Funcionalidad

| Vista | Contenido |
|---|---|
| Cabecera | Estado del sistema en vivo y versión del modelo; cambio de tema claro/oscuro |
| Aviso permanente | "Herramienta de apoyo al triaje. No diagnostica." |
| Nuevo análisis | Código de paciente (seudónimo), localización (planta, palma, uña, otra), subida por clic o arrastre con vista previa, **guía de captura**, botón Limpiar |
| Resultado | Nivel de riesgo (icono + texto + color), probabilidad calibrada, derivación sí/no, barra con los dos umbrales **y la misma información en tabla**, avisos de calidad de imagen, región analizada, datos del análisis, **paquete de derivación** con marcadores genómicos, informe imprimible |
| **¿Dónde se fija el modelo?** | **Mapa de calor (CAM)** superpuesto a la región analizada, con botón para mostrarlo/ocultarlo, leyenda, **resumen textual** ("la evidencia se concentra en la zona central, 28 %") y **tabla de reparto por zonas** 3×3 como alternativa al color |
| Historial | Tabla filtrable por paciente; con filtro, **gráfico de evolución** de la probabilidad en el tiempo y resumen textual del cambio |
| Sobre el modelo | Versión, arquitectura, datos, métricas de CV y hold-out con IC95, limitaciones; aviso si el modelo es de prueba |
| Modo demo | `?demo`: respuestas simuladas, señalizado con un banner (para desarrollo y como plan B en la demo) |

## Accesibilidad (WCAG 2.2 AA)

| Criterio | Implementación |
|---|---|
| 1.4.1 Uso del color | El riesgo se comunica con **forma del icono + texto + color** (círculo ✓ / triángulo ! / octógono !) |
| 1.4.3 Contraste | Paleta diseñada y **medida en la página real**: todo el texto ≥ 4,5:1 en modo claro y oscuro |
| 1.1.1 Contenido no textual | Gráficos con alternativa textual: barra de probabilidad → tabla; evolución → resumen escrito |
| 1.3.1 Información y relaciones | Landmarks (`header`, `main`, `section`), encabezados jerárquicos, tablas con `caption` y `scope` |
| 2.1.1 Teclado | Todo operable con teclado; la zona de subida es un `label` del `input` de fichero |
| 2.4.1 Saltar bloques | Enlace "Saltar al contenido principal" |
| 2.4.7 Foco visible | Contorno de foco de 3 px de alto contraste |
| 2.5.8 Tamaño del objetivo | Botones y controles ≥ 44 px |
| 3.3.1 / 3.3.2 Errores y etiquetas | Etiquetas en todos los campos, ayudas, errores con `role="alert"` y mensajes en lenguaje claro |
| 4.1.3 Mensajes de estado | `aria-live` en el estado del sistema y en el resultado; `aria-busy` durante el análisis |
| Movimiento | Respeta `prefers-reduced-motion` |
| Tema | Modo oscuro por defecto (uso con poca luz) y claro; respeta `prefers-color-scheme` |
| Impresión | Hoja de estilos de impresión: el informe se imprime limpio |

Requisito del README original cumplido: *"cada gráfico tiene una estructura de datos subyacente
legible sin ambigüedad"* → la barra y el gráfico de evolución tienen su tabla o texto equivalente.
