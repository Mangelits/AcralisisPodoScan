"""Cuenta las imágenes acrales de varias colecciones del ISIC Archive (tarea 2.1).

No descarga imágenes: solo metadatos de la API. Para cada colección guarda un CSV
por imagen y resume melanomas y nevus por imagen, lesión y paciente, licencias y
solapamiento entre colecciones.

Uso (desde la raíz del repo):
    python3 scripts/datasets/count_isic_acral.py

Resultado en data/processed/isic_acral/ (ignorado por git).
Solo usa la librería estándar. En un Mac con el Python de python.org, si falla el
certificado HTTPS: SSL_CERT_FILE=/etc/ssl/cert.pem python3 scripts/datasets/...
"""
import argparse
import collections
import csv
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

SEARCH_URL = "https://api.isic-archive.com/api/v2/images/search/"
USER_AGENT = "acralis-ai-dataset-script/1.0 (+https://github.com/Mangelits/AcralisisPodoScan)"

COLLECTIONS = {"BCN20000": 249, "BALD": 410, "DERM12345": 399}
ACRAL_SITES = ("acral palms or soles", "acral NOS", "fingernail", "toenail")
FIELDS = ["isic_id", "site", "license", "attribution", "diagnosis_1", "diagnosis_2", "diagnosis_3",
          "diagnosis_4", "confirm_type", "lesion_id", "patient_id", "pixels_x", "pixels_y"]

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = ROOT / "data" / "processed" / "isic_acral"


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.load(resp)
        except Exception:
            if attempt == 4:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("inalcanzable")


def search(collection_id: int, site: str | None = None) -> list[dict]:
    """Imágenes de una colección; con site, solo las de esa localización acral."""
    params = {"collections": collection_id, "limit": 100}
    if site:
        params["query"] = f'anatom_site_special:"{site}"'
    url = f"{SEARCH_URL}?{urllib.parse.urlencode(params)}"
    rows = []
    while url:
        page = fetch_json(url)
        for image in page["results"]:
            clinical = image["metadata"]["clinical"]
            acquisition = image["metadata"]["acquisition"]
            rows.append({
                "isic_id": image["isic_id"],
                "site": clinical.get("anatom_site_special", ""),
                "license": image["copyright_license"],
                "attribution": image["attribution"],
                "diagnosis_1": clinical.get("diagnosis_1", ""),
                "diagnosis_2": clinical.get("diagnosis_2", ""),
                "diagnosis_3": clinical.get("diagnosis_3", ""),
                "diagnosis_4": clinical.get("diagnosis_4", ""),
                "confirm_type": clinical.get("diagnosis_confirm_type", ""),
                "lesion_id": clinical.get("lesion_id", ""),
                "patient_id": clinical.get("patient_id", ""),
                "pixels_x": acquisition.get("pixels_x", ""),
                "pixels_y": acquisition.get("pixels_y", ""),
            })
        url = page.get("next")
    return rows


def is_melanoma(row: dict) -> bool:
    return row["diagnosis_1"] == "Malignant" and "Melanoma" in row["diagnosis_3"]


def is_nevus(row: dict) -> bool:
    return row["diagnosis_3"] == "Nevus"


def describe(name: str, rows: list[dict]) -> None:
    print(f"\n=== {name}: {len(rows)} imágenes acrales")
    print("  localización:", dict(collections.Counter(r["site"] for r in rows)))
    print("  licencia:", dict(collections.Counter(r["license"] for r in rows)))
    print("  diagnóstico:", dict(collections.Counter(r["diagnosis_3"] for r in rows).most_common(12)))
    for label, subset in (("melanomas", [r for r in rows if is_melanoma(r)]),
                          ("nevus", [r for r in rows if is_nevus(r)])):
        lesions = {r["lesion_id"] for r in subset if r["lesion_id"]}
        patients = {r["patient_id"] for r in subset if r["patient_id"]}
        print(f"  {label}: {len(subset)} imágenes · {len(lesions)} lesiones · {len(patients)} pacientes"
              f" · sin lesion_id {sum(not r['lesion_id'] for r in subset)}"
              f" · sin patient_id {sum(not r['patient_id'] for r in subset)}")
    melanomas = [r for r in rows if is_melanoma(r)]
    print("  subtipos de melanoma:",
          dict(collections.Counter((r["diagnosis_3"], r["diagnosis_4"]) for r in melanomas).most_common(10)))
    print("  confirmación de melanomas:", dict(collections.Counter(r["confirm_type"] for r in melanomas)))
    per_lesion = collections.Counter(r["lesion_id"] for r in melanomas if r["lesion_id"])
    print("  imágenes por lesión con melanoma (mayores):", sorted(per_lesion.values(), reverse=True)[:12])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    by_collection: dict[str, list[dict]] = {}
    for name, collection_id in COLLECTIONS.items():
        rows = [r for site in ACRAL_SITES for r in search(collection_id, site)]
        by_collection[name] = rows
        with open(args.out / f"{name.lower()}_acral.csv", "w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(rows)
        describe(name, rows)

    print("\n=== Solapamiento entre colecciones")
    names = list(by_collection)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            rows_a, rows_b = by_collection[a], by_collection[b]
            images = {r["isic_id"] for r in rows_a} & {r["isic_id"] for r in rows_b}
            lesions = {r["lesion_id"] for r in rows_a if r["lesion_id"]} & {r["lesion_id"] for r in rows_b if r["lesion_id"]}
            patients = {r["patient_id"] for r in rows_a if r["patient_id"]} & {r["patient_id"] for r in rows_b if r["patient_id"]}
            print(f"  {a} ∩ {b}: {len(images)} imágenes · {len(lesions)} lesiones · {len(patients)} pacientes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
