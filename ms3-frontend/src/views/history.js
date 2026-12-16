// Historial del colegiado: tabla filtrable, evolución por paciente e informe seleccionado.
import { deleteAnalysis, listAnalyses } from "../data.js";
import { RISK, SITES, fmtDate, h, pct, svg, toast } from "../ui.js";
import { renderReport } from "./report.js";

function trend(items, code) {
  const pts = [...items].reverse();
  if (pts.length < 2) return null;
  const W = 640, H = 120, pad = 14;
  const x = (i) => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const y = (p) => H - pad - p * (H - 2 * pad);
  const path = pts.map((a, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(a.result.probability).toFixed(1)}`).join(" ");
  const thr = pts.at(-1).result.thresholds.referral;
  const first = pts[0].result.probability, last = pts.at(-1).result.probability;
  return h("figure", { class: "trend" },
    svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <line class="trend-thr" x1="0" x2="${W}" y1="${y(thr)}" y2="${y(thr)}"/>
      <path class="trend-line" d="${path}"/>
      ${pts.map((a, i) => `<circle class="trend-pt risk-${a.result.risk}" cx="${x(i)}" cy="${y(a.result.probability)}" r="5"/>`).join("")}
    </svg>`),
    h("figcaption", {}, `Evolución de ${code}: de ${pct(first)} a ${pct(last)} en ${pts.length} análisis. La línea discontinua es el umbral de derivación.`));
}

export async function renderHistory(main) {
  let items = await listAnalyses();
  const selectedId = location.hash.split("/")[2] || null;
  const filterInput = h("input", { type: "search", id: "hist-filter", placeholder: "Código de paciente", autocomplete: "off" });
  const body = h("div", {});
  const detail = h("section", { class: "history-detail", "aria-label": "Informe seleccionado" });

  const open = (a) => {
    detail.replaceChildren(renderReport(a, { onDelete: async () => {
      if (!confirm("¿Eliminar este análisis de tu historial? No se puede deshacer.")) return;
      await deleteAnalysis(a.id);
      items = items.filter((x) => x.id !== a.id);
      detail.replaceChildren(); draw(); toast("Análisis eliminado");
    } }));
    detail.querySelector("#report-title")?.focus();
  };

  function draw() {
    const code = filterInput.value.trim();
    const shown = code ? items.filter((a) => (a.patient_code || "").toLowerCase() === code.toLowerCase()) : items;
    if (!items.length) {
      body.replaceChildren(h("p", { class: "empty" }, "Tu historial está vacío. Los análisis que hagas se guardarán aquí. ",
        h("a", { href: "#/analizar" }, "Hacer un análisis")));
      return;
    }
    body.replaceChildren(...[
      code ? trend(shown, code) : null,
      shown.length ? h("div", { class: "table-wrap" }, h("table", { class: "data data-hover" },
        h("caption", { class: "sr-only" }, "Tus análisis, del más reciente al más antiguo"),
        h("thead", {}, h("tr", {}, ["Fecha", "Paciente", "Localización", "Riesgo", "Probabilidad", ""].map((c, i) =>
          h("th", { scope: "col", class: i === 4 ? "num" : null }, c || h("span", { class: "sr-only" }, "Acciones"))))),
        h("tbody", {}, shown.map((a) => h("tr", {},
          h("td", {}, fmtDate(a.createdAt)),
          h("td", {}, a.patient_code || "—"),
          h("td", {}, SITES[a.site] || a.site),
          h("td", {}, h("span", { class: `risk-tag risk-${a.result.risk}` }, RISK[a.result.risk].short)),
          h("td", { class: "num" }, pct(a.result.probability)),
          h("td", {}, h("button", { class: "btn btn-link btn-sm", type: "button",
            "aria-label": `Abrir el informe del ${fmtDate(a.createdAt)}`, onclick: () => open(a) }, "Ver informe")))))))
        : h("p", { class: "empty" }, `No hay análisis del paciente «${code}».`)].filter(Boolean));
  }

  main.replaceChildren(
    h("div", { class: "page-head" }, h("h1", { tabindex: "-1" }, "Historial"),
      h("p", { class: "lede" }, `${items.length} análisis guardados en tu cuenta. Solo tú puedes verlos.`)),
    h("form", { class: "toolbar", role: "search", onsubmit: (e) => { e.preventDefault(); draw(); } },
      h("label", { for: "hist-filter" }, "Filtrar por paciente"), filterInput,
      h("button", { class: "btn btn-quiet", type: "submit" }, "Filtrar"),
      h("button", { class: "btn btn-link", type: "button", onclick: () => { filterInput.value = ""; draw(); } }, "Quitar filtro")),
    body, detail);
  draw();
  const pre = selectedId && items.find((a) => a.id === selectedId);
  if (pre) open(pre);
}
