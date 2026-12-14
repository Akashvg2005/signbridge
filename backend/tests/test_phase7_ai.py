"""
Phase 7 Verification Tests:
- Abs6187/isl-models Hierarchical Two-Stream Transformer strict loading
- Model vocabulary sync to SQLite sign_classes & model_versions
- /api/ai/status, /api/ai/warmup, /api/ai/predict endpoints
- Motion energy idle gate + confidence thresholding + Prediction/Transcript DB persistence
"""

import base64
import io
import math

from fastapi.testclient import TestClient
from PIL import Image

from backend.app.database import SessionLocal
from backend.app.models.interview import Interview
from backend.app.models.prediction import Prediction
from backend.app.seeds.seed_data import seed_database
from main import app

client = TestClient(app)


def _make_dummy_jpeg_b64() -> str:
    img = Image.new("RGB", (128, 128), color=(32, 86, 90))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


def test_ai_status_and_warmup():
    seed_database()

    res_status = client.get("/api/ai/status")
    assert res_status.status_code == 200
    status_data = res_status.json()
    assert status_data["version_tag"] == "v2.0.0-abs6187-hierarchical"
    assert status_data["checkpoints_available"] is True
    assert status_data["num_classes"] == 28
    assert status_data["target_frames"] == 30
    assert status_data["landmark_dims"] == 154

    res_warm = client.post("/api/ai/warmup")
    assert res_warm.status_code == 200
    warm_data = res_warm.json()
    assert warm_data["warmed_up"] is True
    assert warm_data["loaded"] is True

    res_mv = client.get("/api/model-versions")
    assert res_mv.status_code == 200
    versions = res_mv.json()
    assert any(v["version_tag"] == "v2.0.0-abs6187-hierarchical" for v in versions)


def test_ai_predict_idle_gate_and_live_inference():
    seed_database()
    db = SessionLocal()
    try:
        interview = db.query(Interview).filter(
            Interview.meeting_room_id == "signbridge-demo-room-101"
        ).first()
        assert interview is not None
        interview_id = interview.id
        candidate_user_id = interview.candidate.user_id
    finally:
        db.close()

    # 1. Idle landmarks (all zeros, no motion) must trigger idle_no_motion cleanly
    static_landmarks = [[0.0] * 154 for _ in range(30)]
    res_idle = client.post(
        "/api/ai/predict",
        json={
            "interview_id": interview_id,
            "speaker_id": candidate_user_id,
            "landmarks": static_landmarks,
        },
    )
    assert res_idle.status_code == 200
    idle_data = res_idle.json()
    assert idle_data["accepted"] is False
    assert idle_data["reason"] == "idle_no_motion"
    assert idle_data["prediction_id"] is None

    # 2. Active dynamic hand gesture + frame sequence runs full hierarchical two-stream inference
    dynamic_landmarks = [
        [0.4 + 0.15 * math.sin((t / 5.0) + (i * 0.05)) for i in range(154)]
        for t in range(30)
    ]
    sample_b64 = _make_dummy_jpeg_b64()
    res_pred = client.post(
        "/api/ai/predict",
        json={
            "interview_id": interview_id,
            "speaker_id": candidate_user_id,
            "landmarks": dynamic_landmarks,
            "frames_b64": [sample_b64 for _ in range(10)],
            "confidence_threshold": 0.0,  # verify end-to-end DB transcript + prediction persistence
        },
    )
    assert res_pred.status_code == 200
    pred_data = res_pred.json()
    assert pred_data["predicted_sign"] is not None
    assert pred_data["group"] in ("group_0", "group_1", "group_2")
    assert pred_data["used_visual_stream"] is True
    assert 0.0 <= pred_data["confidence"] <= 1.0
    assert pred_data["latency_ms"] < 2000.0
    assert pred_data["prediction_id"] is not None
    assert pred_data["transcript"] is not None
    assert pred_data["transcript"]["message_type"] == "sign_prediction"

    # Confirm DB prediction row exists
    db = SessionLocal()
    try:
        saved_pred = db.query(Prediction).filter(Prediction.id == pred_data["prediction_id"]).first()
        assert saved_pred is not None
        assert saved_pred.interview_id == interview_id
    finally:
        db.close()


def test_ai_predict_validation_errors():
    res_missing = client.post(
        "/api/ai/predict",
        json={
            "interview_id": "nonexistent-interview-id",
            "landmarks": [[0.1] * 154],
        },
    )
    assert res_missing.status_code == 404

    res_empty = client.post(
        "/api/ai/predict",
        json={
            "interview_id": "nonexistent-interview-id",
            "landmarks": [],
        },
    )
    assert res_empty.status_code == 422
