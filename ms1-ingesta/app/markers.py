"""Marcadores genómicos de referencia del melanoma acral.

Datos curados de forma estática a partir de la literatura (no de una consulta en vivo). Las
frecuencias son rangos orientativos que varían entre cohortes y poblaciones. La conexión en vivo
con TCGA/GDC y Scopus queda como trabajo futuro (tareas 4.1-4.3).
"""

MARKERS = {
    "subtype": "acral-lentiginous-melanoma",
    "source": "curated-literature",
    "live_connectors": False,
    "disclaimer": "Rangos orientativos de la literatura; varían entre cohortes. Confirmar en anatomía patológica.",
    "markers": [
        {"gene": "KIT", "alteration": "mutación / amplificación", "approx_frequency": "10-20 %",
         "clinical_relevance": "Diana de inhibidores de KIT (p. ej. imatinib) en casos seleccionados."},
        {"gene": "NRAS", "alteration": "mutación", "approx_frequency": "10-20 %",
         "clinical_relevance": "Vía MAPK; relevante para la estrategia de tratamiento sistémico."},
        {"gene": "BRAF", "alteration": "mutación (p. ej. V600E)", "approx_frequency": "10-25 %",
         "clinical_relevance": "Menos frecuente que en el melanoma cutáneo; si está presente, diana de inhibidores BRAF/MEK."},
        {"gene": "NF1", "alteration": "pérdida de función", "approx_frequency": "10-20 %",
         "clinical_relevance": "Activación de la vía MAPK."},
        {"gene": "CCND1", "alteration": "amplificación", "approx_frequency": "15-30 %",
         "clinical_relevance": "Alteración del número de copias característica del melanoma acral."},
    ],
    "references": [
        "Hayward NK et al. Whole-genome landscapes of major melanoma subtypes. Nature 545, 175-180 (2017).",
        "Cancer Genome Atlas Network. Genomic classification of cutaneous melanoma. Cell 161, 1681-1696 (2015).",
    ],
}
