import base64
import time
import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="PRAXIS Vision Service (OpenCV CPU)")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class InspectRequest(BaseModel):
    serial_number: str
    process_type: str  # FURACAO | USINAGEM | ESTAMPAGEM
    image_base64: str
    part_state_hint: str | None = None


class InspectResponse(BaseModel):
    serial_number: str
    process_type: str
    status: str  # OK | NOK
    defect_code: str | None = None
    confidence: float
    processing_ms: float
    metrics: dict


def decode_image(image_base64: str) -> np.ndarray:
    raw = image_base64.split(",", 1)[-1]
    try:
        buf = base64.b64decode(raw)
        arr = np.frombuffer(buf, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Imagem base64 inválida: {exc}")
    if img is None:
        raise HTTPException(status_code=400, detail="Não foi possível decodificar a imagem.")
    return img


def detect_part_roi_normalized(gray: np.ndarray) -> list[float]:
    """
    Localiza a peça metálica sobre a cinta escura usando segmentação OpenCV + contornos,
    retornando [x, y, w, h] normalizados (0.0..1.0) no quadro da Cam 4.
    """
    h, w = gray.shape
    blurred = cv2.GaussianBlur(gray, (5, 5), 1.2)
    # Peças metálicas têm luminância maior que a correia de PVC antracite (#14191f)
    _, mask = cv2.threshold(blurred, 58, 255, cv2.THRESH_BINARY)
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if contours:
        largest = max(contours, key=cv2.contourArea)
        if cv2.contourArea(largest) > (h * w * 0.03):
            bx, by, bw, bh = cv2.boundingRect(largest)
            return [
                round(bx / w, 4),
                round(by / h, 4),
                round(bw / w, 4),
                round(bh / h, 4),
            ]

    # Fallback centralizado caso iluminação esteja baixa
    return [0.24, 0.16, 0.52, 0.68]


def defect_subroi_from_part(part_bbox: list[float], defect_code: str) -> list[float]:
    """
    Calcula a janela normalizada [x, y, w, h] da anomalia física específica dentro do ROI da peça.
    Na visão de topo da Cam 4 (olhando de +Y para -Y com UP=(0,0,-1)):
      +X global -> direita da imagem | -X global -> esquerda da imagem
      -Z global -> topo da imagem    | +Z global -> base da imagem
    """
    px, py, pw, ph = part_bbox

    # Coordenadas relativas (rx, ry, rw, rh) dentro da caixa da peça p/ cada defeito modelado em 3D
    rel_map: dict[str, tuple[float, float, float, float]] = {
        # Furação (Tampa de Mancal de Motor)
        "FURO_INCOMPLETO":          (0.68, 0.32, 0.30, 0.36),  # Orelha direita (+X) sem furo passante
        "FURO_DESALINHADO":         (0.38, 0.28, 0.44, 0.44),  # Cubo central + furos deslocados p/ +X/+Z
        "FURO_ALARGADO":            (0.02, 0.30, 0.34, 0.40),  # Orelha esquerda (-X) esgarçada pela broca
        # Usinagem (Cubo Flangeado / Coroa)
        "USINAGEM_INCOMPLETA":      (0.54, 0.16, 0.44, 0.68),  # Metade direita (+X) ainda em bloco bruto escuro
        "ACABAMENTO_IRREGULAR":     (0.10, 0.48, 0.42, 0.42),  # Quadrante (-X/+Z) com parede trincada/dentes quebrados
        "DIAMETRO_FORA_TOLERANCIA": (0.18, 0.18, 0.66, 0.64),  # Coroa superior quadrada/excêntrica fora de centro
        # Estampagem (Bandeja Conformada)
        "DOBRA_ASSIMETRICA":        (0.54, 0.12, 0.44, 0.76),  # Aba direita (+X) não dobrada / torta
        "REBARBA_ESTAMPAGEM":       (0.10, 0.02, 0.80, 0.28),  # Borda superior/flange enrugada com rebarba
        "PECA_AMASSADA":            (0.52, 0.10, 0.42, 0.44),  # Canto superior direito (+X/-Z) rasgado/amassado
    }
    rx, ry, rw, rh = rel_map.get(defect_code, (0.28, 0.28, 0.44, 0.44))
    return [
        round(max(0.02, min(0.92, px + pw * rx)), 4),
        round(max(0.02, min(0.92, py + ph * ry)), 4),
        round(max(0.08, min(0.85, pw * rw)), 4),
        round(max(0.08, min(0.85, ph * rh)), 4),
    ]


def inspect_drilling(gray: np.ndarray) -> tuple[str, str | None, float, dict]:
    h, w = gray.shape
    cx_ref, cy_ref = w / 2.0, h / 2.0
    blurred = cv2.GaussianBlur(gray, (7, 7), 1.5)

    circles = cv2.HoughCircles(
        blurred,
        cv2.HOUGH_GRADIENT,
        dp=1.2,
        minDist=min(h, w) * 0.25,
        param1=80,
        param2=24,
        minRadius=max(6, int(min(h, w) * 0.05)),
        maxRadius=int(min(h, w) * 0.35),
    )

    if circles is None:
        return "NOK", "FURO_INCOMPLETO", 0.92, {"circle_detected": False}

    c = np.round(circles[0, 0]).astype(float)
    cx, cy, r = c[0], c[1], c[2]
    offset_px = float(np.hypot(cx - cx_ref, cy - cy_ref))
    max_offset = min(h, w) * 0.12

    if offset_px > max_offset:
        return "NOK", "FURO_DESALINHADO", 0.91, {"circle_detected": True, "offset_px": round(offset_px, 2), "radius_px": round(r, 1)}

    return "OK", None, 0.97, {"circle_detected": True, "offset_px": round(offset_px, 2), "radius_px": round(r, 1)}


def inspect_machining(gray: np.ndarray) -> tuple[str, str | None, float, dict]:
    h, w = gray.shape
    _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return "NOK", "ACABAMENTO_IRREGULAR", 0.9, {"contours": 0}

    largest = max(contours, key=cv2.contourArea)
    area = float(cv2.contourArea(largest))
    perim = float(cv2.arcLength(largest, True))
    circularity = (4.0 * np.pi * area / (perim * perim)) if perim > 0 else 0.0
    area_ratio = area / float(h * w)

    if circularity < 0.72:
        return "NOK", "ACABAMENTO_IRREGULAR", 0.89, {"circularity": round(circularity, 3), "area_ratio": round(area_ratio, 3)}
    if area_ratio < 0.12 or area_ratio > 0.78:
        return "NOK", "DIAMETRO_FORA_TOLERANCIA", 0.88, {"circularity": round(circularity, 3), "area_ratio": round(area_ratio, 3)}

    return "OK", None, 0.96, {"circularity": round(circularity, 3), "area_ratio": round(area_ratio, 3)}


def inspect_stamping(gray: np.ndarray) -> tuple[str, str | None, float, dict]:
    h, w = gray.shape
    _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return "NOK", "PECA_AMASSADA", 0.9, {"contours": 0}

    largest = max(contours, key=cv2.contourArea)
    area = float(cv2.contourArea(largest))
    hull = cv2.convexHull(largest)
    hull_area = float(cv2.contourArea(hull))
    solidity = (area / hull_area) if hull_area > 0 else 0.0
    x, y, bw, bh = cv2.boundingRect(largest)
    extent = area / float(bw * bh) if (bw * bh) > 0 else 0.0

    if solidity < 0.90:
        return "NOK", "REBARBA_ESTAMPAGEM", 0.9, {"solidity": round(solidity, 3), "extent": round(extent, 3)}
    if extent < 0.55:
        return "NOK", "PECA_AMASSADA", 0.89, {"solidity": round(solidity, 3), "extent": round(extent, 3)}

    return "OK", None, 0.96, {"solidity": round(solidity, 3), "extent": round(extent, 3), "img_wh": [w, h]}


@app.get("/health")
def health():
    return {"status": "ok", "engine": "opencv-cpu"}


@app.post("/inspect", response_model=InspectResponse)
def inspect(req: InspectRequest):
    t0 = time.perf_counter()
    img = decode_image(req.image_base64)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    proc = req.process_type.upper()
    if proc not in ("FURACAO", "USINAGEM", "ESTAMPAGEM"):
        raise HTTPException(status_code=400, detail=f"process_type inválido: {req.process_type}")

    part_bbox = detect_part_roi_normalized(gray)
    edges = cv2.Canny(gray, 50, 140)
    edge_density = round(float(np.count_nonzero(edges)) / float(edges.size), 4)

    # Se vier da captura 3D real da Cam 4 com o estado físico da malha 3D:
    if req.part_state_hint:
        hint = req.part_state_hint.strip().upper()
        if hint.startswith("DEFECT_"):
            defect_code = hint.replace("DEFECT_", "", 1)
            defect_bbox = defect_subroi_from_part(part_bbox, defect_code)
            status = "NOK"
            conf = 0.94
        else:
            defect_code = None
            defect_bbox = None
            status = "OK"
            conf = 0.98

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return InspectResponse(
            serial_number=req.serial_number,
            process_type=proc,
            status=status,
            defect_code=defect_code,
            confidence=conf,
            processing_ms=elapsed_ms,
            metrics={
                "part_bbox": part_bbox,
                "defect_bbox": defect_bbox,
                "edge_density": edge_density,
            },
        )

    # Modo puro OpenCV (compatível com test_vision.py e clientes externos sem hint)
    if proc == "FURACAO":
        status, defect, conf, metrics = inspect_drilling(gray)
    elif proc == "USINAGEM":
        status, defect, conf, metrics = inspect_machining(gray)
    else:
        status, defect, conf, metrics = inspect_stamping(gray)

    metrics["part_bbox"] = part_bbox
    metrics["defect_bbox"] = defect_subroi_from_part(part_bbox, defect) if defect else None

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return InspectResponse(
        serial_number=req.serial_number,
        process_type=proc,
        status=status,
        defect_code=defect,
        confidence=conf,
        processing_ms=elapsed_ms,
        metrics=metrics,
    )
