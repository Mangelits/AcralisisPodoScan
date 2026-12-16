# Cuentas, licencias y seguridad con Firebase

Proyecto: **AcralisisPodoScan** (`acralisispodoscan`), plan **Spark (gratuito)**.
Servicios usados: **Authentication** (correo y contraseña) y **Cloud Firestore** (base de datos
`(default)` en `europe-southwest1`, Madrid). Nada más: **sin Cloud Functions ni Cloud Storage**,
que en proyectos nuevos exigen el plan de pago Blaze.

## Roles

| Rol | Qué puede hacer |
|---|---|
| **Colegiado** | Crear su cuenta y su perfil (nombre, profesión, nº de colegiado, colegio, centro). Activar un código de licencia. Con licencia vigente: analizar imágenes. Ver y borrar **solo** su historial. |
| **Administrador** | Todo lo anterior + emitir licencias (30, 90, 180 o 365 días), revocarlas, restablecerlas, eliminar las no usadas y ver la lista de colegiados con el estado de su licencia. |

Un usuario es administrador si existe el documento `admins/{uid}`. **Solo se crea desde la consola
de Firebase** (las reglas impiden crearlo desde la aplicación).

## Modelo de datos (Firestore)

```
admins/{uid}                         { email }                     ← solo desde la consola
users/{uid}                          { displayName, role, colegiadoNumber, colegio, center,
                                       defaultSite, theme, email, createdAt, updatedAt,
                                       license: { code, days, activatedAt } | null }
users/{uid}/analyses/{id}            informe completo de cada análisis (createdAt, result, …)
licenses/{code}                      { days, status: available|active|revoked, note,
                                       createdAt, createdBy, usedBy, usedByEmail, activatedAt }
```

Códigos de licencia: `ACR-XXXX-XXXX-XXXX`, 12 caracteres aleatorios (`crypto.getRandomValues`)
de un alfabeto sin caracteres ambiguos (sin 0/O ni 1/I).

## Cómo se garantiza la seguridad sin servidor propio de licencias

Toda la lógica de permisos está en las **reglas de Firestore** (`infra/firebase/firestore.rules`),
que se aplican en los servidores de Google a cada lectura y escritura:

- Cada colegiado solo lee y escribe su propio perfil y sus análisis.
- Al crear la cuenta, el perfil **no** puede traer licencia.
- **Activación atómica:** la licencia pasa de `available` a `active` a nombre del usuario y su perfil
  apunta a ella **en el mismo lote**. Cada regla comprueba el otro documento tal como quedará
  (`getAfter`) y que ambas fechas sean la hora del servidor (`request.time`). Así no se puede:
  inventar una licencia, reutilizar un código, alargar la duración ni adelantar la fecha.
- Guardar un análisis exige **licencia vigente** (activa, no revocada y dentro de plazo).
- Solo un administrador puede crear, listar, revocar o borrar licencias y listar usuarios.

El **orquestador** comprueba lo mismo antes de analizar: verifica el **token de Firebase** con las
claves públicas de Google y lee el perfil y la licencia de Firestore **con el token del propio
usuario** (API REST), de modo que le aplican las mismas reglas. No necesita ninguna cuenta de
servicio ni clave secreta (`orquestador/app/auth.py`).

## Desarrollo y tests: emuladores

```powershell
docker compose -f docker-compose.yml -f docker-compose.emulators.yml up -d --build
pytest tests -v
```

Auth y Firestore corren en local con las mismas reglas; el proyecto real no se toca.
`tests/test_auth_licencias.py` comprueba, contra el emulador: acceso sin sesión, privacidad del
perfil, que un colegiado no puede asignarse ni alargar una licencia ni crear o listar licencias,
la activación atómica y no reutilizable, la revocación, la caducidad y que solo con licencia se
pueden guardar análisis.

## Puesta en marcha con el Firebase real

1. Copia `.env.example` a `.env` y rellena `VITE_FIREBASE_API_KEY` (Firebase console →
   Configuración del proyecto → Tus apps → acralis-web).
2. `docker compose up -d --build` y abre http://localhost:5173.
3. Crea tu cuenta y tu perfil en la aplicación.
4. Hazte administrador: Firebase console → Authentication → copia tu *UID* → Firestore → Iniciar
   colección `admins` → ID del documento = tu UID → campo `email` (texto) → Guardar.
5. Recarga la aplicación: aparece **Administración**. Emite una licencia y actívala en «Mi cuenta».

Si se modifican las reglas, se publican pegando `infra/firebase/firestore.rules` en
Firestore → Reglas → Publicar.

## Límites del plan gratuito (holgados para este uso)

Firestore: 50.000 lecturas, 20.000 escrituras y 1 GiB almacenados al día/total; Authentication:
sin límite práctico para correo y contraseña. Cada análisis guardado ocupa ~100–150 KB (incluye
la miniatura de la región analizada), es decir, unos 7.000 análisis por GiB.
