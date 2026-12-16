"""Validación externa del modelo congelado con imágenes acrales del ISIC Archive (fuera de DERM12345).

Protocolo: docs/validacion_externa.md. Pasos (reanudables):

    python scripts/validation/external_isic.py fetch      # consulta la API, excluye DERM12345, descarga
    python scripts/validation/external_isic.py evaluate   # modelo de models/ → métricas, figuras, informe
    python scripts/validation/external_isic.py all        # ambos (por defecto)

Opciones: --limit N (prueba rápida con N imágenes por clase), --out CARPETA, --workers N.
Resultados en docs/defensa/resultados/externa/ (informe JSON, predicciones CSV, figuras).
Requiere: numpy, pillow, opencv-python-headless, onnx, onnxruntime, matplotlib.
"""
import argparse
import csv
import importlib.util
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
API = "https://api.isic-archive.com/api/v2/images/search/"
USER_AGENT = "acralis-ai-external-validation/1.0"
SITES = ["acral palms or soles", "acral NOS"]
CLASSES = {"Malignant": 1, "Benign": 0}
DEFAULT_DATA = ROOT / "data" / "raw" / "isic_acral_external"
DEFAULT_OUT = ROOT / "docs" / "defensa" / "resultados" / "externa"


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def http_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            if attempt == 5:
                raise
            time.sleep(2 ** attempt)


def download(url: str, dst: Path) -> bool:
    if dst.exists() and dst.stat().st_size > 0:
        return True
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            tmp = dst.with_suffix(".part")
            tmp.write_bytes(data)
            tmp.replace(dst)
            return True
        except Exception:
            time.sleep(2 ** attempt)
    return False


# ----------------------------------------------------------------------------- fetch
def fetch(data_dir: Path, limit: int | None, workers: int, derm_csv: Path | None = None) -> list[dict]:
    """Descarga el conjunto externo; devuelve sus metadatos (también en data_dir/metadata.csv)."""
    img_dir = data_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    derm_csv = derm_csv or ROOT / "data" / "raw" / "derm12345" / "derm12345.csv"
    if not derm_csv.exists():
        sys.exit(f"Falta {derm_csv}: ejecuta antes scripts/datasets/download_derm12345.py")
    with open(derm_csv, newline="", encoding="utf-8") as f:
        excluded = {row["isic_id"] for row in csv.DictReader(f)}
    print(f"Excluidas {len(excluded)} imágenes de DERM12345")

    rows, seen = [], set()
    for site in SITES:
        for diag, target in CLASSES.items():
            q = (f'anatom_site_special:"{site}" AND image_type:dermoscopic '
                 f'AND melanocytic:true AND diagnosis_1:{diag}')
            url = API + "?" + urllib.parse.urlencode({"query": q, "limit": 100})
            n_site = 0
            while url:
                page = http_json(url)
                for r in page["results"]:
                    iid = r["isic_id"]
                    if iid in excluded or iid in seen:
                        continue
                    c = r["metadata"].get("clinical", {})
                    a = r["metadata"].get("acquisition", {})
                    seen.add(iid)
                    rows.append({
                        "isic_id": iid, "target": target, "site": site,
                        "diagnosis_1": c.get("diagnosis_1"), "diagnosis_2": c.get("diagnosis_2"),
                        "diagnosis_3": c.get("diagnosis_3"), "confirm": c.get("diagnosis_confirm_type"),
                        "patient_id": c.get("patient_id"), "lesion_id": c.get("lesion_id"),
                        "attribution": r.get("attribution"), "license": r.get("copyright_license"),
                        "width": a.get("pixels_x"), "height": a.get("pixels_y"),
                        "url": r["files"]["full"]["url"],
                    })
                    n_site += 1
                url = page.get("next")
                if limit and n_site >= limit:
                    break
            print(f"  {site} · {diag}: {n_site} imágenes nuevas")

    if limit:  # prueba rápida: N por clase
        by_class = {0: [], 1: []}
        for r in rows:
            if len(by_class[r["target"]]) < limit:
                by_class[r["target"]].append(r)
        rows = by_class[0] + by_class[1]

    print(f"Descargando {len(rows)} imágenes en {img_dir} …")
    ok = 0
    with ThreadPoolExecutor(workers) as pool:
        futs = {pool.submit(download, r["url"], img_dir / f"{r['isic_id']}.jpg"): r for r in rows}
        for i, fut in enumerate(as_completed(futs), 1):
            futs[fut]["downloaded"] = fut.result()
            ok += fut.result()
            if i % 100 == 0 or i == len(rows):
                print(f"  {i}/{len(rows)}", flush=True)
    rows = [r for r in rows if r.get("downloaded")]
    with open(data_dir / "metadata.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=[k for k in rows[0] if k != "downloaded"], extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    print(f"Hecho: {ok} descargadas → {data_dir / 'metadata.csv'}")
    return rows


# -------------------------------------------------------------------------- evaluate
def roc_auc(y, p) -> float:
    y, p = np.asarray(y), np.asarray(p)
    pos, neg = p[y == 1], p[y == 0]
    if len(pos) == 0 or len(neg) == 0:
        return float("nan")
    order = np.argsort(np.concatenate([pos, neg]), kind="mergesort")
    ranks = np.empty(len(order))
    allp = np.concatenate([pos, neg])[order]
    # rangos medios para empates
    i = 0
    while i < len(allp):
        j = i
        while j + 1 < len(allp) and allp[j + 1] == allp[i]:
            j += 1
        ranks[order[i:j + 1]] = (i + j) / 2 + 1
        i = j + 1
    return float((ranks[:len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def rates(y, p, pred) -> dict:
    y, pred = np.asarray(y), np.asarray(pred)
    tp = int(((y == 1) & (pred == 1)).sum()); fn = int(((y == 1) & (pred == 0)).sum())
    fp = int(((y == 0) & (pred == 1)).sum()); tn = int(((y == 0) & (pred == 0)).sum())
    div = lambda a, b: a / b if b else float("nan")
    return {"n": int(len(y)), "melanomas": int(y.sum()), "auc": roc_auc(y, p),
            "sensibilidad": div(tp, tp + fn), "especificidad": div(tn, tn + fp),
            "vpp": div(tp, tp + fp), "vpn": div(tn, tn + fn), "tp": tp, "fn": fn, "fp": fp, "tn": tn}


def grouped_bootstrap(groups, y, p, pred, n=2000, seed=42) -> dict:
    rng = np.random.default_rng(seed)
    keys = sorted(set(groups))
    idx_of = {k: [] for k in keys}
    for i, g in enumerate(groups):
        idx_of[g].append(i)
    idx_of = [np.array(v) for v in idx_of.values()]
    y, p, pred = np.asarray(y), np.asarray(p), np.asarray(pred)
    vals = {"auc": [], "sensibilidad": [], "especificidad": []}
    for _ in range(n):
        idx = np.concatenate([idx_of[i] for i in rng.integers(0, len(idx_of), len(idx_of))])
        yy = y[idx]
        if 0 < yy.sum() < len(yy):
            vals["auc"].append(roc_auc(yy, p[idx]))
            vals["sensibilidad"].append(pred[idx][yy == 1].mean())
            vals["especificidad"].append(1 - pred[idx][yy == 0].mean())
    return {k: [float(x) for x in np.percentile(v, [2.5, 97.5])] for k, v in vals.items()}


def cam_in_box(cam: np.ndarray, info, img_size: int) -> dict | None:
    """¿El máximo del CAM cae en la caja de la lesión? ¿Qué parte de la evidencia positiva está dentro?"""
    if info.bbox is None:
        return None
    x0, y0, side = info.box
    bx, by, bw, bh = info.bbox
    h, w = cam.shape
    # caja de la lesión en coordenadas de celda de la rejilla (recorte → h × w)
    c0 = max(0, int((bx - x0) / side * w)); c1 = min(w, int(np.ceil((bx + bw - x0) / side * w)))
    r0 = max(0, int((by - y0) / side * h)); r1 = min(h, int(np.ceil((by + bh - y0) / side * h)))
    if c1 <= c0 or r1 <= r0:
        return None
    inside = np.zeros_like(cam, dtype=bool)
    inside[r0:r1, c0:c1] = True
    pos = np.clip(cam, 0, None)
    r, c = np.unravel_index(np.argmax(cam), cam.shape)
    return {"pointing_hit": bool(inside[r, c]),
            "share_in_box": float(pos[inside].sum() / pos.sum()) if pos.sum() > 0 else float("nan"),
            "box_area_frac": float(inside.mean())}


def evaluate(data_dir: Path, out: Path, model_dir: Path | None = None) -> dict:
    """Evalúa el modelo de model_dir (por defecto models/) y devuelve el informe."""
    model_dir = model_dir or ROOT / "models"
    import onnx
    import onnxruntime as ort
    from PIL import Image

    pre = load_module("acralis_pre", ROOT / "ms2-procesamiento" / "app" / "preprocessing.py")
    cam_mod = load_module("acralis_cam", ROOT / "ms4-modelo" / "app" / "cam.py")
    card = json.loads((model_dir / "model_card.json").read_text(encoding="utf-8"))
    graph, taps = cam_mod.add_cam_outputs(onnx.load(str(model_dir / "acralis_model.onnx")))
    sess = ort.InferenceSession(graph.SerializeToString(), providers=["CPUExecutionProvider"])
    names = [sess.get_outputs()[0].name] + [t.feature for t in taps]
    S, cache, margin = card["input"]["img_size"], card["input"]["cache_size"], card["input"]["crop_margin"]
    a, b = card["calibration"]["a"], card["calibration"]["b"]
    t_ref, t_high = card["thresholds"]["referral"], card["thresholds"]["high"]

    with open(data_dir / "metadata.csv", newline="", encoding="utf-8") as f:
        meta = list(csv.DictReader(f))
    print(f"Evaluando {len(meta)} imágenes con el modelo {card['version']} …")
    preds, cams = [], {}
    t0 = time.time()
    for i, m in enumerate(meta, 1):
        path = data_dir / "images" / f"{m['isic_id']}.jpg"
        try:
            img = Image.open(path)
            x, info = pre.prepare_input(img, S, cache, margin)
        except Exception as e:
            print(f"  ✗ {m['isic_id']}: {e}")
            continue
        o = sess.run(names, {"image": x[None]})
        logit = float(o[0].reshape(-1)[0])
        cam, _ = cam_mod.compute_cam(dict(zip(names[1:], o[1:])), taps)
        p = 1 / (1 + np.exp(-(a * logit + b)))
        loc = cam_in_box(cam, info, S)
        preds.append({**{k: m[k] for k in ("isic_id", "site", "diagnosis_3", "attribution", "license",
                                            "patient_id", "lesion_id")},
                      "target": int(m["target"]), "logit": logit, "p": float(p),
                      "risk": "alto" if p >= t_high else "medio" if p >= t_ref else "bajo",
                      "lesion_found": bool(info.found),
                      **({f"cam_{k}": v for k, v in loc.items()} if loc else {})})
        cams[m["isic_id"]] = (cam, info.box)
        if i % 100 == 0 or i == len(meta):
            print(f"  {i}/{len(meta)} · {(time.time() - t0) / i * 1000:.0f} ms/imagen", flush=True)

    out.mkdir(parents=True, exist_ok=True)
    y = np.array([r["target"] for r in preds]); p = np.array([r["p"] for r in preds])
    pred = (p >= t_ref).astype(int)
    group = [r["patient_id"] or r["lesion_id"] or r["isic_id"] for r in preds]
    group_level = ("paciente" if all(r["patient_id"] for r in preds) else
                   "paciente/lesión/imagen (según disponibilidad)")

    def breakdown(key):
        res = {}
        for g in sorted({r[key] or "—" for r in preds}):
            m = np.array([(r[key] or "—") == g for r in preds])
            if m.sum() >= 5:
                res[g] = rates(y[m], p[m], pred[m])
        return res

    lesion_det = {}
    for r, d in zip(preds, pred):
        if r["target"] == 1 and r["lesion_id"]:
            lesion_det[r["lesion_id"]] = max(lesion_det.get(r["lesion_id"], 0), int(d))
    mel_cam = [r for r in preds if r["target"] == 1 and "cam_pointing_hit" in r]
    report = {
        "fecha": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "modelo": card["version"], "umbrales": {"derivacion": t_ref, "alto": t_high},
        "protocolo": "docs/validacion_externa.md",
        "datos": {"imagenes": len(preds), "melanomas": int(y.sum()), "benignos": int((y == 0).sum()),
                  "pacientes_con_id": len({r["patient_id"] for r in preds if r["patient_id"]}),
                  "fuentes": breakdown_counts(preds, "attribution")},
        "global": rates(y, p, pred),
        "global_umbral_alto": rates(y, p, (p >= t_high).astype(int)),
        "ic95": grouped_bootstrap(group, y, p, pred), "ic95_agrupado_por": group_level,
        "brier": float(np.mean((p - y) ** 2)),
        "riesgo_vs_clase": {cls: {lvl: sum(1 for r in preds if r["target"] == t and r["risk"] == lvl)
                                  for lvl in ("bajo", "medio", "alto")}
                            for cls, t in (("benigno", 0), ("melanoma", 1))},
        "lesiones_melanoma_detectadas": f"{sum(lesion_det.values())}/{len(lesion_det)}" if lesion_det else None,
        "por_localizacion": breakdown("site"), "por_fuente": breakdown("attribution"),
        "por_diagnostico": breakdown("diagnosis_3"),
        "cam_melanomas": {
            "n": len(mel_cam),
            "pointing_game": float(np.mean([r["cam_pointing_hit"] for r in mel_cam])) if mel_cam else None,
            "fraccion_evidencia_en_lesion": float(np.nanmean([r["cam_share_in_box"] for r in mel_cam])) if mel_cam else None,
            "fraccion_area_lesion": float(np.mean([r["cam_box_area_frac"] for r in mel_cam])) if mel_cam else None,
        },
    }
    (out / "external_report.json").write_text(json.dumps(clean(report), indent=2, ensure_ascii=False), encoding="utf-8")
    with open(out / "external_predictions.csv", "w", newline="", encoding="utf-8") as f:
        keys = sorted({k for r in preds for k in r})
        w = csv.DictWriter(f, fieldnames=keys)
        w.writeheader(); w.writerows(preds)
    figures(preds, cams, y, p, t_ref, t_high, data_dir, out, report)
    g = report["global"]; ci = report["ic95"]
    print(f"\nEXTERNA · {g['n']} imágenes ({g['melanomas']} melanomas)")
    for k in ("auc", "sensibilidad", "especificidad"):
        print(f"  {k:<14}{g[k]:.3f}  (IC95 {ci[k][0]:.2f}–{ci[k][1]:.2f})")
    print(f"  vpp {g['vpp']:.3f} · vpn {g['vpn']:.3f} · Brier {report['brier']:.3f}")
    print(f"  CAM: pointing game {report['cam_melanomas']['pointing_game']}, "
          f"evidencia en la lesión {report['cam_melanomas']['fraccion_evidencia_en_lesion']}")
    print(f"Informe: {out / 'external_report.json'}")
    return report


def breakdown_counts(preds, key):
    c = {}
    for r in preds:
        c[r[key] or "—"] = c.get(r[key] or "—", 0) + 1
    return dict(sorted(c.items(), key=lambda kv: -kv[1]))


def clean(o):
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, float) and np.isnan(o):
        return None
    if isinstance(o, np.generic):
        return clean(o.item())
    return o


def figures(preds, cams, y, p, t_ref, t_high, data_dir, out, report) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from PIL import Image

    fdir = out / "figuras"
    fdir.mkdir(exist_ok=True)
    # ROC + histograma + fiabilidad
    order = np.argsort(-p)
    tps = np.cumsum(y[order]); fps = np.cumsum(1 - y[order])
    tpr = np.concatenate([[0], tps / max(1, y.sum())]); fpr = np.concatenate([[0], fps / max(1, (1 - y).sum())])
    fig, ax = plt.subplots(1, 3, figsize=(16, 4.3))
    ax[0].plot(fpr, tpr, label=f"externa · AUC {report['global']['auc']:.3f}")
    ax[0].plot([0, 1], [0, 1], ls="--", c="grey"); ax[0].legend(loc="lower right")
    ax[0].set(title="ROC · validación externa (ISIC, fuera de DERM12345)", xlabel="1 − especificidad", ylabel="sensibilidad")
    for t, name in ((0, "benigno"), (1, "melanoma")):
        ax[1].hist(p[y == t], bins=25, range=(0, 1), alpha=0.6, label=name)
    ax[1].axvline(t_ref, c="orange", ls="--", label="derivación"); ax[1].axvline(t_high, c="red", ls="--", label="alto")
    ax[1].set(title="Probabilidad calibrada (umbrales congelados)", xlabel="p(melanoma)", yscale="log"); ax[1].legend()
    bins = np.linspace(0, 1, 11); idx = np.clip(np.digitize(p, bins) - 1, 0, 9)
    xs = [p[idx == i].mean() for i in range(10) if (idx == i).sum() >= 5]
    ys = [y[idx == i].mean() for i in range(10) if (idx == i).sum() >= 5]
    ax[2].plot([0, 1], [0, 1], ls="--", c="grey"); ax[2].plot(xs, ys, "o-")
    ax[2].set(title=f"Fiabilidad · Brier {report['brier']:.3f}", xlabel="probabilidad predicha", ylabel="frecuencia real")
    plt.tight_layout(); plt.savefig(fdir / "externa_roc_calibracion.png", dpi=110); plt.close()

    # Ejemplos con mapa de calor (solo licencias que permiten redistribución con atribución)
    ok_lic = {"CC-0", "CC-BY"}
    groups = [("Melanoma detectado", [r for r in preds if r["target"] == 1 and r["p"] >= t_ref]),
              ("Melanoma no detectado", [r for r in preds if r["target"] == 1 and r["p"] < t_ref]),
              ("Falsa alarma (benigno)", [r for r in preds if r["target"] == 0 and r["p"] >= t_ref])]
    picks = []
    for title, rows in groups:
        rows = sorted([r for r in rows if r["license"] in ok_lic], key=lambda r: -abs(r["p"] - 0.5))
        picks += [(title, r) for r in rows[:4]]
    if picks:
        fig, axes = plt.subplots(2, len(picks), figsize=(2.3 * len(picks), 5))
        axes = np.array(axes).reshape(2, -1)
        credits = []
        for k, (title, r) in enumerate(picks):
            cam, (x0, y0, side) = cams[r["isic_id"]]
            img = Image.open(data_dir / "images" / f"{r['isic_id']}.jpg").convert("RGB")
            crop = np.asarray(img.crop((x0, y0, x0 + side, y0 + side)).resize((224, 224)))
            heat = np.asarray(Image.fromarray(np.clip(cam / max(cam.max(), 1e-6), 0, 1).astype(np.float32))
                              .resize((224, 224), Image.BILINEAR))
            axes[0, k].imshow(crop); axes[0, k].set_title(f"{title}\np={r['p']:.2f}", fontsize=7)
            axes[1, k].imshow(crop); axes[1, k].imshow(heat, cmap="inferno", alpha=0.55, vmin=0, vmax=1)
            for a_ in axes[:, k]:
                a_.axis("off")
            credits.append(f"{r['isic_id']} ({r['license']}, {r['attribution']})")
        fig.suptitle("Validación externa · arriba: región analizada; abajo: mapa de calor (CAM)", fontsize=10)
        plt.tight_layout(); plt.savefig(fdir / "externa_ejemplos_cam.png", dpi=110); plt.close()
        (fdir / "externa_ejemplos_cam_creditos.txt").write_text(
            "Imágenes del ISIC Archive (https://www.isic-archive.com):\n" + "\n".join(credits) + "\n", encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", nargs="?", default="all", choices=["fetch", "evaluate", "all"])
    ap.add_argument("--data", type=Path, default=DEFAULT_DATA)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--limit", type=int, default=None, help="prueba: N imágenes por clase")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--model-dir", type=Path, default=None, help="carpeta con acralis_model.onnx y model_card.json")
    ap.add_argument("--derm-csv", type=Path, default=None, help="derm12345.csv (para excluir esas imágenes)")
    args = ap.parse_args()
    if args.step in ("fetch", "all"):
        fetch(args.data, args.limit, args.workers, args.derm_csv)
    if args.step in ("evaluate", "all"):
        evaluate(args.data, args.out, args.model_dir)


if __name__ == "__main__":
    main()
