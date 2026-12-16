// Acceso: iniciar sesión, crear cuenta, recuperar contraseña y completar el perfil profesional.
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { createProfile } from "../data.js";
import { auth, authMessage, USE_EMULATORS } from "../firebase.js";
import { ROLES, SITES, field, h, select, svg } from "../ui.js";

// Motivo: el patrón paralelo de la cresta (signo dermatoscópico del melanoma acral) visto en el
// campo circular de un dermatoscopio. Decorativo.
function ridgeLens() {
  const lines = Array.from({ length: 15 }, (_, i) => {
    const y = 18 + i * 11;
    return `<path d="M-10 ${y} C 50 ${y - 7}, 110 ${y + 7}, 170 ${y - 3} S 260 ${y + 5}, 300 ${y}"/>`;
  }).join("");
  return svg(`<svg class="ridge-lens" viewBox="0 0 200 200" aria-hidden="true">
    <defs><clipPath id="lens-clip"><circle cx="100" cy="100" r="84"/></clipPath></defs>
    <circle class="rl-field" cx="100" cy="100" r="84"/>
    <g class="rl-ridges" clip-path="url(#lens-clip)">${lines}</g>
    <circle class="rl-rim" cx="100" cy="100" r="88"/>
    <circle class="rl-rim-inner" cx="100" cy="100" r="84"/>
  </svg>`);
}

function brandPanel() {
  return h("aside", { class: "auth-brand", "aria-label": "Acralis" },
    h("p", { class: "brand-word" }, "Acralis"),
    ridgeLens(),
    h("div", { class: "auth-brand-copy" },
      h("h1", {}, "Triaje del melanoma acral en la consulta de podología."),
      h("p", {}, "Sube la imagen dermatoscópica de una lesión de la planta, la palma o la uña y obtén en segundos una valoración del riesgo, dónde se fija el modelo y, si procede, el paquete de derivación."),
      h("p", { class: "auth-note" }, "Herramienta de apoyo. No diagnostica.")));
}

function passwordField(id, label, autocomplete) {
  const input = h("input", { type: "password", name: "password", required: true, minlength: "8", autocomplete });
  const toggle = h("button", { type: "button", class: "pw-toggle", "aria-pressed": "false", "aria-controls": id,
    onclick: (e) => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      e.currentTarget.setAttribute("aria-pressed", String(show));
      e.currentTarget.textContent = show ? "Ocultar" : "Mostrar";
    } }, "Mostrar");
  const f = field(id, label, input);
  f.append(toggle);
  f.classList.add("field-password");
  return f;
}

export function renderAuth(root, mode = "login") {
  const error = h("p", { class: "form-error", role: "alert", hidden: true });
  const info = h("p", { class: "form-info", role: "status", hidden: true });
  const show = (el, msg) => { el.textContent = msg; el.hidden = !msg; };

  const isLogin = mode === "login";
  const email = h("input", { type: "email", name: "email", required: true, autocomplete: "email", inputmode: "email" });
  const form = h("form", { class: "auth-form", novalidate: true },
    field("auth-email", "Correo electrónico", email),
    passwordField("auth-password", "Contraseña", isLogin ? "current-password" : "new-password"),
    !isLogin ? h("p", { class: "help" }, "Mínimo 8 caracteres. Tras crear la cuenta completarás tu perfil profesional.") : null,
    error, info,
    h("button", { class: "btn btn-primary btn-block", type: "submit" }, isLogin ? "Iniciar sesión" : "Crear cuenta"),
    isLogin ? h("button", { class: "btn btn-link", type: "button", onclick: async () => {
      show(error, ""); show(info, "");
      if (!email.value) return show(error, "Escribe tu correo y pulsa de nuevo para recibir el enlace.");
      try {
        await sendPasswordResetEmail(auth, email.value.trim());
        show(info, "Te hemos enviado un correo para restablecer la contraseña.");
      } catch (e) { show(error, authMessage(e)); }
    } }, "He olvidado la contraseña") : null);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    show(error, ""); show(info, "");
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    const pwd = form.elements.password.value;
    try {
      if (isLogin) await signInWithEmailAndPassword(auth, email.value.trim(), pwd);
      else {
        if (pwd.length < 8) throw { code: "auth/weak-password" };
        await createUserWithEmailAndPassword(auth, email.value.trim(), pwd);
      }
    } catch (err) {
      show(error, authMessage(err));
      btn.disabled = false;
    }
  });

  const tabs = h("div", { class: "auth-switch", role: "group", "aria-label": "Acceso" },
    h("button", { type: "button", class: "switch-btn", "aria-pressed": String(isLogin), onclick: () => renderAuth(root, "login") }, "Iniciar sesión"),
    h("button", { type: "button", class: "switch-btn", "aria-pressed": String(!isLogin), onclick: () => renderAuth(root, "register") }, "Crear cuenta"));

  root.replaceChildren(h("div", { class: "auth-layout" },
    brandPanel(),
    h("main", { class: "auth-main", id: "main" },
      h("div", { class: "auth-card" },
        h("h2", { class: "auth-title", tabindex: "-1" }, isLogin ? "Accede a tu consulta" : "Crea tu cuenta profesional"),
        tabs, form,
        USE_EMULATORS ? h("p", { class: "dev-note" }, "Modo desarrollo: Firebase en emuladores locales.") : null))));
  root.querySelector(".auth-title").focus();
}

/** Primer acceso: datos profesionales del colegiado (se guardan en su perfil de Firestore). */
export function profileFields(p = {}) {
  return [
    field("pf-name", "Nombre y apellidos", h("input", { name: "displayName", required: true, minlength: "2", maxlength: "80", autocomplete: "name", value: p.displayName || "" })),
    h("div", { class: "field-grid" },
      field("pf-role", "Profesión", select("role", ROLES, p.role || "podologia")),
      field("pf-number", "Número de colegiado", h("input", { name: "colegiadoNumber", maxlength: "30", autocomplete: "off", value: p.colegiadoNumber || "" }))),
    h("div", { class: "field-grid" },
      field("pf-colegio", "Colegio profesional", h("input", { name: "colegio", maxlength: "80", value: p.colegio || "" }), "Por ejemplo, Colegio de Podólogos de Madrid."),
      field("pf-center", "Centro de trabajo", h("input", { name: "center", maxlength: "80", autocomplete: "organization", value: p.center || "" }))),
    field("pf-site", "Localización que analizas con más frecuencia", select("defaultSite", SITES, p.defaultSite || "planta")),
  ];
}

export function readProfileForm(form) {
  const f = form.elements;
  return {
    displayName: f.displayName.value.trim(), role: f.role.value, colegiadoNumber: f.colegiadoNumber.value.trim(),
    colegio: f.colegio.value.trim(), center: f.center.value.trim(), defaultSite: f.defaultSite.value,
    theme: document.documentElement.dataset.theme || "light",
  };
}

export function renderOnboarding(root, onDone) {
  const error = h("p", { class: "form-error", role: "alert", hidden: true });
  const form = h("form", { class: "auth-form", novalidate: true }, profileFields(), error,
    h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Guardar perfil y entrar"),
    h("button", { class: "btn btn-link", type: "button", onclick: () => signOut(auth) }, "Cerrar sesión"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = readProfileForm(form);
    if (data.displayName.length < 2) { error.textContent = "Escribe tu nombre y apellidos."; error.hidden = false; return; }
    form.querySelector("button[type=submit]").disabled = true;
    try { await createProfile(data); onDone(); }
    catch (err) { error.textContent = authMessage(err); error.hidden = false; form.querySelector("button[type=submit]").disabled = false; }
  });
  root.replaceChildren(h("div", { class: "auth-layout" }, brandPanel(),
    h("main", { class: "auth-main", id: "main" }, h("div", { class: "auth-card auth-card-wide" },
      h("h2", { class: "auth-title", tabindex: "-1" }, "Completa tu perfil profesional"),
      h("p", { class: "muted" }, `Has entrado como ${auth.currentUser?.email}. Estos datos aparecen en tus informes y solo los ves tú y el administrador.`),
      form))));
  root.querySelector(".auth-title").focus();
}
