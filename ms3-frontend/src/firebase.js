// Firebase (plan gratuito Spark): Authentication (email y contraseña) + Firestore.
// La configuración web es PÚBLICA (identifica el proyecto; la seguridad la dan las reglas de
// Firestore). Se lee de variables VITE_* en el build. Con VITE_USE_EMULATORS=true usa los
// emuladores locales (desarrollo y tests), nunca el proyecto real.
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const env = import.meta.env;
export const USE_EMULATORS = env.VITE_USE_EMULATORS === "true";
export const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || (USE_EMULATORS ? "demo-api-key" : ""),
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "acralisispodoscan.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "acralisispodoscan",
  appId: env.VITE_FIREBASE_APP_ID || (USE_EMULATORS ? "demo-app-id" : ""),
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
};
export const CONFIGURED = Boolean(config.apiKey && config.appId);

export const app = CONFIGURED ? initializeApp(config) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

if (app && USE_EMULATORS) {
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
}
if (auth) auth.languageCode = "es";

/** Mensajes de error de Firebase Auth en lenguaje claro. */
export function authMessage(err) {
  const code = err?.code || "";
  return ({
    "auth/invalid-credential": "El correo o la contraseña no son correctos.",
    "auth/invalid-email": "El correo electrónico no tiene un formato válido.",
    "auth/user-disabled": "Esta cuenta está desactivada. Contacta con el administrador.",
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo. Inicia sesión.",
    "auth/weak-password": "La contraseña debe tener al menos 8 caracteres.",
    "auth/too-many-requests": "Demasiados intentos. Espera unos minutos y vuelve a probar.",
    "auth/network-request-failed": "Sin conexión con Firebase. Revisa tu conexión a internet.",
    "auth/missing-password": "Escribe tu contraseña.",
    "permission-denied": "No tienes permiso para esta acción.",
  })[code] || err?.message || "Algo no ha funcionado. Inténtalo de nuevo.";
}
