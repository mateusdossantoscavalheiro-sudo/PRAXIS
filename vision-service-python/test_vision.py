import base64
import json
import urllib.request
import cv2
import numpy as np

URL = "http://127.0.0.1:8002/inspect"


def encode_png(img: np.ndarray) -> str:
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return base64.b64encode(buf.tobytes()).decode("ascii")


def call(serial: str, process: str, img: np.ndarray) -> dict:
    payload = json.dumps({
        "serial_number": serial,
        "process_type": process,
        "image_base64": encode_png(img),
    }).encode("utf-8")
    req = urllib.request.Request(URL, data=payload, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8"))


# 1) FURACAO OK: furo centralizado
ok_drill = np.full((240, 320, 3), 210, dtype=np.uint8)
cv2.circle(ok_drill, (160, 120), 34, (30, 30, 30), -1)

# 2) FURACAO NOK: furo ausente
nok_drill = np.full((240, 320, 3), 210, dtype=np.uint8)

# 3) FURACAO NOK: furo desalinhado
offset_drill = np.full((240, 320, 3), 210, dtype=np.uint8)
cv2.circle(offset_drill, (235, 120), 34, (30, 30, 30), -1)

for name, sn, proc, img in [
    ("FURACAO_OK", "SN-TEST-0001", "FURACAO", ok_drill),
    ("FURACAO_SEM_FURO", "SN-TEST-0002", "FURACAO", nok_drill),
    ("FURACAO_DESALINHADO", "SN-TEST-0003", "FURACAO", offset_drill),
]:
    res = call(sn, proc, img)
    print(f"{name}: status={res['status']} defect={res['defect_code']} conf={res['confidence']} ({res['processing_ms']} ms)")
