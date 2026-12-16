// MS3 · Frontend clínico de AcralisisPodoScan.
// Habla solo con el orquestador (/api). Todo el texto que llega del servidor se inserta con
// textContent (nunca innerHTML) para evitar inyección de HTML.
import "./styles.css";
import { demoApi } from "./demo.js";
import { h } from "./dom.js";
import { icon, hydrateIcons } from "./icons.js";
import { initUI, goTo, toast, countUp, reducedMotion } from "./ui.js";
import { initProfiles, rememberTheme } from "./profiles.js";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "") + "/api";
// Modo demo: ?demo en la URL o VITE_DEMO=1. Permite ver la interfaz sin backend.
const DEMO = new URLSearchParams(location.search).has("demo") || import.meta.env.VITE_DEMO === "1";
// Cada nivel lleva forma de icono + texto + color (WCAG 1.4.1): círculo ✓, triángulo !, octógono !.
const RISK = {
  low: { label: "Riesgo bajo", short: "Bajo", tag: "Seguimiento habitual", icon: "circle-check" },
  medium: { label: "Riesgo intermedio", short: "Intermedio", tag: "Requiere revisión", icon: "triangle-alert" },
  high: { label: "Riesgo alto", short: "Alto", tag: "Derivación preferente", icon: "octagon-alert" },
};
const SITE = { planta: "Planta del pie", palma: "Palma", "uña": "Uña", otro: "Otra" };
const pct = (p, d = 1) => `${(p * 100).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const num = (v, d = 3) => (v == null ? "—" : Number(v).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmtDate = (iso) => new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
const $ = (sel) => document.querySelector(sel);
const svg = (markup) => {
  const t = document.createElement("template");
  t.innerHTML = markup.trim(); // solo SVG estático definido aquí, nunca datos del servidor
  return t.content.firstChild;
};
const riskBadge = (risk, text) => h("span", { class: "badge", "data-risk": risk }, icon(RISK[risk].icon), text);

hydrateIcons();
initUI();

async function api(path, options) {
  if (DEMO) return demoApi(path, options);
  let res;
  try {
    res = await fetch(API + path, options);
  } catch {
    throw new Error("No se puede contactar con el servidor. Comprueba que el sistema está levantado.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    let detail = body.detail;
    if (Array.isArray(detail)) detail = "Datos del formulario no válidos (revisa el código de paciente).";
    throw new Error(detail || `Error ${res.status}`);
  }
  return body;
}

// ---------------- Tema ----------------
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("acralis-theme", theme);
  const btn = $("#theme-toggle");
  btn.setAttribute("aria-pressed", String(theme === "dark"));
  btn.querySelector(".theme-label").textContent = "Modo oscuro";
  btn.querySelector(".icon").replaceWith(icon(theme === "dark" ? "sun" : "moon"));
}
$("#theme-toggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  applyTheme(next);
  rememberTheme(next);
});
applyTheme(document.documentElement.dataset.theme);
initProfiles({ applyTheme });

// ---------------- Estado del sistema ----------------
async function refreshStatus() {
  const pill = $("#system-status");
  const text = pill.querySelector(".status-text");
  try {
    const s = await api("/health");
    const m = s.services["ms4-modelo"];
    if (s.status === "ok") {
      pill.dataset.state = m.model_version?.includes("quick") ? "warn" : "ok";
      text.textContent = `Sistema operativo · modelo ${m.model_version}`;
    } else {
      pill.dataset.state = "warn";
      const down = Object.entries(s.services).filter(([, v]) => v.status !== "ok").map(([k]) => k);
      text.textContent = `Sistema degradado: ${down.join(", ")}`;
    }
  } catch {
    pill.dataset.state = "down";
    text.textContent = "Sin conexión con el servidor";
  }
  pill.title = text.textContent;
}

// ---------------- Formulario ----------------
const form = $("#analyze-form");
const fileInput = $("#image");
const dropzone = $("#dropzone");
const submitBtn = $("#submit");
const formError = $("#form-error");
const SUBMIT_IDLE = () => [icon("scan-search"), "Analizar lesión"];
const DROP_IDLE = () => [h("strong", {}, "Elige una imagen"), " o arrástrala aquí",
  h("span", { class: "help" }, "JPEG o PNG · mínimo 224 px · máximo 15 MB")];

function setFile(file) {
  const preview = $("#image-preview");
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    showFormError("Formato no soportado. Usa una imagen JPEG o PNG.");
    return;
  }
  const dt = new DataTransfer();
  dt.items.add(file);
  fileInput.files = dt.files;
  preview.src = URL.createObjectURL(file);
  preview.alt = `Vista previa de ${file.name}`;
  preview.hidden = false;
  $("#preview-frame").hidden = false;
  dropzone.classList.add("has-file");
  $("#dropzone-text").replaceChildren(
    h("strong", {}, file.name),
    h("span", { class: "help" }, `${(file.size / 1024 / 1024).toFixed(1)} MB · pulsa para cambiar`));
  submitBtn.disabled = false;
  hideFormError();
}
function showFormError(msg) { formError.textContent = msg; formError.hidden = false; }
function hideFormError() { formError.hidden = true; formError.textContent = ""; }

fileInput.addEventListener("change", () => setFile(fileInput.files[0]));
for (const ev of ["dragenter", "dragover"]) dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
for (const ev of ["dragleave", "drop"]) dropzone.addEventListener(ev, () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (e) => { e.preventDefault(); setFile(e.dataTransfer.files[0]); });

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideFormError();
  const code = $("#patient-code");
  if (!code.checkValidity()) {
    showFormError("El código de paciente solo admite letras, números, guion y guion bajo.");
    code.focus();
    return;
  }
  if (!fileInput.files[0]) { showFormError("Elige primero una imagen."); return; }

  const data = new FormData(form);
  setLoading(true);
  try {
    const analysis = await api("/analyze", { method: "POST", body: data });
    renderResult(analysis);
    toast("Análisis completado", RISK[analysis.result.risk].icon);
    loadHistory();
  } catch (err) {
    setLoading(false);
    showFormError(err.message);
    $("#result-error").hidden = false;
  }
});
$("#result-retry").addEventListener("click", () => form.requestSubmit());

function setLoading(on) {
  $("#result").setAttribute("aria-busy", String(on));
  $("#result-loading").hidden = !on;
  $("#preview-frame").classList.toggle("is-scanning", on);
  submitBtn.disabled = on;
  submitBtn.replaceChildren(...(on ? [h("span", { class: "btn-spinner", "aria-hidden": "true" }), "Analizando…"] : SUBMIT_IDLE()));
  if (on) { $("#result-empty").hidden = true; $("#result-body").hidden = true; $("#result-error").hidden = true; }
}

// ---------------- Resultado ----------------
function gauge(p, t) {
  const pos = (v) => `${Math.min(100, Math.max(0, v * 100))}%`;
  const track = h("div", { class: "gauge-track", "aria-hidden": "true" },
    h("div", { class: "gauge-fill", style: `width:${pos(p)}` }),
    h("div", { class: "gauge-mark referral", style: `left:${pos(t.referral)}` }),
    h("div", { class: "gauge-mark high", style: `left:${pos(t.high)}` }));
  return h("div", { class: "gauge" }, track,
    h("p", { class: "gauge-legend" },
      h("span", {}, h("span", { class: "legend-swatch", style: "background:var(--primary)" }), `Probabilidad ${pct(p)}`),
      h("span", {}, h("span", { class: "legend-swatch", style: "background:var(--risk-medium-fg)" }), `Umbral de derivación ${pct(t.referral)}`),
      h("span", {}, h("span", { class: "legend-swatch", style: "background:var(--risk-high-fg)" }), `Umbral de riesgo alto ${pct(t.high)}`)));
}

function renderResult(a) {
  goTo("analisis", { focus: false, scroll: false });
  setLoading(false);
  const r = a.result;
  const risk = RISK[r.risk];
  const body = $("#result-body");
  const children = [];

  const riskBox = h("div", { class: "risk", "data-risk": r.risk },
    h("span", { class: "risk-icon-wrap" }, icon(risk.icon, "risk-icon")),
    h("p", { class: "risk-tag" }, risk.tag),
    h("p", { class: "risk-level" }, risk.label),
    h("p", { class: "risk-message" }, r.message));
  children.push(riskBox);

  const probValue = h("span", { "aria-hidden": "true" }, pct(0));
  children.push(h("div", { class: "metric-row" },
    h("div", { class: "metric" }, h("p", { class: "metric-label" }, icon("gauge"), "Probabilidad de melanoma (calibrada)"),
      h("p", { class: "metric-value" }, probValue, h("span", { class: "visually-hidden" }, pct(r.probability)))),
    h("div", { class: "metric" }, h("p", { class: "metric-label" }, icon("send"), "Derivación"),
      h("p", { class: "metric-value sm" }, r.refer ? "Recomendada" : "No necesaria"))));

  children.push(gauge(r.probability, r.thresholds));

  // Estructura de datos legible sin ambigüedad: la misma información en tabla.
  children.push(h("table", { class: "data-table" },
    h("caption", { class: "visually-hidden" }, "Probabilidad y umbrales del modelo"),
    h("tbody", {},
      h("tr", {}, h("th", { scope: "row" }, "Probabilidad"), h("td", { class: "num" }, pct(r.probability))),
      h("tr", {}, h("th", { scope: "row" }, "Umbral de derivación (riesgo intermedio)"), h("td", { class: "num" }, pct(r.thresholds.referral))),
      h("tr", {}, h("th", { scope: "row" }, "Umbral de riesgo alto"), h("td", { class: "num" }, pct(r.thresholds.high))))));

  if (a.quality && !a.quality.ok) {
    children.push(h("div", { class: "notice", role: "note" }, icon("camera"),
      h("div", {}, h("strong", {}, "Calidad de la imagen mejorable"),
        h("ul", {}, a.quality.warnings.map((w) => h("li", {}, w))))));
  }

  const cropSrc = a.crop_preview_url || (a.crop_preview_png_b64 ? `data:image/png;base64,${a.crop_preview_png_b64}` : null);
  children.push(explanationSection(a, cropSrc));
  const kv = [["Paciente", a.patient_code || "—"], ["Localización", SITE[a.site] || a.site], ["Fecha", fmtDate(a.created_at)]];
  children.push(h("table", { class: "data-table kv-table" },
    h("caption", { class: "visually-hidden" }, "Datos del análisis"),
    h("tbody", {}, kv.map(([k, v]) => h("tr", {}, h("th", { scope: "row" }, k), h("td", {}, v))))));

  if (a.referral) {
    const m = a.referral.genomic_markers;
    children.push(h("h3", { class: "result-sub" }, icon("file-text"), `Paquete de derivación · prioridad ${a.referral.priority}`));
    children.push(h("p", { class: "help", style: "margin-bottom:var(--space-4)" }, "Marcadores genómicos que la literatura asocia al melanoma acral, para orientar el estudio de la biopsia. ", m.disclaimer));
    children.push(h("div", { class: "table-wrap" }, h("table", {},
      h("caption", { class: "visually-hidden" }, "Marcadores genómicos sugeridos"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Gen"), h("th", { scope: "col" }, "Alteración"),
        h("th", { scope: "col" }, "Frecuencia aprox."), h("th", { scope: "col" }, "Relevancia"))),
      h("tbody", {}, m.markers.map((g, i) => h("tr", { class: "row-in", style: `--i:${i}` },
        h("th", { scope: "row" }, h("em", {}, g.gene)), h("td", {}, g.alteration), h("td", {}, g.approx_frequency), h("td", {}, g.clinical_relevance)))))));
  }

  children.push(h("p", { class: "meta" },
    icon("cpu"), "Modelo ", h("code", {}, a.model_version), ` · tiempo total ${a.timings.total_ms} ms · `,
    h("button", { class: "btn-link no-print", type: "button", onclick: () => window.print() }, icon("printer"), "Imprimir informe")));
  children.push(h("p", { class: "notice notice-info result-disclaimer" }, icon("shield-alert"),
    h("span", {}, h("strong", {}, "Apoyo a la decisión clínica. "), a.disclaimer)));

  children.forEach((c, i) => c.style?.setProperty("--i", String(i)));
  body.replaceChildren(...children);
  body.hidden = false;
  $("#result-empty").hidden = true;
  $("#result-error").hidden = true;
  countUp(probValue, r.probability, (v) => pct(v));
  $("#result-title").focus?.({ preventScroll: true });
  $("#result").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
}

// ---------------- Mapa de calor (explicabilidad) ----------------
const ZONE_NAMES = [["Superior izquierda", "Superior", "Superior derecha"],
                    ["Izquierda", "Central", "Derecha"],
                    ["Inferior izquierda", "Inferior", "Inferior derecha"]];

/** Reparto de la evidencia positiva (hacia melanoma) en una rejilla 3×3. */
function zoneShares(grid, [rows, cols]) {
  const split = (n) => [0, 1, 2].map((k) => [Math.round((k * n) / 3), Math.round(((k + 1) * n) / 3)]);
  const R = split(rows), C = split(cols);
  const mass = R.map(([r0, r1]) => C.map(([c0, c1]) => {
    let s = 0;
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) s += Math.max(0, grid[r * cols + c]);
    return s;
  }));
  const total = mass.flat().reduce((x, y) => x + y, 0);
  return total > 1e-6 ? mass.map((row) => row.map((v) => v / total)) : null;
}

/** Pinta la rejilla CAM en un canvas pequeño; el navegador lo amplía suavizado (interpolación bilineal). */
function heatmapCanvas(grid, [rows, cols], scale) {
  const canvas = h("canvas", { class: "heatmap", width: cols, height: rows, "aria-hidden": "true" });
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(cols, rows);
  grid.forEach((v, i) => {
    const t = Math.min(1, Math.max(0, v / scale)) ** 1.6;  // solo evidencia hacia melanoma; realza los picos
    img.data[i * 4] = 255;                                  // rojo → amarillo según intensidad
    img.data[i * 4 + 1] = Math.round(40 + 180 * t);
    img.data[i * 4 + 2] = Math.round(30 * (1 - t));
    img.data[i * 4 + 3] = Math.round(170 * t);
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function explanationSection(a, cropSrc) {
  const e = a.explanation;
  if (!cropSrc) return h("p", { class: "notice notice-info" }, icon("info"), h("span", {}, "Sin vista previa de la región analizada."));
  const alt = a.crop.lesion_found ? "Recorte centrado en la lesión que ha analizado el modelo"
                                  : "Recorte central de la imagen (no se localizó la lesión con claridad)";
  // Contorno claro y contrastado (anillo blanco + petróleo y esquinas) sobre el área analizada.
  const frame = h("div", { class: "heatmap-frame scan-frame" }, h("img", { class: "crop", src: cropSrc, alt }),
    h("span", { class: "corner tl" }), h("span", { class: "corner tr" }), h("span", { class: "corner bl" }), h("span", { class: "corner br" }),
    h("span", { class: "frame-label", "aria-hidden": "true" }, icon("scan"), "Zona analizada"));
  const figure = h("figure", { class: "heatmap-figure" }, frame,
    h("figcaption", { class: "figcaption" }, a.crop.lesion_found ? "Región analizada por el modelo" : "Región analizada · lesión no localizada, se usa el centro"));
  if (!e) return h("div", { class: "explain" }, figure);

  const shares = zoneShares(e.grid, e.shape);
  const strong = shares && e.positive_max >= 0.5;
  // Con evidencia clara se normaliza contra el máximo de la imagen (muestra dónde se concentra);
  // sin ella, contra una escala fija, para que un caso benigno no "se encienda" por ruido.
  const overlay = heatmapCanvas(e.grid, e.shape, strong ? e.positive_max : Math.max(e.positive_max, 3));
  frame.insertBefore(overlay, frame.children[1]);
  const toggleContent = (on) => [icon(on ? "eye-off" : "eye"), on ? "Ocultar mapa de calor" : "Mostrar mapa de calor"];
  const toggle = h("button", { class: "btn btn-outline btn-sm no-print", type: "button", "aria-pressed": "true",
    onclick: () => {
      const on = toggle.getAttribute("aria-pressed") !== "true";
      toggle.setAttribute("aria-pressed", String(on));
      overlay.hidden = !on;
      toggle.replaceChildren(...toggleContent(on));
    } }, ...toggleContent(true));

  let summary;
  if (!strong) {
    summary = "Ninguna región de la imagen aporta evidencia relevante hacia melanoma: la decisión se apoya en rasgos de lesión benigna.";
  } else {
    const flat = shares.flat().map((v, k) => [v, k]).sort((x, y) => y[0] - x[0]);
    const [v0, k0] = flat[0];
    summary = `La evidencia hacia melanoma se concentra en la zona ${ZONE_NAMES[Math.floor(k0 / 3)][k0 % 3].toLowerCase()} ` +
      `(${pct(v0, 0)} del total). Zona central: ${pct(shares[1][1], 0)}.`;
  }
  const table = shares ? h("details", { class: "zones" },
    h("summary", {}, icon("layers"), "Ver reparto por zonas", icon("chevron-down", "chev")),
    h("table", {},
      h("caption", { class: "visually-hidden" }, "Porcentaje de la evidencia hacia melanoma en cada zona de la región analizada"),
      h("tbody", {}, shares.map((row, i) => h("tr", {}, row.map((v, j) =>
        h("td", { class: "num", "aria-label": `${ZONE_NAMES[i][j]}: ${pct(v, 0)}` }, pct(v, 0)))))))) : "";

  return h("div", { class: "explain" }, figure,
    h("div", {},
      h("h3", {}, "¿Dónde se fija el modelo?"),
      h("p", {}, summary),
      h("p", { class: "legend-bar", "aria-hidden": "true" }, h("span", {}, "menos"), h("span", { class: "legend-gradient" }), h("span", {}, "más evidencia")),
      h("p", { class: "help" }, "Mapa de activación (CAM) exacto del modelo: la suma de todas las zonas da su puntuación. Orientativo; no sustituye la valoración dermatoscópica."),
      toggle, table));
}

// ---------------- Historial ----------------
let historyFilter = "";
$("#history-filter").addEventListener("submit", (e) => {
  e.preventDefault();
  historyFilter = $("#history-patient").value.trim();
  loadHistory();
});

const skeletonRows = (n = 4) => Array.from({ length: n }, () => h("tr", { "aria-hidden": "true" },
  [60, 40, 50, 45, 35, 20].map((w) => h("td", {}, h("span", { class: "skeleton sk-cell", style: `width:${w}%` })))));

async function loadHistory() {
  const tbody = $("#history-table tbody");
  $("#history-table").setAttribute("aria-busy", "true");
  $("#history-wrap").hidden = false;
  $("#history-empty").hidden = true;
  tbody.replaceChildren(...skeletonRows());
  try {
    const q = historyFilter ? `?patient_code=${encodeURIComponent(historyFilter)}` : "";
    const { items } = await api(`/analyses${q}`);
    $("#history-empty").hidden = items.length > 0;
    $("#history-wrap").hidden = items.length === 0;
    setHistoryState(items.length ? null : "empty", historyFilter ? `No hay análisis para «${historyFilter}».` : "Todavía no hay análisis.");
    tbody.replaceChildren(...items.map((a, i) => h("tr", { class: "row-in", style: `--i:${Math.min(i, 12)}` },
      h("td", {}, fmtDate(a.created_at)),
      h("td", {}, a.patient_code || "—"),
      h("td", {}, SITE[a.site] || a.site),
      h("td", {}, riskBadge(a.result.risk, RISK[a.result.risk].short)),
      h("td", { class: "num" }, pct(a.result.probability)),
      h("td", {}, h("button", { class: "btn-link", type: "button", "aria-label": `Ver análisis del ${fmtDate(a.created_at)}`,
        onclick: () => renderResult(a) }, "Ver", icon("arrow-right"))))));
    renderTrend(historyFilter ? items : []);
    if (!historyFilter) renderRecent(items);
  } catch (err) {
    tbody.replaceChildren();
    $("#history-wrap").hidden = true;
    $("#history-empty").hidden = false;
    setHistoryState("error", `No se pudo cargar el historial: ${err.message}`);
    renderRecentError(err.message);
  } finally {
    $("#history-table").setAttribute("aria-busy", "false");
  }
}

function setHistoryState(kind, text) {
  const box = $("#history-empty");
  box.className = `state ${kind === "error" ? "state-error" : "state-empty"}`;
  $("#history-empty-title").textContent = kind === "error" ? "Error al cargar" : "Sin análisis";
  $("#history-empty-text").textContent = text;
  box.querySelector(".state-icon .icon").replaceWith(icon(kind === "error" ? "wifi-off" : "inbox"));
}

/** Últimos análisis en la página de inicio (misma respuesta que el historial). */
function renderRecent(items) {
  const box = $("#recent-body");
  box.setAttribute("aria-busy", "false");
  if (!items.length) {
    box.replaceChildren(h("div", { class: "state state-empty" }, h("span", { class: "state-icon" }, icon("inbox")),
      h("h3", {}, "Sin actividad todavía"), h("p", {}, "Cuando hagas tu primer análisis aparecerá aquí."),
      h("a", { class: "btn btn-primary", href: "#/analisis" }, "Nuevo análisis ", icon("arrow-right", "arrow"))));
    return;
  }
  box.replaceChildren(h("ul", { class: "recent-list" }, items.slice(0, 4).map((a, i) =>
    h("li", { class: "recent-item row-in", style: `--i:${i}` },
      h("span", { class: "ri-icon" }, icon("footprints")),
      h("span", { class: "ri-main" }, h("strong", {}, `${a.patient_code || "Sin código"} · ${SITE[a.site] || a.site}`),
        h("span", {}, `${fmtDate(a.created_at)} · ${pct(a.result.probability)}`)),
      h("button", { class: "btn-link", type: "button", "aria-label": `Ver análisis del ${fmtDate(a.created_at)}, ${RISK[a.result.risk].label}`,
        onclick: () => renderResult(a) }, riskBadge(a.result.risk, RISK[a.result.risk].short))))));
}
function renderRecentError(msg) {
  const box = $("#recent-body");
  box.setAttribute("aria-busy", "false");
  box.replaceChildren(h("div", { class: "state state-error" }, h("span", { class: "state-icon" }, icon("wifi-off")),
    h("h3", {}, "No se pudo cargar la actividad"), h("p", {}, msg)));
}

/** Evolución de un paciente: gráfico + tabla equivalente (la tabla es la fuente accesible). */
function renderTrend(items) {
  const box = $("#trend");
  const pts = [...items].reverse();
  if (pts.length < 2) { box.hidden = true; box.replaceChildren(); return; }
  const W = 600, H = 110, pad = 12;
  const x = (i) => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const y = (p) => H - pad - p * (H - 2 * pad);
  const path = pts.map((a, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(a.result.probability).toFixed(1)}`).join(" ");
  const thr = pts.at(-1).result.thresholds.referral;
  const chart = svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <line class="thr" x1="0" x2="${W}" y1="${y(thr)}" y2="${y(thr)}"/>
      <path class="line" d="${path}"/>
      ${pts.map((a, i) => `<circle class="pt" style="animation-delay:${300 + i * 180}ms" cx="${x(i)}" cy="${y(a.result.probability)}" r="5"/>`).join("")}
    </svg>`);
  const first = pts[0].result.probability, last = pts.at(-1).result.probability;
  const delta = last - first;
  box.className = "trend";
  box.replaceChildren(
    h("h3", {}, icon("trending-up"), `Evolución de ${historyFilter} (${pts.length} análisis)`),
    chart,
    h("p", { class: "help" }, `Probabilidad de ${pct(first)} a ${pct(last)} (${delta >= 0 ? "+" : "−"}${pct(Math.abs(delta))}). Línea discontinua: umbral de derivación.`));
  box.hidden = false;
}

// ---------------- Modelo ----------------
async function loadModel() {
  const box = $("#model-body");
  try {
    const m = await api("/model");
    const cv = m.metrics?.principal_cv_896 || {};
    const ho = m.metrics?.holdout_paper_test || {};
    const ms = (k) => (cv[k] ? `${num(cv[k].media)} ± ${num(cv[k].std)}` : "—");
    const ci = (k) => (ho.ic95_por_paciente?.[k] ? ` (IC95 ${num(ho.ic95_por_paciente[k][0], 2)}–${num(ho.ic95_por_paciente[k][1], 2)})` : "");
    const quick = m.version?.includes("quick");
    const stat = (k, label, i) => (cv[k] ? h("div", { class: "stat", style: `--i:${i}` },
      h("p", { class: "stat-label" }, label),
      h("p", { class: "stat-value" }, num(cv[k].media, 2)),
      h("div", { class: "stat-bar", "aria-hidden": "true" }, h("span", { style: `width:${Math.min(100, cv[k].media * 100)}%` }))) : "");
    box.replaceChildren(
      quick ? h("p", { class: "warn-text", role: "note" }, icon("triangle-alert"), "Modelo de prueba (modo rápido): sus cifras no son válidas. Sustitúyelo por el modelo final de Kaggle.") : "",
      h("div", { class: "stat-grid" },
        stat("auc", "AUC (validación cruzada)", 0), stat("sensibilidad", "Sensibilidad", 1),
        stat("especificidad", "Especificidad", 2), stat("vpn", "Valor predictivo negativo", 3)),
      h("div", { class: "model-grid" },
        h("div", {},
          h("dl", {},
            h("dt", {}, "Versión"), h("dd", {}, h("code", {}, m.version)),
            h("dt", {}, "Arquitectura"), h("dd", {}, `${m.candidate} · ensemble de 5 modelos con TTA (ONNX)`),
            h("dt", {}, "Uso previsto"), h("dd", {}, m.intended_use),
            h("dt", {}, "Datos"), h("dd", {}, `${m.data?.dataset}: ${m.data?.images} imágenes, ${m.data?.patients} pacientes (${m.data?.melanoma_patients} con melanoma)`)),
          h("h3", {}, "Limitaciones"),
          h("ul", {}, (m.limitations || []).map((l) => h("li", {}, l)))),
        h("div", {},
          h("h3", { style: "margin-top:0" }, "Rendimiento (validación cruzada 5×3 por paciente, 896 imágenes)"),
          h("div", { class: "table-wrap" }, h("table", {},
            h("caption", { class: "visually-hidden" }, "Métricas del modelo"),
            h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Métrica"), h("th", { scope: "col", class: "num" }, "CV (media ± desv.)"), h("th", { scope: "col", class: "num" }, "Hold-out test del paper"))),
            h("tbody", {},
              ["auc", "sensibilidad", "especificidad", "vpp", "vpn"].map((k, i) => h("tr", { class: "row-in", style: `--i:${i}` },
                h("th", { scope: "row" }, k === "auc" ? "AUC" : k === "vpp" ? "VPP" : k === "vpn" ? "VPN" : k[0].toUpperCase() + k.slice(1)),
                h("td", { class: "num" }, ms(k)),
                h("td", { class: "num" }, ho[k] != null ? num(ho[k]) + ci(k) : "—"))),
              h("tr", { class: "row-in", style: "--i:5" }, h("th", { scope: "row" }, "Pacientes con melanoma detectados"),
                h("td", { class: "num" }, cv.pacientes_detectados ? `${num(cv.pacientes_detectados.media, 1)} / ${cv.pacientes_detectados.de}` : "—"),
                h("td", { class: "num" }, ho.pacientes_detectados || "—"))))))));
  } catch (err) {
    box.replaceChildren(h("div", { class: "state state-error" }, h("span", { class: "state-icon" }, icon("wifi-off")),
      h("h3", {}, "No se pudo cargar el modelo"), h("p", {}, err.message),
      h("button", { class: "btn btn-outline", type: "button", onclick: () => loadModel() }, icon("refresh-cw"), "Reintentar")));
  } finally {
    box.setAttribute("aria-busy", "false");
  }
}

$("#result-title").setAttribute("tabindex", "-1");
$("#reset").addEventListener("click", () => {
  form.reset();
  fileInput.value = "";
  const preview = $("#image-preview");
  preview.hidden = true; preview.removeAttribute("src"); preview.alt = "";
  $("#preview-frame").hidden = true;
  dropzone.classList.remove("has-file");
  $("#dropzone-text").replaceChildren(...DROP_IDLE());
  submitBtn.disabled = true;
  hideFormError();
  $("#patient-code").focus();
});

if (DEMO) {
  document.querySelector(".disclaimer-bar").after(h("p", { class: "demo-bar", role: "status" },
    h("span", { class: "container" }, icon("info"),
      h("span", {}, h("strong", {}, "Modo demostración. "), "Resultados simulados, sin conexión con los microservicios ni valor clínico."))));
}

refreshStatus();
loadHistory();
loadModel();
setInterval(refreshStatus, 30000);
