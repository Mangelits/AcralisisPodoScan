// MS3 · Frontend clínico de Acralis AI.
// Habla solo con el orquestador (/api). Todo el texto que llega del servidor se inserta con
// textContent (nunca innerHTML) para evitar inyección de HTML.
import "./styles.css";
import { demoApi } from "./demo.js";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "") + "/api";
// Modo demo: ?demo en la URL o VITE_DEMO=1. Permite ver la interfaz sin backend.
const DEMO = new URLSearchParams(location.search).has("demo") || import.meta.env.VITE_DEMO === "1";
const RISK = {
  low: { label: "Riesgo bajo", short: "Bajo" },
  medium: { label: "Riesgo intermedio", short: "Intermedio" },
  high: { label: "Riesgo alto", short: "Alto" },
};
const SITE = { planta: "Planta del pie", palma: "Palma", "uña": "Uña", otro: "Otra" };
const pct = (p, d = 1) => `${(p * 100).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const num = (v, d = 3) => (v == null ? "—" : Number(v).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmtDate = (iso) => new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
const $ = (sel) => document.querySelector(sel);

/** Crea un elemento: h("p", {class: "x"}, "texto", hijo...). Los strings van como texto. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const svg = (markup) => {
  const t = document.createElement("template");
  t.innerHTML = markup.trim(); // solo SVG estático definido aquí, nunca datos del servidor
  return t.content.firstChild;
};
// Forma + color: la información no depende solo del color (WCAG 1.4.1).
const RISK_ICON = {
  low: '<svg class="risk-icon" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="4"/><path d="M14 25l7 7 13-15" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  medium: '<svg class="risk-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 45 42H3z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M24 17v12" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><circle cx="24" cy="35" r="2.6" fill="currentColor"/></svg>',
  high: '<svg class="risk-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M16 3h16l13 13v16L32 45H16L3 32V16z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M24 13v14" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><circle cx="24" cy="34" r="2.6" fill="currentColor"/></svg>',
};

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
  btn.setAttribute("aria-pressed", String(theme === "light"));
  btn.querySelector(".theme-label").textContent = theme === "light" ? "Modo oscuro" : "Modo claro";
}
$("#theme-toggle").addEventListener("click", () =>
  applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"));
applyTheme(document.documentElement.dataset.theme);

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
}

// ---------------- Formulario ----------------
const form = $("#analyze-form");
const fileInput = $("#image");
const dropzone = $("#dropzone");
const submitBtn = $("#submit");
const formError = $("#form-error");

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
    loadHistory();
  } catch (err) {
    setLoading(false);
    showFormError(err.message);
    $("#result-empty").hidden = false;
  }
});

function setLoading(on) {
  $("#result").setAttribute("aria-busy", String(on));
  $("#result-loading").hidden = !on;
  submitBtn.disabled = on;
  submitBtn.textContent = on ? "Analizando…" : "Analizar lesión";
  if (on) { $("#result-empty").hidden = true; $("#result-body").hidden = true; }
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
      h("span", {}, h("span", { class: "legend-swatch", style: "background:var(--text)" }), `Probabilidad ${pct(p)}`),
      h("span", {}, h("span", { class: "legend-swatch", style: "background:var(--medium)" }), `Umbral de derivación ${pct(t.referral)}`),
      h("span", {}, h("span", { class: "legend-swatch", style: "background:var(--high)" }), `Umbral de riesgo alto ${pct(t.high)}`)));
}

function renderResult(a) {
  setLoading(false);
  const r = a.result;
  const risk = RISK[r.risk];
  const body = $("#result-body");
  const children = [];

  const riskBox = h("div", { class: "risk", "data-risk": r.risk },
    svg(RISK_ICON[r.risk]),
    h("p", { class: "risk-level" }, risk.label),
    h("p", { class: "risk-message" }, r.message));
  children.push(riskBox);

  children.push(h("div", { class: "metric-row" },
    h("div", { class: "metric" }, h("p", { class: "metric-label" }, "Probabilidad de melanoma (calibrada)"), h("p", { class: "metric-value" }, pct(r.probability))),
    h("div", { class: "metric" }, h("p", { class: "metric-label" }, "Derivación"), h("p", { class: "metric-value" }, r.refer ? "Recomendada" : "No necesaria"))));

  children.push(gauge(r.probability, r.thresholds));

  // Estructura de datos legible sin ambigüedad: la misma información en tabla.
  children.push(h("table", {},
    h("caption", { class: "visually-hidden" }, "Probabilidad y umbrales del modelo"),
    h("tbody", {},
      h("tr", {}, h("th", { scope: "row" }, "Probabilidad"), h("td", { class: "num" }, pct(r.probability))),
      h("tr", {}, h("th", { scope: "row" }, "Umbral de derivación (riesgo intermedio)"), h("td", { class: "num" }, pct(r.thresholds.referral))),
      h("tr", {}, h("th", { scope: "row" }, "Umbral de riesgo alto"), h("td", { class: "num" }, pct(r.thresholds.high))))));

  if (a.quality && !a.quality.ok) {
    children.push(h("div", { class: "notice", role: "note" },
      h("strong", {}, "Calidad de la imagen mejorable"),
      h("ul", {}, a.quality.warnings.map((w) => h("li", {}, w)))));
  }

  const cropSrc = a.crop_preview_url || (a.crop_preview_png_b64 ? `data:image/png;base64,${a.crop_preview_png_b64}` : null);
  const crop = !cropSrc ? h("p", { class: "help" }, "Sin vista previa de la región analizada.") : h("figure", { style: "margin:0" },
    h("img", { class: "crop", src: cropSrc,
               alt: a.crop.lesion_found ? "Recorte centrado en la lesión que ha analizado el modelo"
                                        : "Recorte central de la imagen (no se localizó la lesión con claridad)" }),
    h("figcaption", { class: "figcaption" }, a.crop.lesion_found ? "Región analizada" : "Región analizada · lesión no localizada, se usa el centro"));
  const kv = [["Paciente", a.patient_code || "—"], ["Localización", SITE[a.site] || a.site], ["Fecha", fmtDate(a.created_at)]];
  children.push(h("div", { class: "result-grid" }, crop,
    h("div", {}, h("table", {}, h("tbody", {}, kv.map(([k, v]) => h("tr", {}, h("th", { scope: "row" }, k), h("td", {}, v))))))));

  if (a.referral) {
    const m = a.referral.genomic_markers;
    children.push(h("h3", {}, `Paquete de derivación · prioridad ${a.referral.priority}`));
    children.push(h("p", { class: "help" }, "Marcadores genómicos que la literatura asocia al melanoma acral, para orientar el estudio de la biopsia. ", m.disclaimer));
    children.push(h("div", { class: "table-wrap" }, h("table", {},
      h("caption", { class: "visually-hidden" }, "Marcadores genómicos sugeridos"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Gen"), h("th", { scope: "col" }, "Alteración"),
        h("th", { scope: "col" }, "Frecuencia aprox."), h("th", { scope: "col" }, "Relevancia"))),
      h("tbody", {}, m.markers.map((g) => h("tr", {},
        h("th", { scope: "row" }, h("em", {}, g.gene)), h("td", {}, g.alteration), h("td", {}, g.approx_frequency), h("td", {}, g.clinical_relevance)))))));
  }

  children.push(h("p", { class: "meta" },
    "Modelo ", h("code", {}, a.model_version), ` · tiempo total ${a.timings.total_ms} ms · `,
    h("button", { class: "btn-link", type: "button", onclick: () => window.print() }, "Imprimir informe")));
  children.push(h("p", { class: "meta" }, a.disclaimer));

  body.replaceChildren(...children);
  body.hidden = false;
  $("#result-empty").hidden = true;
  $("#result-title").focus?.();
  $("#result").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

// ---------------- Historial ----------------
let historyFilter = "";
$("#history-filter").addEventListener("submit", (e) => {
  e.preventDefault();
  historyFilter = $("#history-patient").value.trim();
  loadHistory();
});

async function loadHistory() {
  const tbody = $("#history-table tbody");
  try {
    const q = historyFilter ? `?patient_code=${encodeURIComponent(historyFilter)}` : "";
    const { items } = await api(`/analyses${q}`);
    $("#history-empty").hidden = items.length > 0;
    $("#history-empty").textContent = historyFilter ? `No hay análisis para «${historyFilter}».` : "Todavía no hay análisis.";
    tbody.replaceChildren(...items.map((a) => h("tr", {},
      h("td", {}, fmtDate(a.created_at)),
      h("td", {}, a.patient_code || "—"),
      h("td", {}, SITE[a.site] || a.site),
      h("td", {}, h("span", { class: "badge", "data-risk": a.result.risk }, RISK[a.result.risk].short)),
      h("td", { class: "num" }, pct(a.result.probability)),
      h("td", {}, h("button", { class: "btn-link", type: "button", "aria-label": `Ver análisis del ${fmtDate(a.created_at)}`,
        onclick: () => renderResult(a) }, "Ver")))));
    renderTrend(historyFilter ? items : []);
  } catch (err) {
    $("#history-empty").hidden = false;
    $("#history-empty").textContent = `No se pudo cargar el historial: ${err.message}`;
  }
}

/** Evolución de un paciente: gráfico + tabla equivalente (la tabla es la fuente accesible). */
function renderTrend(items) {
  const box = $("#trend");
  const pts = [...items].reverse();
  if (pts.length < 2) { box.hidden = true; box.replaceChildren(); return; }
  const W = 600, H = 90, pad = 10;
  const x = (i) => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const y = (p) => H - pad - p * (H - 2 * pad);
  const path = pts.map((a, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(a.result.probability).toFixed(1)}`).join(" ");
  const thr = pts.at(-1).result.thresholds.referral;
  const chart = svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <line class="thr" x1="0" x2="${W}" y1="${y(thr)}" y2="${y(thr)}"/>
      <path class="line" d="${path}"/>
      ${pts.map((a, i) => `<circle class="pt" cx="${x(i)}" cy="${y(a.result.probability)}" r="4"/>`).join("")}
    </svg>`);
  const first = pts[0].result.probability, last = pts.at(-1).result.probability;
  const delta = last - first;
  box.className = "trend";
  box.replaceChildren(
    h("h3", {}, `Evolución de ${historyFilter} (${pts.length} análisis)`),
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
    box.replaceChildren(
      quick ? h("p", { class: "warn-text", role: "note" }, "Modelo de prueba (modo rápido): sus cifras no son válidas. Sustitúyelo por el modelo final de Kaggle.") : "",
      h("dl", {},
        h("dt", {}, "Versión"), h("dd", {}, h("code", {}, m.version)),
        h("dt", {}, "Arquitectura"), h("dd", {}, `${m.candidate} · ensemble de 5 modelos con TTA (ONNX)`),
        h("dt", {}, "Uso previsto"), h("dd", {}, m.intended_use),
        h("dt", {}, "Datos"), h("dd", {}, `${m.data?.dataset}: ${m.data?.images} imágenes, ${m.data?.patients} pacientes (${m.data?.melanoma_patients} con melanoma)`)),
      h("h3", {}, "Rendimiento (validación cruzada 5×3 por paciente, 896 imágenes)"),
      h("div", { class: "table-wrap" }, h("table", {},
        h("caption", { class: "visually-hidden" }, "Métricas del modelo"),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Métrica"), h("th", { scope: "col", class: "num" }, "CV (media ± desv.)"), h("th", { scope: "col", class: "num" }, "Hold-out test del paper"))),
        h("tbody", {},
          ["auc", "sensibilidad", "especificidad", "vpp", "vpn"].map((k) => h("tr", {},
            h("th", { scope: "row" }, k === "auc" ? "AUC" : k === "vpp" ? "VPP" : k === "vpn" ? "VPN" : k[0].toUpperCase() + k.slice(1)),
            h("td", { class: "num" }, ms(k)),
            h("td", { class: "num" }, ho[k] != null ? num(ho[k]) + ci(k) : "—"))),
          h("tr", {}, h("th", { scope: "row" }, "Pacientes con melanoma detectados"),
            h("td", { class: "num" }, cv.pacientes_detectados ? `${num(cv.pacientes_detectados.media, 1)} / ${cv.pacientes_detectados.de}` : "—"),
            h("td", { class: "num" }, ho.pacientes_detectados || "—"))))),
      h("h3", {}, "Limitaciones"),
      h("ul", {}, (m.limitations || []).map((l) => h("li", {}, l))));
  } catch (err) {
    box.replaceChildren(h("p", { class: "empty" }, `No se pudo cargar el modelo: ${err.message}`));
  }
}

$("#result-title").setAttribute("tabindex", "-1");
$("#reset").addEventListener("click", () => {
  form.reset();
  fileInput.value = "";
  const preview = $("#image-preview");
  preview.hidden = true; preview.removeAttribute("src"); preview.alt = "";
  $("#dropzone-text").replaceChildren(h("strong", {}, "Elige una imagen"), " o arrástrala aquí",
    h("span", { class: "help" }, "JPEG o PNG · mínimo 224 px · máximo 15 MB"));
  submitBtn.disabled = true;
  hideFormError();
  $("#patient-code").focus();
});

if (DEMO) {
  document.querySelector(".disclaimer-bar").after(h("p", { class: "demo-bar", role: "status" },
    h("strong", {}, "Modo demostración. "), "Resultados simulados, sin conexión con los microservicios ni valor clínico."));
}

refreshStatus();
loadHistory();
loadModel();
setInterval(refreshStatus, 30000);
