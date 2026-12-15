"""Mapa de activación de clase (CAM) exacto del ensemble ONNX, sin reentrenar.

EfficientNet termina en GlobalAveragePool → Linear, así que para cada modelo m y vista v de TTA:

    logit_mv = w_m · mean_xy(A_mv) + b_m = mean_xy(w_m · A_mv) + b_m

con A_mv los mapas de características finales (1280 × 7 × 7). El CAM de esa vista es w_m · A_mv
(7 × 7). Deshaciendo el volteo de cada vista y promediando como hace el ensemble:

    CAM = media_{m,v} desvoltear_v(w_m · A_mv)      y      media_xy(CAM) + media_m(b_m) = logit

Es decir, el mapa es una **descomposición exacta del logit** por regiones de la imagen: cada celda
dice cuánto empuja esa zona hacia "melanoma" (positivo) o hacia "benigno" (negativo).

Se obtiene añadiendo como salidas del grafo ONNX los mapas A_mv (entrada de cada GlobalAveragePool
final) y leyendo los pesos del clasificador de sus inicializadores: funciona con cualquier modelo
exportado por el notebook 04.
"""
import re
from dataclasses import dataclass

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

# Orden de las vistas de TTA en EnsembleTTA (notebook 04): identidad, volteo H, volteo V, ambos.
UNFLIP = {0: lambda c: c, 1: lambda c: c[:, ::-1], 2: lambda c: c[::-1, :], 3: lambda c: c[::-1, ::-1]}


@dataclass
class Tap:
    model: int
    view: int
    feature: str          # nombre del tensor A_mv en el grafo
    weight: np.ndarray    # (1280,)
    bias: float


def add_cam_outputs(model: onnx.ModelProto) -> tuple[onnx.ModelProto, list[Tap]]:
    """Devuelve el modelo con los mapas de características finales como salidas extra."""
    g = model.graph
    producer = {o: n for n in g.node for o in n.output}
    inits = {i.name: numpy_helper.to_array(i) for i in g.initializer}
    taps = []
    for n in g.node:
        if n.op_type != "Gemm" or "classifier" not in n.name:
            continue
        m = re.search(r"/models\.(\d+)/classifier/classifier\.1(?:_(\d+))?/Gemm", n.name)
        if not m:
            continue
        flatten = producer[n.input[0]]
        gap = producer[flatten.input[0]]
        assert flatten.op_type == "Flatten" and gap.op_type == "GlobalAveragePool", n.name
        taps.append(Tap(model=int(m.group(1)), view=int(m.group(2) or 0), feature=gap.input[0],
                        weight=inits[n.input[1]].reshape(-1).astype(np.float32),
                        bias=float(inits[n.input[2]].reshape(-1)[0])))
    if not taps or len({t.view for t in taps}) != 4:
        raise ValueError("El grafo no tiene la estructura esperada (5 modelos × 4 vistas de TTA).")
    existing = {o.name for o in g.output}
    for t in taps:
        if t.feature not in existing:
            g.output.append(helper.make_tensor_value_info(t.feature, TensorProto.FLOAT, None))
    return model, sorted(taps, key=lambda t: (t.model, t.view))


def compute_cam(features: dict[str, np.ndarray], taps: list[Tap]) -> tuple[np.ndarray, float]:
    """CAM (H × W) del primer elemento del lote y la media de los sesgos."""
    cams = []
    for t in taps:
        a = features[t.feature][0]                       # (1280, H, W)
        cams.append(UNFLIP[t.view](np.tensordot(t.weight, a, axes=1)))
    return np.mean(cams, axis=0), float(np.mean([t.bias for t in taps]))
