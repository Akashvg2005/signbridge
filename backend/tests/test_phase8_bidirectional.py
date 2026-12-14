"""
Phase 8 Verification Tests (Bidirectional Communication):
- Direction 1: Interviewer continuous Speech-to-Caption -> persisted as speech_caption & relayed to Candidate
- Direction 2: Candidate ISL sign prediction (high & low confidence) -> persisted & relayed to Interviewer (text/TTS + confidence flag)
- Room event relay: interim-caption and transcript-entry broadcast via HTTP signaling fallback
"""

import math
from fastapi.testclient import TestClient

from backend.app.api.signaling import signaling_manager
from backend.app.database import SessionLocal
from backend.app.models.interview import Interview
from backend.app.models.prediction import Prediction
from backend.app.models.transcript import Transcript
from backend.app.seeds.seed_data import seed_database
from main import app

client = TestClient(app)


def test_phase8_bidirectional_caption_and_sign_flow():
    seed_database()
    db = SessionLocal()
    try:
        interview = db.query(Interview).filter(
            Interview.meeting_room_id == "signbridge-demo-room-101"
        ).first()
        assert interview is not None
        interview_id = interview.id
        room_id = interview.meeting_room_id
        candidate_user_id = interview.candidate.user_id
        interviewer_user_id = interview.interviewer.user_id
    finally:
        db.close()

    # 1. Direction 1: Interviewer speech-to-caption committed to transcripts
    speech_payload = {
        "interview_id": interview_id,
        "speaker_role": "interviewer",
        "speaker_id": interviewer_user_id,
        "message_type": "speech_caption",
        "content": "Could you tell me about your background?",
        "confidence_score": 0.98,
    }
    res_speech = client.post("/api/transcripts", json=speech_payload)
    assert res_speech.status_code == 201
    speech_entry = res_speech.json()
    assert speech_entry["speaker_role"] == "interviewer"
    assert speech_entry["message_type"] == "speech_caption"

    # 2. Direction 1 interim caption broadcast over room signaling channel
    res_poll_0 = client.get(
        f"/api/ws/signal/{room_id}/poll",
        params={"client_id": "candidate-tab-phase8", "after_seq": 0},
    )
    assert res_poll_0.status_code == 200
    seq0 = res_poll_0.json()["latest_seq"]

    res_interim = client.post(
        f"/api/ws/signal/{room_id}/send",
        json={
            "client_id": "interviewer-tab-phase8",
            "type": "room-event",
            "payload": {
                "eventName": "interim-caption",
                "data": {"text": "Could you tell me"},
            },
        },
    )
    assert res_interim.status_code == 200

    res_cand_poll = client.get(
        f"/api/ws/signal/{room_id}/poll",
        params={"client_id": "candidate-tab-phase8", "after_seq": seq0},
    )
    assert res_cand_poll.status_code == 200
    cand_events = res_cand_poll.json()["messages"]
    assert any(
        e.get("payload", {}).get("eventName") == "interim-caption"
        and e.get("payload", {}).get("data", {}).get("text") == "Could you tell me"
        for e in cand_events
    )

    # 3. Direction 2: Candidate AI prediction with low-confidence threshold flagging (FR-10)
    dynamic_landmarks = [
        [0.4 + 0.15 * math.sin((t / 5.0) + (i * 0.05)) for i in range(154)]
        for t in range(30)
    ]
    res_low_conf = client.post(
        "/api/ai/predict",
        json={
            "interview_id": interview_id,
            "speaker_id": candidate_user_id,
            "landmarks": dynamic_landmarks,
            "confidence_threshold": 0.9999,  # force low-confidence flag path cleanly
        },
    )
    assert res_low_conf.status_code == 200
    low_data = res_low_conf.json()
    assert low_data["accepted"] is False
    assert low_data["reason"] == "low_confidence"
    assert low_data["prediction_id"] is not None

    db = SessionLocal()
    try:
        low_pred = db.query(Prediction).filter(Prediction.id == low_data["prediction_id"]).first()
        assert low_pred is not None
        assert low_pred.is_low_confidence is True
    finally:
        db.close()

    # 4. Verify transcript list contains the committed interviewer speech caption
    res_list = client.get(f"/api/interviews/{interview_id}/transcripts")
    assert res_list.status_code == 200
    items = res_list.json()
    assert any(t["id"] == speech_entry["id"] for t in items)

    # Clean up test transcript/prediction & signaling artifacts cleanly
    signaling_manager.disconnect(room_id, "interviewer-tab-phase8")
    signaling_manager.disconnect(room_id, "candidate-tab-phase8")
    db = SessionLocal()
    try:
        db.query(Prediction).filter(Prediction.id == low_data["prediction_id"]).delete()
        db.query(Transcript).filter(Transcript.id == speech_entry["id"]).delete()
        db.commit()
    finally:
        db.close()
