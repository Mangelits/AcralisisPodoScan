// Administración: emitir, revocar y consultar licencias, y ver los colegiados registrados.
// Solo visible para cuentas con documento admins/{uid}; las reglas de Firestore lo imponen igual.
import { createLicense, deleteLicense, listLicenses, listUsers, setLicenseStatus } from "../data.js";
import { authMessage } from "../firebase.js";
import { ROLES, fmtDate, h, icon, select, toast, toDate } from "../ui.js";

const DURATIONS = { 30: "30 días", 90: "90 días", 180: "6 meses", 365: "1 año" };
const STATUS = { available: "Disponible", active: "Activa", revoked: "Revocada" };

function expiresOf(l) {
  const a = toDate(l.activatedAt);
  return a ? new Date(a.getTime() + l.days * 86400e3) : null;
}

function effectiveStatus(l) {
  const exp = expiresOf(l);
  return l.status === "active" && exp && exp < new Date() ? "expired" : l.status;
}

export async function renderAdmin(main) {
  const [licenses, users] = await Promise.all([listLicenses(), listUsers()]);
  let filter = "all";

  const issued = h("div", { class: "issued", "aria-live": "polite" });
  const err = h("p", { class: "form-error", role: "alert", hidden: true });
  const createForm = h("form", { class: "inline-form issue-form", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "lic-days" }, "Duración"), Object.assign(select("days", DURATIONS, "365"), { id: "lic-days" })),
    h("div", { class: "field field-grow" }, h("label", { for: "lic-note" }, "Nota interna (opcional)"),
      h("input", { id: "lic-note", name: "note", maxlength: "120", placeholder: "Clínica, persona o pedido" })),
    h("button", { class: "btn btn-primary", type: "submit" }, icon("plus"), "Emitir licencia"));
  createForm.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true;
    try {
      const code = await createLicense(createForm.elements.days.value, createForm.elements.note.value.trim());
      issued.replaceChildren(h("div", { class: "issued-code" },
        h("p", {}, "Licencia emitida. Envía este código al colegiado; lo activará en «Mi cuenta»."),
        h("p", { class: "code-line" }, h("code", {}, code),
          h("button", { class: "btn btn-quiet btn-sm", type: "button", onclick: async () => {
            await navigator.clipboard.writeText(code); toast("Código copiado");
          } }, icon("copy"), "Copiar"))));
      createForm.elements.note.value = "";
      licenses.unshift({ code, days: Number(createForm.elements.days.value), status: "available", note: "", createdAt: new Date() });
      drawLicenses();
    } catch (e2) { err.textContent = authMessage(e2); err.hidden = false; }
  });

  const userByUid = Object.fromEntries(users.map((u) => [u.uid, u]));
  const licBody = h("div", {});
  const counts = () => {
    const c = { all: licenses.length, available: 0, active: 0, expired: 0, revoked: 0 };
    licenses.forEach((l) => { c[effectiveStatus(l)]++; });
    return c;
  };
  const filters = h("div", { class: "segmented", role: "group", "aria-label": "Filtrar licencias" });

  async function act(l, action) {
    try {
      if (action === "revoke") await setLicenseStatus(l.code, "revoked"), (l.status = "revoked");
      if (action === "restore") { const s = l.usedBy ? "active" : "available"; await setLicenseStatus(l.code, s); l.status = s; }
      if (action === "delete") {
        if (!confirm(`¿Eliminar la licencia ${l.code}? Aún no se ha usado; no se puede deshacer.`)) return;
        await deleteLicense(l.code); licenses.splice(licenses.indexOf(l), 1);
      }
      toast({ revoke: "Licencia revocada", restore: "Licencia restablecida", delete: "Licencia eliminada" }[action]);
      drawLicenses();
    } catch (e) { toast(authMessage(e), "error"); }
  }

  function drawLicenses() {
    const c = counts();
    filters.replaceChildren(...[["all", "Todas"], ["available", "Disponibles"], ["active", "Activas"], ["expired", "Caducadas"], ["revoked", "Revocadas"]].map(([k, label]) =>
      h("button", { type: "button", class: "seg-btn", "aria-pressed": String(filter === k), onclick: () => { filter = k; drawLicenses(); } }, `${label} (${c[k]})`)));
    const rows = licenses.filter((l) => filter === "all" || effectiveStatus(l) === filter);
    licBody.replaceChildren(rows.length ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("caption", { class: "sr-only" }, "Licencias emitidas"),
      h("thead", {}, h("tr", {}, ["Código", "Estado", "Duración", "Colegiado", "Activada", "Caduca", "Nota", ""].map((t) =>
        h("th", { scope: "col" }, t || h("span", { class: "sr-only" }, "Acciones"))))),
      h("tbody", {}, rows.map((l) => {
        const st = effectiveStatus(l), u = userByUid[l.usedBy];
        return h("tr", {},
          h("th", { scope: "row" }, h("code", {}, l.code)),
          h("td", {}, h("span", { class: `lic-chip lic-${st === "available" ? "none" : st}` }, st === "expired" ? "Caducada" : STATUS[l.status])),
          h("td", {}, DURATIONS[l.days] || `${l.days} días`),
          h("td", {}, u ? `${u.displayName} (${u.email})` : l.usedByEmail || "—"),
          h("td", {}, l.activatedAt ? fmtDate(l.activatedAt, false) : "—"),
          h("td", {}, expiresOf(l) ? expiresOf(l).toLocaleDateString("es-ES") : "—"),
          h("td", {}, l.note || "—"),
          h("td", { class: "cell-actions" },
            l.status !== "revoked" ? h("button", { class: "btn btn-link btn-sm btn-danger-text", type: "button", onclick: () => act(l, "revoke") }, "Revocar") : null,
            l.status === "revoked" ? h("button", { class: "btn btn-link btn-sm", type: "button", onclick: () => act(l, "restore") }, "Restablecer") : null,
            l.status === "available" ? h("button", { class: "btn btn-link btn-sm", type: "button", onclick: () => act(l, "delete") }, "Eliminar") : null));
      }))))
      : h("p", { class: "empty" }, filter === "all" ? "Aún no has emitido ninguna licencia." : "No hay licencias en este estado."));
  }

  const usersTable = users.length ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
    h("caption", { class: "sr-only" }, "Colegiados registrados"),
    h("thead", {}, h("tr", {}, ["Nombre", "Correo", "Profesión", "Nº colegiado", "Centro", "Licencia"].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, users.sort((a, b) => (a.displayName || "").localeCompare(b.displayName || "")).map((u) => {
      const l = licenses.find((x) => x.code === u.license?.code);
      const st = l ? effectiveStatus(l) : "none";
      return h("tr", {},
        h("th", { scope: "row" }, u.displayName), h("td", {}, u.email), h("td", {}, ROLES[u.role] || u.role),
        h("td", {}, u.colegiadoNumber || "—"), h("td", {}, u.center || "—"),
        h("td", {}, h("span", { class: `lic-chip lic-${st === "available" ? "none" : st}` },
          st === "active" ? `Activa hasta ${expiresOf(l).toLocaleDateString("es-ES")}`
            : { none: "Sin licencia", expired: "Caducada", revoked: "Revocada", available: "Sin licencia" }[st])));
    }))))
    : h("p", { class: "empty" }, "Todavía no se ha registrado ningún colegiado.");

  main.replaceChildren(
    h("div", { class: "page-head" }, h("h1", { tabindex: "-1" }, "Administración"),
      h("p", { class: "lede" }, "Emite licencias por tiempo y gestiona quién puede analizar. Los colegiados las activan desde su cuenta.")),
    h("section", { class: "panel", "aria-labelledby": "issue-title" },
      h("h2", { id: "issue-title" }, "Emitir una licencia"), createForm, err, issued),
    h("section", { class: "section", "aria-labelledby": "lic-list-title" },
      h("div", { class: "section-head" }, h("h2", { id: "lic-list-title" }, "Licencias"), filters), licBody),
    h("section", { class: "section", "aria-labelledby": "users-title" },
      h("div", { class: "section-head" }, h("h2", { id: "users-title" }, `Colegiados (${users.length})`)), usersTable));
  drawLicenses();
}
