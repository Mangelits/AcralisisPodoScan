# MS3 · Frontend

Aplicación web clínica en **Vite + JavaScript** (sin framework) con **Firebase** (Authentication +
Firestore). En Docker se sirve con **nginx** sin root, que además reenvía `/api` al orquestador.

## Pantallas

| Ruta | Quién | Contenido |
|---|---|---|
| Acceso | todos | Iniciar sesión, crear cuenta, recuperar contraseña; después, perfil profesional |
| `#/panel` | colegiado | Saludo, estado de la licencia, acceso al análisis, resumen de 30 días, análisis recientes |
| `#/analizar` | con licencia | Código de paciente, localización, imagen y **el informe**: la lente dermatoscópica con el anillo de probabilidad y los umbrales, el mapa de calor (CAM), el paquete de derivación |
| `#/historial` | colegiado | Su historial (Firestore, privado), filtro por paciente con gráfico de evolución, informe y borrado |
| `#/cuenta` | colegiado | Licencia (estado y activación de un código) y perfil profesional |
| `#/admin` | administrador | Emitir licencias (30/90/180/365 días), revocar, restablecer, eliminar; lista de colegiados |
| `#/modelo` | colegiado | Versión, métricas con IC95 y límites del modelo |

## Diseño

"Clínico luminoso": papel frío `#F5F7F9`, tinta azul `#10253F`, coral `#C8283E` reservado al riesgo
alto y a los errores; **Fraunces** para títulos y la cifra del informe, **Public Sans** para la
interfaz (ambas autoalojadas). El motivo gráfico es el **patrón paralelo de la cresta** (signo
dermatoscópico del melanoma acral) dentro del campo circular de un dermatoscopio. Tema claro y
oscuro, contraste ≥ 4,5:1 medido en ambos, riesgo con icono + texto + color, foco visible,
`aria-live` en resultados y estado, objetivos ≥ 44 px, `prefers-reduced-motion`, impresión del informe.

## Desarrollo

```bash
npm install
npm run dev   # http://localhost:5174 · /api → orquestador en http://localhost:8000
```

`.env.development.local` con `VITE_USE_EMULATORS=true` conecta con los emuladores de Firebase
(`docker-compose.emulators.yml`). Sin esa línea usa el proyecto real con la configuración de
`VITE_FIREBASE_*`.
