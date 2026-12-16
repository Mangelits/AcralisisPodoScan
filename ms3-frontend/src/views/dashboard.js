// Panel: saludo, estado de la licencia, acceso al análisis y actividad reciente.
import { listAnalyses, state } from "../data.js";
import { RISK, SITES, fmtDate, h, icon, pct } from "../ui.js";
import { ctx } from "./shell.js";

function greeting() {
  const hour = new Date().getHours();
  return hour < 13 ? "Buenos días" : hour < 21 ? "Buenas tardes" : "Buenas noches";
}

export function licenseNotice() {
  const l = ctx.license;
  if (l.state === "active") {
    return l.daysLeft <= 15 ? h("div", { class: "callout callout-warn" }, icon("key"),
      h("p", {}, `Tu licencia caduca en ${l.daysLeft} días (${l.expires.toLocaleDateString("es-ES")}). `,
        h("a", { href: "#/cuenta" }, "Activa un código nuevo"), " para no perder el acceso al análisis.")) : null;
  }
  const why = { none: "Todavía no has activado ninguna licencia.", expired: "Tu licencia ha caducado.",
                revoked: "El administrador ha revocado tu licencia." }[l.state];
  return h("div", { class: "callout callout-error" }, icon("key"),
    h("p", {}, `${why} Sin licencia puedes consultar tu historial, pero no analizar imágenes nuevas. `,
      h("a", { href: "#/cuenta" }, "Activar un código de licencia")));
}

export async function renderDashboard(main) {
  const first = state.profile.displayName.split(/\s+/)[0];
  const items = await listAnalyses(60);
  const since = Date.now() - 30 * 86400e3;
  const recent = items.filter((a) => a.createdAt?.toDate?.().getTime() >= since);
  const count = (r) => recent.filter((a) => a.result?.risk === r).length;

  main.replaceChildren(
    h("div", { class: "page-head" },
      h("h1", { tabindex: "-1" }, `${greeting()}, ${first}.`),
      h("p", { class: "lede" }, state.profile.center ? `${state.profile.center}. ` : "",
        ctx.license.state === "active" ? `Licencia activa hasta el ${ctx.license.expires.toLocaleDateString("es-ES", { dateStyle: "long" })}.` : "")),
    ...[licenseNotice()].filter(Boolean),
    h("section", { class: "dash-grid" },
      h("div", { class: "dash-start" },
        h("h2", {}, "Analizar una lesión"),
        h("p", {}, "Sube una imagen dermatoscópica de la planta, la palma o la uña. El informe llega en menos de un segundo y queda guardado en tu historial."),
        h("a", { class: `btn btn-primary${ctx.license.state === "active" ? "" : " is-disabled"}`, href: "#/analizar",
          "aria-disabled": ctx.license.state === "active" ? null : "true" }, icon("scan"), "Nuevo análisis")),
      h("div", { class: "dash-month" },
        h("h2", {}, "Últimos 30 días"),
        recent.length
          ? h("ul", { class: "month-list" },
              ["high", "medium", "low"].map((r) => h("li", { class: `risk-${r}` },
                h("span", { class: "month-n" }, String(count(r))), h("span", {}, RISK[r].label.toLowerCase()))))
          : h("p", { class: "muted" }, "Sin análisis en los últimos 30 días."))),
    h("section", { class: "section", "aria-labelledby": "recent-title" },
      h("div", { class: "section-head" }, h("h2", { id: "recent-title" }, "Análisis recientes"),
        items.length ? h("a", { href: "#/historial" }, "Ver todo el historial") : null),
      items.length ? h("ul", { class: "recent-list" }, items.slice(0, 6).map((a) =>
        h("li", {}, h("a", { href: `#/historial/${a.id}`, class: "recent-item" },
          h("span", { class: `risk-dot risk-${a.result.risk}`, "aria-hidden": "true" }),
          h("span", { class: "recent-main" }, h("strong", {}, a.patient_code || "Sin código de paciente"),
            h("span", { class: "muted" }, `${SITES[a.site] || a.site}, ${fmtDate(a.createdAt)}`)),
          h("span", { class: "recent-risk" }, `${RISK[a.result.risk].short}, ${pct(a.result.probability)}`)))))
        : h("p", { class: "empty" }, "Aún no has hecho ningún análisis. Empieza con ", h("a", { href: "#/analizar" }, "un análisis nuevo"), ".")));
}
