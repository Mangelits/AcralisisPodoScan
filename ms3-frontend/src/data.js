// Acceso a datos: perfiles, licencias y análisis en Firestore, y llamadas al orquestador.
// Las reglas de seguridad (infra/firebase/firestore.rules) son las que deciden qué está
// permitido; aquí solo se construyen las operaciones.
import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp,
  setDoc, updateDoc, writeBatch,
} from "firebase/firestore";
import { auth, db } from "./firebase.js";

// ---------------- Sesión y perfil ----------------
export const state = { user: null, profile: null, isAdmin: false };

export async function loadSession(user) {
  state.user = user;
  const [profileSnap, adminSnap] = await Promise.all([
    getDoc(doc(db, "users", user.uid)),
    getDoc(doc(db, "admins", user.uid)).catch(() => null),
  ]);
  state.profile = profileSnap.exists() ? profileSnap.data() : null;
  state.isAdmin = Boolean(adminSnap?.exists());
  return state;
}

export async function createProfile(data) {
  const profile = { ...data, email: state.user.email, license: null, createdAt: serverTimestamp() };
  await setDoc(doc(db, "users", state.user.uid), profile);
  await loadSession(state.user);
}

export async function updateProfile(data) {
  await updateDoc(doc(db, "users", state.user.uid), { ...data, updatedAt: serverTimestamp() });
  await loadSession(state.user);
}

/** Estado de la licencia del usuario a partir de su perfil (la fecha de caducidad se calcula). */
export function licenseStatus(profile = state.profile, licenseDoc = null) {
  const lic = profile?.license;
  if (!lic?.activatedAt) return { state: "none" };
  const activated = lic.activatedAt.toDate ? lic.activatedAt.toDate() : new Date(lic.activatedAt);
  const expires = new Date(activated.getTime() + lic.days * 86400e3);
  const daysLeft = Math.ceil((expires - Date.now()) / 86400e3);
  if (licenseDoc && licenseDoc.status === "revoked") return { state: "revoked", code: lic.code, expires };
  if (daysLeft <= 0) return { state: "expired", code: lic.code, expires };
  return { state: "active", code: lic.code, expires, daysLeft, days: lic.days };
}

export async function fetchOwnLicenseDoc() {
  const code = state.profile?.license?.code;
  if (!code) return null;
  const snap = await getDoc(doc(db, "licenses", code));
  return snap.exists() ? snap.data() : null;
}

/** Activa un código de licencia: lote atómico licencia + perfil (lo validan las reglas). */
export async function activateLicense(rawCode) {
  const code = rawCode.trim().toUpperCase();
  if (!/^ACR(-[A-Z0-9]{4}){3}$/.test(code)) throw new Error("El código tiene el formato ACR-XXXX-XXXX-XXXX.");
  const ref = doc(db, "licenses", code);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Ese código de licencia no existe. Revísalo.");
  const lic = snap.data();
  if (lic.status === "revoked") throw new Error("Esa licencia está revocada.");
  if (lic.status !== "available") throw new Error("Esa licencia ya se ha activado en otra cuenta.");
  const batch = writeBatch(db);
  batch.update(ref, { status: "active", usedBy: state.user.uid, usedByEmail: state.user.email, activatedAt: serverTimestamp() });
  batch.update(doc(db, "users", state.user.uid), {
    license: { code, days: lic.days, activatedAt: serverTimestamp() }, updatedAt: serverTimestamp(),
  });
  await batch.commit();
  await loadSession(state.user);
  return licenseStatus();
}

// ---------------- Análisis ----------------
async function token() {
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}

export async function api(path, options = {}) {
  const t = await token();
  const headers = { ...(options.headers || {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) };
  let res;
  try {
    res = await fetch(`/api${path}`, { ...options, headers });
  } catch {
    throw new Error("No se puede contactar con el servidor de análisis. Comprueba que el sistema está en marcha.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    let detail = body.detail;
    if (Array.isArray(detail)) detail = "Revisa los datos del formulario (el código de paciente solo admite letras, números y guiones).";
    throw new Error(detail || `Error ${res.status}`);
  }
  return body;
}

/** Envía la imagen al orquestador y guarda el informe en el historial del colegiado. */
export async function runAnalysis(formData) {
  const analysis = await api("/analyze", { method: "POST", body: formData });
  const { id, created_at: _ignored, ...rest } = analysis;
  const ref = doc(collection(db, "users", state.user.uid, "analyses"), id);
  await setDoc(ref, { ...rest, createdAt: serverTimestamp() });
  return { id, ...rest, createdAt: new Date() };
}

export async function listAnalyses(max = 200) {
  const q = query(collection(db, "users", state.user.uid, "analyses"), orderBy("createdAt", "desc"), limit(max));
  return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function deleteAnalysis(id) {
  await deleteDoc(doc(db, "users", state.user.uid, "analyses", id));
}

// ---------------- Administración ----------------
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // sin 0/O ni 1/I para evitar confusiones
function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `ACR-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export async function createLicense(days, note) {
  const code = newCode();
  await setDoc(doc(db, "licenses", code), {
    days: Number(days), status: "available", note: note || "", createdAt: serverTimestamp(), createdBy: state.user.uid,
  });
  return code;
}

export async function listLicenses() {
  const q = query(collection(db, "licenses"), orderBy("createdAt", "desc"));
  return (await getDocs(q)).docs.map((d) => ({ code: d.id, ...d.data() }));
}

export const setLicenseStatus = (code, status) => updateDoc(doc(db, "licenses", code), { status });
export const deleteLicense = (code) => deleteDoc(doc(db, "licenses", code));

export async function listUsers() {
  return (await getDocs(collection(db, "users"))).docs.map((d) => ({ uid: d.id, ...d.data() }));
}
