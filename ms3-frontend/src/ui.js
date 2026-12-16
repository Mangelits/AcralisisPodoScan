// Capa de presentación: secciones (router por hash), revelado al hacer scroll, avisos,
// contadores animados y cabecera. No toca la lógica de negocio ni las llamadas a la API.
import { icon } from "./icons.js";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------- Secciones ----------------
const ROUTES = {
  inicio: "Inicio",
  analisis: "Nuevo análisis",
  historial: "Historial",
  modelo: "Sobre el modelo",
  perfil: "Perfiles",
};
const DEFAULT_ROUTE = "inicio";
let current = null;
const listeners = [];

const routeFromHash = () => {
  const m = location.hash.match(/^#\/([a-z]+)/);
  return m && m[1] in ROUTES ? m[1] : null;
};

export function onRoute(fn) { listeners.push(fn); }
export const currentRoute = () => current;

/** Muestra una sección. focus: mueve el foco a su título (lectores de pantalla y teclado). */
export function showView(route, { focus = true, scroll = true } = {}) {
  if (!(route in ROUTES)) route = DEFAULT_ROUTE;
  const changed = route !== current;
  current = route;
  for (const v of document.querySelectorAll(".view")) v.hidden = v.dataset.view !== route;
  for (const a of document.querySelectorAll(".nav-link")) {
    if (a.dataset.route === route) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  document.title = `${ROUTES[route]} · AcralisisPodoScan`;
  closeMobileNav();
  moveIndicator();
  if (changed && scroll) window.scrollTo({ top: 0, behavior: "auto" });
  if (focus) document.querySelector(`#view-${route} h1`)?.focus({ preventScroll: true });
  observeReveals();
  listeners.forEach((fn) => fn(route));
}

/** Navega desde código (p. ej. al abrir un análisis del historial) sin esperar a hashchange. */
export function goTo(route, opts) {
  if (location.hash !== `#/${route}`) history.pushState(null, "", `#/${route}`);
  showView(route, opts);
}

function initRouter() {
  window.addEventListener("hashchange", () => {
    const r = routeFromHash();
    if (r) showView(r);
  });
  // El enlace de salto no debe cambiar la sección: solo lleva el foco al contenido.
  document.querySelector(".skip-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector(`#view-${current} h1`)?.focus();
  });
  showView(routeFromHash() || DEFAULT_ROUTE, { focus: false, scroll: false });
}

// Indicador deslizante bajo la sección activa (solo escritorio).
function moveIndicator() {
  const ind = document.querySelector(".nav-indicator");
  const active = document.querySelector(".nav-link[aria-current='page']");
  if (!ind || !active) return;
  const list = ind.parentElement.getBoundingClientRect();
  const r = active.getBoundingClientRect();
  ind.style.width = `${r.width - 24}px`;
  ind.style.transform = `translateX(${r.left - list.left + 12}px)`;
}

// ---------------- Menú móvil ----------------
function closeMobileNav() {
  const btn = document.querySelector("#nav-toggle");
  if (!btn || btn.getAttribute("aria-expanded") !== "true") return;
  btn.setAttribute("aria-expanded", "false");
  document.querySelector("#primary-nav").classList.remove("is-open");
  btn.querySelector(".icon").replaceWith(icon("menu"));
  btn.querySelector(".visually-hidden").textContent = "Abrir menú de secciones";
}
function initMobileNav() {
  const btn = document.querySelector("#nav-toggle");
  const nav = document.querySelector("#primary-nav");
  btn.addEventListener("click", () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
    btn.querySelector(".icon").replaceWith(icon(open ? "x" : "menu"));
    btn.querySelector(".visually-hidden").textContent = open ? "Cerrar menú de secciones" : "Abrir menú de secciones";
    if (open) nav.querySelector(".nav-link")?.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && btn.getAttribute("aria-expanded") === "true") { btn.click(); btn.focus(); }
  });
}

// ---------------- Cabecera con sombra al desplazar ----------------
function initHeader() {
  const header = document.querySelector("#site-header");
  const update = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", moveIndicator);
  update();
}

// ---------------- Revelado al hacer scroll ----------------
let io;
function observeReveals() {
  const els = document.querySelectorAll(".view:not([hidden]) [data-reveal]:not(.is-in)");
  if (reducedMotion() || !("IntersectionObserver" in window)) { els.forEach((el) => el.classList.add("is-in")); return; }
  io ||= new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  els.forEach((el) => io.observe(el));
}

// ---------------- Avisos (toasts) ----------------
export function toast(message, iconName = "check") {
  const box = document.querySelector("#toasts");
  const t = document.createElement("div");
  t.className = "toast";
  t.append(icon(iconName), document.createTextNode(message));
  box.append(t);
  setTimeout(() => {
    t.classList.add("is-leaving");
    t.addEventListener("animationend", () => t.remove(), { once: true });
    setTimeout(() => t.remove(), 600);
  }, 4200);
}

// ---------------- Contador animado ----------------
/** Anima un número de 0 a `to`. El texto final es exacto; el elemento debe ser aria-hidden. */
export function countUp(el, to, format, ms = 1000) {
  if (reducedMotion()) { el.textContent = format(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const eased = 1 - (1 - k) ** 3;
    el.textContent = format(to * eased);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function initUI() {
  initHeader();
  initMobileNav();
  initRouter();
}
