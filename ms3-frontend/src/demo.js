// Modo demostración: respuestas simuladas del orquestador para ver y retocar la interfaz sin
// tener los microservicios levantados. Se activa con ?demo en la URL o VITE_DEMO=1.
// Las cifras son ficticias y la interfaz lo indica en todo momento.

const THRESHOLDS = { referral: 0.12, high: 0.45 };
const MARKERS = {
  disclaimer: "Datos de demostración.",
  markers: [
    { gene: "KIT", alteration: "mutación / amplificación", approx_frequency: "10-20 %", clinical_relevance: "Diana de inhibidores de KIT en casos seleccionados." },
    { gene: "NRAS", alteration: "mutación", approx_frequency: "10-20 %", clinical_relevance: "Vía MAPK." },
    { gene: "BRAF", alteration: "mutación", approx_frequency: "10-25 %", clinical_relevance: "Diana de inhibidores BRAF/MEK si está presente." },
    { gene: "CCND1", alteration: "amplificación", approx_frequency: "15-30 %", clinical_relevance: "Alteración del número de copias característica." },
  ],
};
const history = [];
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// Mancha gaussiana desplazada del centro: solo para ver el aspecto del mapa de calor.
function fakeCam(probability) {
  const n = 7, amp = (probability - 0.15) * 30, grid = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    grid.push(Math.round(amp * Math.exp(-((r - 2.5) ** 2 + (c - 3.8) ** 2) / 3) * 1000) / 1000);
  }
  return { grid, shape: [n, n], positive_max: Math.max(0, ...grid), method: "demo" };
}

function fakeAnalysis({ patient_code, site, probability, previewUrl, created_at }) {
  const risk = probability >= THRESHOLDS.high ? "high" : probability >= THRESHOLDS.referral ? "medium" : "low";
  const message = {
    low: "Seguimiento habitual; reevaluar si la lesión cambia de tamaño, forma o color.",
    medium: "Se recomienda derivación a dermatología para valoración.",
    high: "Se recomienda derivación preferente a dermatología/oncología.",
  }[risk];
  return {
    id: crypto.randomUUID().replaceAll("-", ""),
    created_at: created_at || new Date().toISOString(),
    patient_code: patient_code || null,
    site: site || "planta",
    quality: probability > 0.7 ? { ok: false, warnings: ["Imagen posiblemente desenfocada: mantén el dispositivo estable."] } : { ok: true, warnings: [] },
    crop: { lesion_found: true },
    crop_preview_url: previewUrl || null,
    result: { probability, risk, refer: risk !== "low", message, thresholds: THRESHOLDS },
    explanation: fakeCam(probability),
    referral: risk !== "low" ? { recommended: true, priority: risk === "high" ? "preferente" : "ordinaria", genomic_markers: MARKERS } : null,
    model_version: "demo",
    timings: { total_ms: 320 },
    disclaimer: "MODO DEMOSTRACIÓN · resultados simulados, sin valor clínico.",
  };
}

// Un paciente de ejemplo con evolución en el tiempo (para ver el gráfico longitudinal).
[0.06, 0.09, 0.21, 0.52].forEach((p, i) =>
  history.push(fakeAnalysis({ patient_code: "DEMO-01", site: "planta", probability: p,
    created_at: new Date(Date.now() - (4 - i) * 30 * 86400e3).toISOString() })));

export async function demoApi(path, options = {}) {
  await delay(path === "/analyze" ? 900 : 150);
  if (path === "/health") {
    return { status: "ok", services: { "ms4-modelo": { status: "ok", model_version: "demo" } } };
  }
  if (path === "/model") {
    return {
      version: "demo", candidate: "A_b0_224", intended_use: "Apoyo a la decisión de derivación en podología. NO diagnostica.",
      data: { dataset: "DERM12345 (subconjunto acral)", images: 896, patients: 351, melanoma_patients: 24 },
      metrics: {
        principal_cv_896: { auc: { media: 0.98, std: 0.003 }, sensibilidad: { media: 0.92, std: 0.03 }, especificidad: { media: 0.94, std: 0.02 },
                            vpp: { media: 0.75, std: 0.05 }, vpn: { media: 0.98, std: 0.01 }, pacientes_detectados: { media: 23, de: 24 } },
        holdout_paper_test: { auc: 0.915, sensibilidad: 0.821, especificidad: 0.967, vpp: 0.82, vpn: 0.97, pacientes_detectados: "6/8",
                              ic95_por_paciente: { auc: [0.72, 1.0], sensibilidad: [0.53, 1.0], especificidad: [0.92, 1.0] } },
      },
      limitations: ["Datos de demostración: estas cifras son ilustrativas."],
    };
  }
  if (path.startsWith("/analyses")) {
    const code = new URLSearchParams(path.split("?")[1] || "").get("patient_code");
    const items = history.filter((a) => !code || a.patient_code === code).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { items, backend: "demo" };
  }
  if (path === "/analyze") {
    const form = options.body;
    const file = form.get("image");
    const analysis = fakeAnalysis({ patient_code: form.get("patient_code"), site: form.get("site"),
      probability: Math.round(Math.random() * 90 + 2) / 100, previewUrl: URL.createObjectURL(file) });
    history.push(analysis);
    return analysis;
  }
  throw new Error(`Ruta de demostración desconocida: ${path}`);
}
