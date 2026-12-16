// Modelo: qué es, cómo se ha evaluado y sus límites.
import { api } from "../data.js";
import { h, num } from "../ui.js";

export async function renderModel(main) {
  const m = await api("/model");
  const cv = m.metrics?.principal_cv_896 || {};
  const ho = m.metrics?.holdout_paper_test || {};
  const ms = (k) => (cv[k] ? `${num(cv[k].media)} ± ${num(cv[k].std)}` : "—");
  const ci = (k) => (ho.ic95_por_paciente?.[k] ? ` (IC95 ${num(ho.ic95_por_paciente[k][0], 2)} a ${num(ho.ic95_por_paciente[k][1], 2)})` : "");
  const names = { auc: "AUC", sensibilidad: "Sensibilidad", especificidad: "Especificidad", vpp: "Valor predictivo positivo", vpn: "Valor predictivo negativo" };

  main.replaceChildren(
    h("div", { class: "page-head" }, h("h1", { tabindex: "-1" }, "El modelo"),
      h("p", { class: "lede" }, m.intended_use)),
    h("section", { class: "panel" },
      h("dl", { class: "meta-list meta-wide" },
        h("div", {}, h("dt", {}, "Versión"), h("dd", {}, h("code", {}, m.version))),
        h("div", {}, h("dt", {}, "Arquitectura"), h("dd", {}, "Conjunto de 5 redes EfficientNet-B0 con aumento en test (4 volteos), servido en ONNX")),
        h("div", {}, h("dt", {}, "Datos de entrenamiento"), h("dd", {}, `${m.data?.dataset}: ${m.data?.images} imágenes de ${m.data?.patients} pacientes, ${m.data?.melanoma_patients} con melanoma`)))),
    h("section", { class: "section", "aria-labelledby": "perf-title" },
      h("h2", { id: "perf-title" }, "Rendimiento"),
      h("p", { class: "muted" }, "Validación cruzada 5×3 agrupada por paciente sobre las 896 imágenes, y evaluación única sobre el conjunto de prueba del artículo original."),
      h("div", { class: "table-wrap" }, h("table", { class: "data" },
        h("caption", { class: "sr-only" }, "Métricas del modelo"),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Métrica"), h("th", { scope: "col", class: "num" }, "Validación cruzada"), h("th", { scope: "col", class: "num" }, "Prueba independiente"))),
        h("tbody", {},
          Object.entries(names).map(([k, label]) => h("tr", {}, h("th", { scope: "row" }, label),
            h("td", { class: "num" }, ms(k)), h("td", { class: "num" }, ho[k] != null ? num(ho[k]) + ci(k) : "—"))),
          h("tr", {}, h("th", { scope: "row" }, "Pacientes con melanoma detectados"),
            h("td", { class: "num" }, cv.pacientes_detectados ? `${num(cv.pacientes_detectados.media, 1)} de ${cv.pacientes_detectados.de}` : "—"),
            h("td", { class: "num" }, ho.pacientes_detectados ? ho.pacientes_detectados.replace("/", " de ") : "—")))))),
    h("section", { class: "section", "aria-labelledby": "lim-title" },
      h("h2", { id: "lim-title" }, "Límites"),
      h("ul", { class: "plain-list" }, (m.limitations || []).map((l) => h("li", {}, l)))));
}
