// Informe de un análisis. Elemento central del diseño: la "lente" — la región analizada en un
// campo circular, como se ve por el dermatoscopio, con el mapa de calor dentro y un anillo
// exterior que marca la probabilidad y los dos umbrales del modelo.
import { RISK, SITES, fmtDate, h, icon, pct, svg } from "../ui.js";

const ZONES = [["superior izquierda", "superior", "superior derecha"],
               ["izquierda", "central", "derecha"],
               ["inferior izquierda", "inferior", "inferior derecha"]];

/** Reparto de la evidencia positiva (hacia melanoma) en una rejilla 3×3. */
function zoneShares(grid, [rows, cols]) {
  const split = (n) => [0, 1, 2].map((k) => [Math.round((k * n) / 3), Math.round(((k + 1) * n) / 3)]);
  const mass = split(rows).map(([r0, r1]) => split(cols).map(([c0, c1]) => {
    let s = 0;
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) s += Math.max(0, grid[r * cols + c]);
    return s;
  }));
  const total = mass.flat().reduce((a, b) => a + b, 0);
  return total > 1e-6 ? mass.map((row) => row.map((v) => v / total)) : null;
}

function heatmapCanvas(grid, [rows, cols], scale) {
  const canvas = h("canvas", { class: "lens-heat", width: cols, height: rows, "aria-hidden": "true" });
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(cols, rows);
  grid.forEach((v, i) => {
    const t = Math.min(1, Math.max(0, v / scale)) ** 1.6;
    img.data.set([255, Math.round(60 + 150 * t), Math.round(40 * (1 - t)), Math.round(175 * t)], i * 4);
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Anillo de probabilidad (SVG) con marcas en los umbrales. */
function ring(p, t, risk) {
  const R = 47, C = 2 * Math.PI * R;
  const at = (v) => {                       // punto del anillo para una probabilidad
    const a = -Math.PI / 2 + 2 * Math.PI * v;
    return [50 + R * Math.cos(a), 50 + R * Math.sin(a)];
  };
  const tick = (v, cls) => {
    const [x1, y1] = at(v); const a = -Math.PI / 2 + 2 * Math.PI * v;
    const x2 = 50 + (R + 4.5) * Math.cos(a), y2 = 50 + (R + 4.5) * Math.sin(a);
    return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  };
  return svg(`<svg class="lens-ring" viewBox="-4 -4 108 108" aria-hidden="true">
    <circle class="ring-track" cx="50" cy="50" r="${R}"/>
    <circle class="ring-value risk-${risk}" cx="50" cy="50" r="${R}" stroke-dasharray="${(C * p).toFixed(2)} ${C}" transform="rotate(-90 50 50)"/>
    ${tick(t.referral, "ring-tick tick-referral")}${tick(t.high, "ring-tick tick-high")}
  </svg>`);
}

function lens(a) {
  const src = a.crop_preview_url || (a.crop_preview_png_b64 ? `data:image/png;base64,${a.crop_preview_png_b64}` : null);
  const r = a.result, e = a.explanation;
  const view = h("div", { class: "lens-view" },
    src ? h("img", { src, alt: a.crop?.lesion_found ? "Región de la lesión analizada por el modelo"
                                                    : "Región central de la imagen (no se localizó la lesión con claridad)" })
        : h("span", { class: "lens-empty" }, "Sin vista previa"));
  let overlay = null, strong = false, shares = null;
  if (e && src) {
    shares = zoneShares(e.grid, e.shape);
    strong = Boolean(shares) && e.positive_max >= 0.5;
    overlay = heatmapCanvas(e.grid, e.shape, strong ? e.positive_max : Math.max(e.positive_max, 3));
    view.append(overlay);
  }
  return { el: h("div", { class: "lens" }, ring(r.probability, r.thresholds, r.risk), view), overlay, strong, shares };
}

function explanationText(strong, shares) {
  if (!shares || !strong) {
    return "Ninguna zona de la imagen aporta evidencia relevante hacia melanoma; la valoración se apoya en rasgos de lesión benigna.";
  }
  const [v, k] = shares.flat().map((x, i) => [x, i]).sort((x, y) => y[0] - x[0])[0];
  return `La evidencia hacia melanoma se concentra en la zona ${ZONES[Math.floor(k / 3)][k % 3]} (${pct(v, 0)} del total). Zona central: ${pct(shares[1][1], 0)}.`;
}

export function renderReport(a, { onDelete } = {}) {
  const r = a.result, risk = RISK[r.risk];
  const L = lens(a);
  const heatToggle = L.overlay ? h("button", { class: "btn btn-quiet btn-sm", type: "button", "aria-pressed": "true",
    onclick: (ev) => {
      const on = ev.currentTarget.getAttribute("aria-pressed") !== "true";
      ev.currentTarget.setAttribute("aria-pressed", String(on));
      L.overlay.hidden = !on;
      ev.currentTarget.textContent = on ? "Ocultar mapa de calor" : "Mostrar mapa de calor";
    } }, "Ocultar mapa de calor") : null;

  const zonesTable = L.shares ? h("details", { class: "disclosure" },
    h("summary", {}, "Reparto de la evidencia por zonas"),
    h("table", { class: "zones" },
      h("caption", { class: "sr-only" }, "Porcentaje de la evidencia hacia melanoma en cada zona de la región analizada"),
      h("tbody", {}, L.shares.map((row, i) => h("tr", {}, row.map((v, j) =>
        h("td", { "aria-label": `Zona ${ZONES[i][j]}: ${pct(v, 0)}` }, pct(v, 0)))))))) : null;

  const quality = a.quality && !a.quality.ok ? h("div", { class: "callout callout-warn", role: "note" },
    icon("alert"), h("div", {}, h("p", { class: "callout-title" }, "La calidad de la imagen es mejorable"),
      h("ul", {}, a.quality.warnings.map((w) => h("li", {}, w))))) : null;

  const referral = a.referral ? h("section", { class: "report-block", "aria-labelledby": "ref-title" },
    h("h3", { id: "ref-title" }, `Paquete de derivación, prioridad ${a.referral.priority}`),
    h("p", { class: "muted" }, "Marcadores genómicos que la literatura asocia al melanoma acral, para orientar el estudio de la biopsia. ",
      a.referral.genomic_markers?.disclaimer || ""),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("caption", { class: "sr-only" }, "Marcadores genómicos sugeridos"),
      h("thead", {}, h("tr", {}, ["Gen", "Alteración", "Frecuencia aproximada", "Relevancia clínica"].map((c) => h("th", { scope: "col" }, c)))),
      h("tbody", {}, (a.referral.genomic_markers?.markers || []).map((g) => h("tr", {},
        h("th", { scope: "row" }, h("em", {}, g.gene)), h("td", {}, g.alteration), h("td", {}, g.approx_frequency), h("td", {}, g.clinical_relevance))))))) : null;

  return h("article", { class: `report risk-${r.risk}`, "aria-labelledby": "report-title" },
    h("div", { class: "report-head" },
      L.el,
      h("div", { class: "report-verdict" },
        h("p", { class: `verdict-chip risk-${r.risk}` }, icon(risk.icon), risk.label),
        h("h2", { id: "report-title", class: "verdict-figure", tabindex: "-1" }, pct(r.probability)),
        h("p", { class: "verdict-caption" }, "probabilidad calibrada de melanoma"),
        h("p", { class: "verdict-message" }, r.message),
        h("dl", { class: "thresholds" },
          h("div", {}, h("dt", {}, h("span", { class: "swatch swatch-referral", "aria-hidden": "true" }), "Umbral de derivación"), h("dd", {}, pct(r.thresholds.referral))),
          h("div", {}, h("dt", {}, h("span", { class: "swatch swatch-high", "aria-hidden": "true" }), "Umbral de riesgo alto"), h("dd", {}, pct(r.thresholds.high))),
          h("div", {}, h("dt", {}, "Derivación"), h("dd", {}, r.refer ? "Recomendada" : "No necesaria"))))),
    quality,
    h("section", { class: "report-block", "aria-labelledby": "why-title" },
      h("h3", { id: "why-title" }, "¿Dónde se fija el modelo?"),
      h("p", {}, explanationText(L.strong, L.shares)),
      h("p", { class: "muted small" }, "Mapa de activación (CAM) exacto del modelo: la suma de todas las zonas da su puntuación. Es orientativo y no sustituye la valoración dermatoscópica."),
      h("div", { class: "row-actions" }, heatToggle, zonesTable)),
    referral,
    h("section", { class: "report-block report-meta", "aria-label": "Datos del análisis" },
      h("dl", { class: "meta-list" },
        h("div", {}, h("dt", {}, "Paciente"), h("dd", {}, a.patient_code || "Sin código")),
        h("div", {}, h("dt", {}, "Localización"), h("dd", {}, SITES[a.site] || a.site)),
        h("div", {}, h("dt", {}, "Fecha"), h("dd", {}, fmtDate(a.createdAt))),
        h("div", {}, h("dt", {}, "Modelo"), h("dd", {}, `${a.model || "v4"} · `, h("code", {}, a.model_version)))),
      h("div", { class: "row-actions" },
        h("button", { class: "btn btn-quiet btn-sm", type: "button", onclick: () => window.print() }, icon("print"), "Imprimir informe"),
        onDelete ? h("button", { class: "btn btn-quiet btn-sm btn-danger-text", type: "button", onclick: onDelete }, "Eliminar del historial") : null),
      h("p", { class: "disclaimer" }, a.disclaimer || "Herramienta de apoyo al triaje. No es un diagnóstico.")));
}
