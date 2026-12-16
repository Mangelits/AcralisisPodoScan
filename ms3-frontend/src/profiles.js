// Perfiles profesionales locales (solo en este navegador, localStorage).
// No son cuentas ni controlan el acceso: no se envían al servidor ni se mezclan con los análisis.
// Personalizan la interfaz: saludo, localización por defecto, tema y cabecera del informe impreso.
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { toast, goTo } from "./ui.js";

const KEY = "acralisis-profiles";
const ACTIVE_KEY = "acralisis-active-profile";
export const ROLES = {
  podologia: "Podólogo/a",
  dermatologia: "Dermatólogo/a",
  enfermeria: "Enfermería",
  investigacion: "Investigación",
  otro: "Otro perfil sanitario",
};
const SITES = { planta: "Planta del pie", palma: "Palma de la mano", "uña": "Uña / lecho ungueal", otro: "Otra" };

let profiles = load();
let activeId = localStorage.getItem(ACTIVE_KEY);
let editingId = null;
let applyThemeFn = () => {};

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(profiles)); }
export const activeProfile = () => profiles.find((p) => p.id === activeId) || null;

const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
const tone = (id) => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 4;
function avatar(p, cls = "") {
  return h("span", { class: `avatar ${cls}`, "data-tone": String(tone(p.id)), "aria-hidden": "true" }, initials(p.name));
}

function setActive(id, { announce = true } = {}) {
  activeId = id;
  if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY);
  const p = activeProfile();
  if (p?.theme) applyThemeFn(p.theme);
  if (p?.site) { const site = document.querySelector("#site"); if (site && !document.querySelector("#image").files.length) site.value = p.site; }
  renderAll();
  if (announce) toast(p ? `Perfil activo: ${p.name}` : "Sesión de perfil cerrada; continúas como invitado", p ? "check" : "log-out");
}

// ---------------- Cabecera ----------------
function renderHeader() {
  const p = activeProfile();
  const av = document.querySelector("#profile-avatar");
  const fresh = p ? avatar(p) : h("span", { class: "avatar is-guest", "aria-hidden": "true" }, icon("user"));
  fresh.id = "profile-avatar";
  av.replaceWith(fresh);
  document.querySelector("#profile-name").textContent = p ? p.name : "Sin perfil";
  document.querySelector("#profile-role").textContent = p ? ROLES[p.role] : "Invitado";

  const greet = document.querySelector("#hero-greeting");
  greet.hidden = !p;
  if (p) greet.textContent = `Hola, ${p.name}${p.center ? ` · ${p.center}` : ""}.`;

  const ph = document.querySelector("#print-header");
  ph.replaceChildren(p ? h("p", {}, h("strong", {}, "Profesional: "), `${p.name} · ${ROLES[p.role]}`,
    p.center ? ` · ${p.center}` : "", p.license ? ` · Nº colegiado ${p.license}` : "") : "");
}

function renderPopover() {
  const pop = document.querySelector("#profile-popover");
  const p = activeProfile();
  const others = profiles.filter((x) => x.id !== activeId);
  pop.replaceChildren(
    h("div", { class: "popover-head" },
      h("p", {}, p ? p.name : "Sin perfil activo"),
      h("p", { class: "muted" }, p ? ROLES[p.role] : "Elige o crea un perfil profesional")),
    h("a", { class: "menu-item", href: "#/perfil", onclick: closePopover }, icon("user"), p ? "Mi perfil" : "Gestionar perfiles"),
    others.length ? h("p", { class: "popover-label" }, "Cambiar a") : "",
    others.map((o) => h("button", { class: "menu-item", type: "button", onclick: () => { closePopover(); setActive(o.id); } },
      avatar(o), h("span", {}, o.name, h("span", { class: "visually-hidden" }, `, ${ROLES[o.role]}`)))),
    h("div", { class: "menu-sep", role: "presentation" }),
    h("button", { class: "menu-item", type: "button", onclick: () => { closePopover(); startCreate(); } }, icon("user-plus"), "Nuevo perfil"),
    p ? h("button", { class: "menu-item", type: "button", onclick: () => { closePopover(); setActive(null); } }, icon("log-out"), "Salir del perfil") : "");
}

function openPopover() {
  const btn = document.querySelector("#profile-button");
  renderPopover();
  document.querySelector("#profile-popover").hidden = false;
  btn.setAttribute("aria-expanded", "true");
  document.querySelector("#profile-popover .menu-item")?.focus();
}
function closePopover() {
  document.querySelector("#profile-popover").hidden = true;
  document.querySelector("#profile-button").setAttribute("aria-expanded", "false");
}

function initPopover() {
  const btn = document.querySelector("#profile-button");
  const menu = document.querySelector("#profile-menu");
  btn.addEventListener("click", () => (btn.getAttribute("aria-expanded") === "true" ? closePopover() : openPopover()));
  document.addEventListener("click", (e) => { if (!menu.contains(e.target)) closePopover(); });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closePopover(); btn.focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = [...menu.querySelectorAll(".menu-item")];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
  });
  menu.addEventListener("focusout", (e) => { if (!menu.contains(e.relatedTarget)) closePopover(); });
}

// ---------------- Vista de perfiles ----------------
function startCreate() {
  editingId = null;
  goTo("perfil", { focus: false });
  renderView();
  document.querySelector("#pf-name")?.focus();
}

function field(id, label, control, help) {
  return h("div", { class: "field" }, h("label", { for: id }, label), control, help ? h("p", { class: "help", id: `${id}-help` }, help) : "");
}
function select(id, options, value) {
  return h("select", { id }, Object.entries(options).map(([v, t]) => h("option", { value: v, selected: v === value }, t)));
}

function profileForm() {
  const p = editingId ? profiles.find((x) => x.id === editingId) : null;
  const err = h("p", { class: "form-error", role: "alert", hidden: true });
  const form = h("form", { novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const name = form.querySelector("#pf-name").value.trim();
    if (!name) { err.textContent = "Escribe el nombre que se mostrará en el perfil."; err.hidden = false; form.querySelector("#pf-name").focus(); return; }
    const data = {
      name: name.slice(0, 60),
      role: form.querySelector("#pf-role").value,
      center: form.querySelector("#pf-center").value.trim().slice(0, 80),
      license: form.querySelector("#pf-license").value.trim().slice(0, 30),
      site: form.querySelector("#pf-site").value,
      theme: form.querySelector("#pf-theme").value,
    };
    if (p) Object.assign(p, data);
    else profiles.push({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...data });
    save();
    const id = p ? p.id : profiles.at(-1).id;
    editingId = null;
    toast(p ? "Perfil actualizado" : "Perfil creado", "check");
    setActive(id, { announce: false });
  } },
    h("div", { class: "field-row" },
      field("pf-name", "Nombre visible", h("input", { id: "pf-name", type: "text", maxlength: "60", required: true, autocomplete: "name", value: p?.name || "" })),
      field("pf-role", "Rol profesional", select("pf-role", ROLES, p?.role || "podologia"))),
    h("div", { class: "field-row" },
      field("pf-center", h("span", {}, "Centro o consulta ", h("span", { class: "optional" }, "(opcional)")), h("input", { id: "pf-center", type: "text", maxlength: "80", autocomplete: "organization", value: p?.center || "" })),
      field("pf-license", h("span", {}, "Nº de colegiado ", h("span", { class: "optional" }, "(opcional)")), h("input", { id: "pf-license", type: "text", maxlength: "30", autocomplete: "off", value: p?.license || "" }))),
    h("div", { class: "field-row" },
      field("pf-site", "Localización habitual", select("pf-site", SITES, p?.site || "planta"), "Se preselecciona en cada nuevo análisis."),
      field("pf-theme", "Tema", select("pf-theme", { light: "Claro", dark: "Oscuro" }, p?.theme || document.documentElement.dataset.theme))),
    h("div", { class: "actions" },
      h("button", { class: "btn btn-primary", type: "submit" }, icon("check"), p ? "Guardar cambios" : "Crear y activar perfil"),
      p ? h("button", { class: "btn btn-ghost", type: "button", onclick: () => { editingId = null; renderView(); } }, "Cancelar") : ""),
    err);
  return h("section", { class: "card", "aria-labelledby": "pf-title" },
    h("h2", { id: "pf-title", class: "card-title" }, icon(p ? "pencil" : "user-plus"), p ? "Editar perfil" : "Nuevo perfil"),
    form);
}

function currentCard() {
  const p = activeProfile();
  if (!p) {
    return h("section", { class: "card", "aria-labelledby": "pc-title" },
      h("div", { class: "state state-empty" },
        h("span", { class: "state-icon" }, icon("user")),
        h("h2", { id: "pc-title", class: "section-title", style: "font-size:var(--fs-lg)" }, "Sin perfil activo"),
        h("p", {}, "Puedes usar la aplicación como invitado. Crea un perfil para personalizar el saludo, la localización habitual y la cabecera del informe.")));
  }
  const facts = [["stethoscope", ROLES[p.role]], ["home", p.center || "Centro no indicado"],
    ["badge-id", p.license ? `Nº colegiado ${p.license}` : "Nº de colegiado no indicado"], ["map-pin", `Localización habitual: ${SITES[p.site]}`]];
  return h("section", { class: "card profile-card", "aria-labelledby": "pc-title" },
    avatar(p, "avatar-lg"),
    h("span", { class: "chip" }, icon("check"), "Perfil activo"),
    h("h2", { id: "pc-title" }, p.name),
    h("ul", { class: "profile-facts" }, facts.map(([i, t]) => h("li", {}, icon(i), t))),
    h("div", { class: "actions", style: "width:100%" },
      h("button", { class: "btn btn-outline", type: "button", onclick: () => { editingId = p.id; renderView(); document.querySelector("#pf-name")?.focus(); } }, icon("pencil"), "Editar"),
      h("button", { class: "btn btn-ghost", type: "button", onclick: () => setActive(null) }, icon("log-out"), "Salir del perfil")));
}

function listCard() {
  return h("section", { class: "card", "aria-labelledby": "pl-title" },
    h("h2", { id: "pl-title", class: "card-title" }, icon("users"), "Perfiles en este dispositivo"),
    profiles.length
      ? h("ul", { class: "profile-list" }, profiles.map((p, i) => h("li", { class: `profile-row${p.id === activeId ? " is-active" : ""}`, style: `--i:${i}` },
          avatar(p),
          h("span", { class: "pr-main" }, h("strong", {}, p.name), h("span", {}, ROLES[p.role] + (p.center ? ` · ${p.center}` : ""))),
          p.id === activeId
            ? h("span", { class: "chip" }, icon("check"), "Activo")
            : h("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => setActive(p.id) }, "Usar", h("span", { class: "visually-hidden" }, ` el perfil de ${p.name}`)),
          h("button", { class: "icon-btn", type: "button", "aria-label": `Eliminar el perfil de ${p.name}`, onclick: () => remove(p) }, icon("trash")))))
      : h("div", { class: "state state-empty" }, h("span", { class: "state-icon" }, icon("users")), h("p", {}, "Todavía no hay perfiles en este dispositivo.")),
    h("p", { class: "notice notice-info", style: "margin:var(--space-6) 0 0" }, icon("info"),
      h("span", {}, "Los perfiles se guardan solo en este navegador. No son cuentas de usuario, no controlan el acceso y no se envían al servidor ni se asocian a los análisis.")));
}

function remove(p) {
  if (!confirm(`¿Eliminar el perfil de ${p.name}? Se borra solo de este dispositivo y no afecta a los análisis.`)) return;
  profiles = profiles.filter((x) => x.id !== p.id);
  save();
  if (editingId === p.id) editingId = null;
  if (activeId === p.id) setActive(null, { announce: false }); else renderAll();
  toast("Perfil eliminado", "trash");
}

function renderView() {
  const root = document.querySelector("#profile-root");
  root.replaceChildren(h("div", { class: "profile-layout" },
    currentCard(),
    h("div", { class: "stack-lg" }, profileForm(), listCard())));
}

function renderAll() {
  renderHeader();
  renderView();
  if (!document.querySelector("#profile-popover").hidden) renderPopover();
}

/** El cambio de tema desde la cabecera se recuerda en el perfil activo. */
export function rememberTheme(theme) {
  const p = activeProfile();
  if (p && p.theme !== theme) { p.theme = theme; save(); }
}

export function initProfiles({ applyTheme }) {
  applyThemeFn = applyTheme;
  if (activeId && !activeProfile()) activeId = null;
  initPopover();
  const p = activeProfile();
  if (p?.site) document.querySelector("#site").value = p.site;
  if (p?.theme) applyTheme(p.theme);
  renderAll();
}
