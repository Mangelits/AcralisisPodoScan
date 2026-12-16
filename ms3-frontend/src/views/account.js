// Mi cuenta: perfil profesional, licencia (estado y activación) y preferencias.
import { activateLicense, state, updateProfile } from "../data.js";
import { authMessage } from "../firebase.js";
import { h, icon, toast } from "../ui.js";
import { profileFields, readProfileForm } from "./auth.js";
import { ctx, refreshLicense } from "./shell.js";

function licenseSummary() {
  const l = ctx.license;
  if (l.state === "active") {
    return h("dl", { class: "meta-list" },
      h("div", {}, h("dt", {}, "Estado"), h("dd", {}, h("span", { class: "lic-chip lic-active" }, "Activa"))),
      h("div", {}, h("dt", {}, "Código"), h("dd", {}, h("code", {}, l.code))),
      h("div", {}, h("dt", {}, "Caduca"), h("dd", {}, `${l.expires.toLocaleDateString("es-ES", { dateStyle: "long" })} (quedan ${l.daysLeft} días)`)));
  }
  const text = { none: "No tienes ninguna licencia activa.", expired: `Tu licencia ${l.code} caducó el ${l.expires?.toLocaleDateString("es-ES")}.`,
                 revoked: `Tu licencia ${l.code} ha sido revocada.` }[l.state];
  return h("p", {}, text, " Pide un código al administrador y actívalo aquí.");
}

export function renderAccount(main) {
  const p = state.profile;
  const profErr = h("p", { class: "form-error", role: "alert", hidden: true });
  const profileForm = h("form", { class: "stack-form", novalidate: true }, profileFields(p), profErr,
    h("button", { class: "btn btn-primary", type: "submit" }, "Guardar cambios"));
  profileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    profErr.hidden = true;
    const data = readProfileForm(profileForm);
    if (data.displayName.length < 2) { profErr.textContent = "Escribe tu nombre y apellidos."; profErr.hidden = false; return; }
    try { await updateProfile(data); toast("Perfil guardado"); await refreshLicense(); }
    catch (err) { profErr.textContent = authMessage(err); profErr.hidden = false; }
  });

  const licErr = h("p", { class: "form-error", role: "alert", hidden: true });
  const codeInput = h("input", { id: "lic-code", name: "code", autocomplete: "off", spellcheck: "false", placeholder: "ACR-XXXX-XXXX-XXXX", class: "code-input" });
  const licForm = h("form", { class: "inline-form", novalidate: true },
    h("label", { for: "lic-code" }, "Código de licencia"), codeInput,
    h("button", { class: "btn btn-primary", type: "submit" }, icon("key"), "Activar licencia"));
  const summary = h("div", {}, licenseSummary());
  licForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    licErr.hidden = true;
    try {
      await activateLicense(codeInput.value);
      await refreshLicense();
      summary.replaceChildren(licenseSummary());
      codeInput.value = "";
      toast("Licencia activada");
    } catch (err) { licErr.textContent = err.code ? authMessage(err) : err.message; licErr.hidden = false; }
  });

  main.replaceChildren(
    h("div", { class: "page-head" }, h("h1", { tabindex: "-1" }, "Mi cuenta"),
      h("p", { class: "lede" }, `Sesión iniciada como ${state.user.email}.`)),
    h("div", { class: "account-layout" },
      h("section", { class: "panel", "aria-labelledby": "lic-title" },
        h("h2", { id: "lic-title" }, "Licencia"), summary, licForm, licErr,
        h("p", { class: "help" }, "Cada licencia da acceso al análisis durante el tiempo indicado al emitirla. Al activar un código nuevo, sustituye al anterior.")),
      h("section", { class: "panel", "aria-labelledby": "prof-title" },
        h("h2", { id: "prof-title" }, "Perfil profesional"),
        h("p", { class: "muted" }, "Aparece en la cabecera de tus informes impresos."),
        profileForm)));
}
