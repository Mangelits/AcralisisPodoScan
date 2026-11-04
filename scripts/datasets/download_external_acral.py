"""Descarga los datasets acrales de test externo: BCN20000 y BALD (tarea 2.1).

Baja imagen a imagen, en paralelo y de forma reanudable:
  - BCN20000: palmas/plantas con melanoma primario o nevus (316 + 211 imágenes).
    Se excluyen metástasis, otros diagnósticos e imágenes sin diagnóstico.
  - BALD: las 666 imágenes (144 melanomas, 522 nevus), también las 56 sin localización.

Uso (desde la raíz del repo):
    python3 scripts/datasets/download_external_acral.py
    python3 scripts/datasets/download_external_acral.py --limit 3   # prueba rápida

Resultado en data/raw/external/ (ignorado por git):
    manifest.csv                una fila por imagen, con clase y lesion_id
    bcn20000/ISIC_xxxxxxx.jpg
    bald/ISIC_xxxxxxx.jpg

Licencia: CC BY-NC en ambos, solo investigación y docencia. Citar:
  Hernández-Pérez et al., Sci Data 11, 641 (2024) · Müller et al., J Invest Dermatol (2025).
Solo usa la librería estándar.
"""
import argparse
import csv
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from count_isic_acral import search
from download_derm12345 import download_image

BCN_ID, BALD_ID = 249, 410
EXPECTED = {"bcn20000": 527, "bald": 666}
FIELDS = ["isic_id", "dataset", "file", "target", "diagnosis_3", "site", "confirm_type",
          "lesion_id", "license", "pixels_x", "pixels_y"]

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = ROOT / "data" / "raw" / "external"


def to_target(row: dict) -> int | None:
    """1 = melanoma primario, 0 = nevus, None = fuera del test."""
    if row["diagnosis_3"] == "Nevus":
        return 0
    if row["diagnosis_1"] == "Malignant" and row["diagnosis_3"].startswith("Melanoma") \
            and row["diagnosis_3"] != "Melanoma metastasis":
        return 1
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--limit", type=int, help="máximo de imágenes por dataset (para pruebas)")
    args = parser.parse_args()

    selected = {"bcn20000": search(BCN_ID, "acral palms or soles"), "bald": search(BALD_ID)}
    jobs, rows = [], []
    for dataset, found in selected.items():
        keep = [dict(r, target=to_target(r), dataset=dataset) for r in found if to_target(r) is not None]
        print(f"{dataset}: {len(keep)} imágenes en el test ({sum(r['target'] for r in keep)} melanomas) "
              f"de {len(found)} consultadas")
        if len(keep) != EXPECTED[dataset]:
            print(f"  ⚠ se esperaban {EXPECTED[dataset]}: ISIC puede haber cambiado", file=sys.stderr)
        if args.limit:
            keep = keep[:args.limit]
        image_dir = args.out / dataset
        image_dir.mkdir(parents=True, exist_ok=True)
        jobs += [(r, image_dir) for r in keep]

    failed = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(download_image, r["isic_id"], d): r for r, d in jobs}
        for n, fut in enumerate(as_completed(futures), 1):
            row = futures[fut]
            try:
                row["file"] = fut.result()[1].relative_to(args.out).as_posix()
                rows.append(row)
            except Exception as exc:
                failed += 1
                print(f"  ✗ {row['isic_id']}: {exc}", file=sys.stderr)
            if n % 100 == 0 or n == len(futures):
                print(f"  {n}/{len(futures)}", flush=True)

    with open(args.out / "manifest.csv", "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        for row in sorted(rows, key=lambda r: (r["dataset"], r["isic_id"])):
            writer.writerow({k: row.get(k, "") for k in FIELDS})

    print(f"Hecho: {len(rows)} OK, {failed} fallidas → {args.out / 'manifest.csv'}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
