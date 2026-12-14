"""
Custom Formal & Technical Interview ISL Trainer Verification Tests:
- Isolated temp directory for custom samples & weights (never overwrites user studio data)
- Save custom interview gesture samples -> CPU training (<5s) -> live test & hybrid /api/ai/predict
"""

import math
from fastapi.testclient import TestClient

import backend.app.ai.custom_trainer as custom_mod
from backend.app.ai.custom_trainer import CustomInterviewSignService
from backend.app.database import SessionLocal
from backend.app.models.interview import Interview
from backend.app.models.prediction import Prediction
from backend.app.models.transcript import Transcript
from backend.app.seeds.seed_data import seed_database
from main import app

client = TestClient(app)


def _make_sign_clip(kind: str, phase: float) -> list[list[float]]:
    frames = []
    for t in range(28):
        vec = [0.0] * 154
        if kind == "python":
            # Distinct elevated wave + curled finger pattern
            base_x = 0.60 + 0.10 * math.sin(0.35 * t + phase)
            base_y = 0.28 + 0.05 * math.cos(0.35 * t + phase)
            for i in range(21):
                vec[63 + i * 3] = base_x + 0.04 * math.sin(i * 0.4)
                vec[63 + i * 3 + 1] = base_y - 0.06 * (i / 21.0)
                vec[63 + i * 3 + 2] = -0.02 * (i / 21.0)
        else:
            # Distinct chest sweep left-to-right + extended palm shape
            base_x = 0.42 + 0.01 * t
            base_y = 0.62 + 0.04 * math.sin(0.5 * t + phase)
            for i in range(21):
                vec[63 + i * 3] = base_x + 0.07 * (i / 21.0)
                vec[63 + i * 3 + 1] = base_y + 0.02 * math.cos(i * 0.3)
                vec[63 + i * 3 + 2] = 0.01 * (i / 21.0)
        # Left & right shoulder anchors
        vec[130], vec[131], vec[133] = 0.35, 0.45, 1.0
        vec[134], vec[135], vec[137] = 0.65, 0.45, 1.0
        frames.append(vec)
    return frames


def test_custom_interview_sign_record_train_and_hybrid_predict(tmp_path, monkeypatch):
    seed_database()
    isolated_service = CustomInterviewSignService(base_dir=tmp_path / "custom_studio")
    monkeypatch.setattr(custom_mod, "_custom_service_instance", isolated_service)

    # 1. Inspect catalog
    res_cat = client.get("/api/ai/custom/catalog")
    assert res_cat.status_code == 200
    cat_data = res_cat.json()
    assert cat_data["model_loaded"] is False
    assert any(item["slug"] == "python" for item in cat_data["catalog"])
    assert any(item["slug"] == "experience" for item in cat_data["catalog"])

    # 2. Save 3 sample clips for 'python' and 3 for 'experience'
    for idx in range(3):
        res_s1 = client.post(
            "/api/ai/custom/sample",
            json={
                "label": "python",
                "display_name": "Python Programming",
                "category": "technical",
                "landmarks": _make_sign_clip("python", phase=idx * 0.15),
            },
        )
        assert res_s1.status_code == 200
        assert res_s1.json()["sample_count"] == idx + 1

        res_s2 = client.post(
            "/api/ai/custom/sample",
            json={
                "label": "experience",
                "display_name": "Work Experience",
                "category": "professional",
                "landmarks": _make_sign_clip("experience", phase=idx * 0.15),
            },
        )
        assert res_s2.status_code == 200
        assert res_s2.json()["sample_count"] == idx + 1

    # 3. Train CPU classifier
    res_train = client.post("/api/ai/custom/train")
    assert res_train.status_code == 200
    train_data = res_train.json()
    assert train_data["trained"] is True
    assert train_data["classes_count"] == 2
    assert train_data["accuracy"] >= 0.90

    # 4. Studio standalone live test predicts 'python' accurately
    res_test = client.post(
        "/api/ai/custom/test",
        json={
            "landmarks": _make_sign_clip("python", phase=0.1),
            "confidence_threshold": 0.70,
        },
    )
    assert res_test.status_code == 200
    test_pred = res_test.json()
    assert test_pred["slug"] == "python"
    assert test_pred["display_name"] == "Python Programming"
    assert test_pred["confidence"] >= 0.70

    # 5. Live InterviewRoom /api/ai/predict in custom/hybrid mode creates DB prediction + transcript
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

    res_live = client.post(
        "/api/ai/predict",
        json={
            "interview_id": interview_id,
            "speaker_id": candidate_user_id,
            "landmarks": _make_sign_clip("experience", phase=0.1),
            "confidence_threshold": 0.70,
            "mode": "hybrid",
        },
    )
    assert res_live.status_code == 200
    live_data = res_live.json()
    assert live_data["slug"] == "experience"
    assert live_data["accepted"] is True
    assert live_data["transcript"]["content"] == "Work Experience"

    # Cleanup synthetic DB rows cleanly
    db = SessionLocal()
    try:
        if live_data.get("prediction_id"):
            db.query(Prediction).filter(Prediction.id == live_data["prediction_id"]).delete()
        if live_data.get("transcript", {}).get("id"):
            db.query(Transcript).filter(Transcript.id == live_data["transcript"]["id"]).delete()
        db.commit()
    finally:
        db.close()

    # 6. Clear sample route works cleanly
    res_del = client.delete("/api/ai/custom/sample/python")
    assert res_del.status_code == 200
    assert res_del.json()["removed"] is True
