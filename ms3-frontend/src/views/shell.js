// Armazón de la aplicación con sesión iniciada: barra lateral, rutas por hash y vista activa.
import { signOut } from "firebase/auth";
import { fetchOwnLicenseDoc, licenseStatus, state } from "../data.js";
import { auth } from "../firebase.js";
import { $, ROLES, h, icon, initials } from "../ui.js";
import { renderAccount } from "./account.js";
import { renderAdmin } from "./admin.js";
import { renderAnalyze } from "./analyze.js";
import { renderDashboard } from "./dashboard.js";
import { renderHistory } from "./history.js";
import { renderModel } from "./model.js";

const ROUTES = {
  panel: { label: "Panel", icon: "home", render: renderDashboard },
  analizar: { label: "Nuevo análisis", icon: "scan", render: renderAnalyze },
  historial: { label: "Historial", icon: "history", render: renderHistory },
  modelo: { label: "Modelo", icon: "model", render: renderModel },
  cuenta: { label: "Mi cuenta", icon: "user", render: renderAccount },
  admin: { label: "Administración", icon: "shield", render: renderAdmin, admin: true },
};

export const ctx = { license: { state: "none" } };

export async function refreshLicense() {
  const docData = await fetchOwnLicenseDoc().catch(() => null);
  ctx.license = licenseStatus(state.profile, docData);
  renderUserCard();
  return ctx.license;
}

function licenseChip() {
  const l = ctx.license;
  const text = { active: `Licencia activa, ${l.daysLeft} días`, expired: "Licencia caducada",
                 revoked: "Licencia revocada", none: "Sin licencia" }[l.state];
  return h("span", { class: `lic-chip lic-${l.state}` }, text);
}

function renderUserCard() {
  const box = $("#user-card");
  if (!box) return;
  const p = state.profile;
  box.replaceChildren(
    h("span", { class: "avatar", "aria-hidden": "true" }, initials(p.displayName)),
    h("span", { class: "user-text" },
      h("span", { class: "user-name" }, p.displayName),
      h("span", { class: "user-role" }, ROLES[p.role] + (state.isAdmin ? ", administración" : "")),
      licenseChip()));
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("acralis-theme", theme);
  const btn = $("#theme-btn");
  if (btn) {
    btn.replaceChildren(icon(theme === "dark" ? "sun" : "moon"), h("span", {}, theme === "dark" ? "Tema claro" : "Tema oscuro"));
    btn.setAttribute("aria-pressed", String(theme === "dark"));
  }
}

function currentRoute() {
  const key = location.hash.replace(/^#\/?/, "").split("/")[0] || "panel";
  const route = ROUTES[key];
  return route && (!route.admin || state.isAdmin) ? key : "panel";
}

async function show() {
  const key = currentRoute();
  document.querySelectorAll(".nav-link").forEach((a) => {
    if (a.dataset.route === key) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.body.classList.remove("nav-open");
  $("#nav-toggle")?.setAttribute("aria-expanded", "false");
  const main = $("#main");
  main.replaceChildren(h("p", { class: "loading-line" }, "Cargando…"));
  document.title = `${ROUTES[key].label} · Acralis`;
  try {
    await ROUTES[key].render(main);
  } catch (err) {
    main.replaceChildren(h("div", { class: "callout callout-error", role: "alert" }, icon("alert"),
      h("p", {}, `No se ha podido cargar esta sección: ${err.message}`)));
  }
  main.querySelector("h1")?.focus();
}

export function go(route) {
  if (location.hash === `#/${route}`) show(); else location.hash = `#/${route}`;
}

export async function renderShell(root) {
  const nav = h("nav", { class: "nav", "aria-label": "Secciones" },
    h("ul", {}, Object.entries(ROUTES).filter(([, r]) => !r.admin || state.isAdmin).map(([key, r]) =>
      h("li", {}, h("a", { class: "nav-link", href: `#/${key}`, "data-route": key }, icon(r.icon), h("span", {}, r.label))))));

  root.replaceChildren(
    h("a", { class: "skip-link", href: "#main" }, "Saltar al contenido"),
    h("div", { class: "app" },
      h("header", { class: "sidebar" },
        h("div", { class: "sidebar-top" },
          h("a", { class: "brand", href: "#/panel", "aria-label": "Acralis, ir al panel" },
            svgMark(), h("span", { class: "brand-name" }, "Acralis")),
          h("button", { id: "nav-toggle", class: "icon-btn nav-toggle", type: "button", "aria-expanded": "false",
            "aria-controls": "sidebar-body", "aria-label": "Abrir menú",
            onclick: (e) => {
              const open = document.body.classList.toggle("nav-open");
              e.currentTarget.setAttribute("aria-expanded", String(open));
            } }, icon("menu"))),
        h("div", { class: "sidebar-body", id: "sidebar-body" },
          nav,
          h("div", { class: "sidebar-foot" },
            h("a", { id: "user-card", class: "user-card", href: "#/cuenta" }),
            h("div", { class: "foot-actions" },
              h("button", { id: "theme-btn", class: "btn btn-quiet btn-sm", type: "button",
                onclick: () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark") }),
              h("button", { class: "btn btn-quiet btn-sm", type: "button", onclick: () => signOut(auth) }, icon("logout"), h("span", {}, "Salir")))))),
      h("main", { id: "main", class: "content", tabindex: "-1" })));

  applyTheme(document.documentElement.dataset.theme || "light");
  await refreshLicense();
  window.onhashchange = show;
  await show();
}

function svgMark() {
  // Marca: lente circular con tres crestas paralelas.
  const t = document.createElement("template");
  t.innerHTML = `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6 12c4-1.6 8 1.6 12 0s6-1 8-.4M5.5 17c4-1.6 8 1.6 12 0s6.5-1 9 0M7 22c3.5-1.4 7 1.4 11 0s5-.8 7-.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  return t.content.firstChild;
}
