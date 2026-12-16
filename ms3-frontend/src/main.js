// MS3 · Acralis: frontend clínico con cuentas de Firebase y licencias.
import "@fontsource-variable/fraunces";
import "@fontsource-variable/public-sans";
import "./styles.css";
import { onAuthStateChanged } from "firebase/auth";
import { loadSession, state } from "./data.js";
import { CONFIGURED, auth, authMessage } from "./firebase.js";
import { h, icon } from "./ui.js";
import { renderAuth, renderOnboarding } from "./views/auth.js";
import { applyTheme, renderShell } from "./views/shell.js";

const root = document.getElementById("app");
applyTheme(localStorage.getItem("acralis-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

function fatal(title, text) {
  root.replaceChildren(h("main", { class: "fatal", id: "main" },
    h("div", { class: "callout callout-error", role: "alert" }, icon("alert"),
      h("div", {}, h("h1", { class: "callout-title" }, title), h("p", {}, text)))));
}

if (!CONFIGURED) {
  fatal("Falta la configuración de Firebase",
    "Añade VITE_FIREBASE_API_KEY y VITE_FIREBASE_APP_ID al fichero .env de la raíz del proyecto (ver .env.example) y reconstruye el frontend.");
} else {
  root.replaceChildren(h("p", { class: "loading-line boot" }, "Cargando…"));
  onAuthStateChanged(auth, async (user) => {
    if (!user) { window.onhashchange = null; return renderAuth(root); }
    try {
      await loadSession(user);
    } catch (err) {
      return fatal("No se ha podido cargar tu cuenta", authMessage(err));
    }
    if (state.profile?.theme) applyTheme(state.profile.theme);
    if (!state.profile) return renderOnboarding(root, () => renderShell(root));
    await renderShell(root);
  });
}
