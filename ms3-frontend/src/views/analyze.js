// Nuevo análisis: datos del paciente, imagen y resultado (la lente).
import { api, runAnalysis, state } from "../data.js";
import { SITES, h, icon, select, field, toast } from "../ui.js";
import { licenseNotice } from "./dashboard.js";
import { renderReport } from "./report.js";
import { ctx } from "./shell.js";

export function renderAnalyze(main) {
  const licensed = ctx.license.state === "active";
  const error = h("p", { class: "form-error", role: "alert", hidden: true });
  const fileInput = h("input", { type: "file", name: "image", accept: "image/jpeg,image/png", class: "sr-only", required: true });
  const preview = h("img", { class: "drop-preview", alt: "", hidden: true });
  const dropText = h("span", { class: "drop-text" }, h("strong", {}, "Elige una imagen"), " o arrástrala aquí",
    h("span", { class: "help" }, "JPEG o PNG, mínimo 224 px por lado, máximo 15 MB"));
  const drop = h("label", { class: "drop", "aria-describedby": "capture-guide" }, fileInput, preview, icon("upload", "ico drop-ico"), dropText);
  const submit = h("button", { class: "btn btn-primary", type: "submit", disabled: true }, "Analizar lesión");
  const result = h("section", { class: "result-area", "aria-live": "polite", "aria-busy": "false", "aria-label": "Resultado" },
    h("div", { class: "result-empty" },
      h("p", {}, "El informe aparecerá aquí."),
      h("p", { class: "muted" }, "Verás el riesgo, la probabilidad calibrada, dónde se fija el modelo y, si procede, el paquete de derivación.")));

  const setFile = (file) => {
    error.hidden = true;
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) { error.textContent = "Formato no admitido: usa una imagen JPEG o PNG."; error.hidden = false; return; }
    const dt = new DataTransfer(); dt.items.add(file); fileInput.files = dt.files;
    preview.src = URL.createObjectURL(file); preview.alt = `Vista previa de ${file.name}`; preview.hidden = false;
    drop.classList.add("has-file");
    dropText.replaceChildren(h("strong", {}, file.name), h("span", { class: "help" }, `${(file.size / 1048576).toFixed(1)} MB. Pulsa para cambiarla.`));
    submit.disabled = !licensed;
  };
  fileInput.addEventListener("change", () => setFile(fileInput.files[0]));
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove("is-over")));
  drop.addEventListener("drop", (e) => { e.preventDefault(); setFile(e.dataTransfer.files[0]); });

  // Modelos: el principal siempre; los opcionales (p. ej. v5) solo si el servidor los tiene cargados.
  const modelSelect = h("select", { name: "model" }, h("option", { value: "v4" }, "v4 · principal (recomendado)"));
  const modelHelp = h("p", { class: "help", id: "an-model-help" }, "El modelo principal es el validado para la consulta.");
  modelSelect.setAttribute("aria-describedby", "an-model-help");
  api("/models").then((info) => {
    const extra = info.available.filter((m) => m.name !== info.default);
    for (const m of extra) {
      modelSelect.append(h("option", { value: m.name }, `${m.name} · alternativo, experimental`));
    }
    if (extra.length) modelHelp.textContent = "Los modelos alternativos sirven para comparar. Su resultado no sustituye al principal: el de la validación externa no ha superado al v4.";
  }).catch(() => {});

  const form = h("form", { class: "analyze-form", novalidate: true },
    field("an-model", "Modelo", modelSelect), modelHelp,
    field("an-patient", "Código de paciente", h("input", { name: "patient_code", maxlength: "40", pattern: "[A-Za-z0-9_\\-]*", autocomplete: "off", placeholder: "P-0042" }),
      "Un seudónimo: letras, números y guiones. Nunca el nombre del paciente."),
    field("an-site", "Localización", select("site", SITES, state.profile.defaultSite || "planta")),
    h("div", { class: "field" }, h("span", { class: "label" }, "Imagen dermatoscópica"), drop),
    h("details", { class: "disclosure", id: "capture-guide" },
      h("summary", {}, "Cómo hacer una buena captura"),
      h("ul", {},
        h("li", {}, "Usa dermatoscopio: el modelo se entrenó con imágenes dermatoscópicas."),
        h("li", {}, "Centra la lesión y deja que ocupe buena parte del campo."),
        h("li", {}, "Luz uniforme, sin reflejos; mantén el dispositivo quieto."),
        h("li", {}, "Limpia la zona de restos y pelos sobre la lesión."))),
    error, submit);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    const code = form.elements.patient_code;
    if (!code.checkValidity()) { error.textContent = "El código de paciente solo admite letras, números y guiones."; error.hidden = false; code.focus(); return; }
    if (!fileInput.files[0]) { error.textContent = "Elige primero una imagen."; error.hidden = false; return; }
    submit.disabled = true; submit.textContent = "Analizando…";
    result.setAttribute("aria-busy", "true");
    result.replaceChildren(h("div", { class: "result-loading" }, h("span", { class: "pulse", "aria-hidden": "true" }), h("p", {}, "Analizando la imagen…")));
    try {
      const analysis = await runAnalysis(new FormData(form));
      result.replaceChildren(renderReport({ ...analysis, crop_preview_url: null }));
      result.querySelector("#report-title")?.focus();
      toast("Análisis guardado en tu historial");
    } catch (err) {
      result.replaceChildren(h("div", { class: "callout callout-error", role: "alert" }, icon("alert"), h("p", {}, err.message)));
    } finally {
      result.setAttribute("aria-busy", "false");
      submit.disabled = !licensed; submit.textContent = "Analizar lesión";
    }
  });

  if (!licensed) form.querySelectorAll("input, select, button").forEach((el) => { el.disabled = true; });

  main.replaceChildren(
    h("div", { class: "page-head" }, h("h1", { tabindex: "-1" }, "Nuevo análisis"),
      h("p", { class: "lede" }, "La imagen se procesa en el servidor del centro; el informe se guarda solo en tu historial.")),
    ...[licenseNotice()].filter(Boolean),
    h("div", { class: "analyze-layout" }, form, result));
}
