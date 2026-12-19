"""The browser reader uses exactly the server's models (Task 038a).

apps/web/scripts/ocr-assets.mjs packs the recognition and detection models
from the rapidocr wheel that uv.lock pins, together with inference.yml files
committed in apps/web/ocr/. These tests keep the two sides in step: the same
wheel, and a character list that matches the model's own.
"""

import importlib.resources
import re
from pathlib import Path

import onnxruntime as ort
import yaml

REPO = Path(__file__).resolve().parents[4]
SCRIPT = REPO / "apps/web/scripts/ocr-assets.mjs"
REC_YML = REPO / "apps/web/ocr/rec-inference.yml"
DET_YML = REPO / "apps/web/ocr/det-inference.yml"
LOCK = REPO / "services/api/uv.lock"


def _locked_wheel() -> tuple[str, str, str]:
    lock = LOCK.read_text()
    block = lock[lock.index('name = "rapidocr"') :]
    version = re.search(r'version = "([^"]+)"', block).group(1)
    wheel = re.search(r'\{ url = "([^"]+\.whl)", hash = "sha256:([0-9a-f]+)"', block)
    return version, wheel.group(1), wheel.group(2)


def test_web_packs_the_wheel_that_uv_lock_pins():
    version, url, sha256 = _locked_wheel()
    script = SCRIPT.read_text()
    assert f'version: "{version}"' in script
    assert f'url: "{url}"' in script
    assert f'sha256: "{sha256}"' in script


def test_recognition_characters_match_the_model():
    model = importlib.resources.files("rapidocr") / "models/PP-OCRv6_rec_small.onnx"
    session = ort.InferenceSession(str(model), providers=["CPUExecutionProvider"])
    expected = session.get_modelmeta().custom_metadata_map["character"].splitlines()
    config = yaml.safe_load(REC_YML.read_text())
    assert config["PostProcess"]["name"] == "CTCLabelDecode"
    assert config["PostProcess"]["character_dict"] == expected


def test_detection_config_names_the_post_process():
    config = yaml.safe_load(DET_YML.read_text())
    assert config["PostProcess"]["name"] == "DBPostProcess"
