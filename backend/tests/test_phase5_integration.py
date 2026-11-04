"""
Phase 5 Integration Tests: End-to-End User Flow & DB Persistence Verification.

Definition of Done (PRD Phase 5):
"Creating an interview in the UI persists to DB and reloads correctly.
Candidate & interviewer can log in, view/create/schedule interviews, enter room,
create transcripts/messages, persist in DB, and review reports."
"""

import uuid
from datetime import datetime, timezone, timedelta
import pytest
from fastapi import HTTPException

from backend.app.database import SessionLocal
from backend.app.seeds.seed_data import seed_database
from backend.app.models.user import User
from backend.app.models.candidate import Candidate
from backend.app.models.interviewer import Interviewer
from backend.app.models.interview import Interview
from backend.app.models.transcript import Transcript

from backend.app.schemas.user import UserCreate, UserLogin
from backend.app.schemas.interview import InterviewCreate, InterviewUpdate
from backend.app.schemas.transcript import TranscriptCreate

from backend.app.api.auth import register, login, get_current_user_profile
from backend.app.api.interviews import (
    create_interview,
    list_interviews,
    get_interview_by_id,
    update_interview,
    delete_interview,
)
from backend.app.api.transcripts import (
    create_transcript_entry,
    get_interview_transcripts,
)


@pytest.fixture(scope="module")
def db_session():
    seed_database()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def test_phase5_full_lifecycle_integration(db_session):
    """
    Complete End-to-End User Flow & Integration Verification:
    1. Candidate registration & login with role verification.
    2. Interviewer registration & login with role verification.
    3. Profile inspection via get_current_user_profile for candidate_id & interviewer_id.
    4. Interview scheduling with attached questions via create_interview (persisting to DB).
    5. Persistence & reload verification via get_interview_by_id.
    6. Candidate and Interviewer dashboard list queries (by profile ID and user ID).
    7. Interview room entry & status transition to 'in_progress'.
    8. Bidirectional real-time transcript persistence (speech caption & ISL prediction).
    9. Chronological transcript reload and review report metrics.
    10. Session completion ('completed') and cascade deletion cleanup.
    """

    # -------------------------------------------------------------
    # Step 1: Candidate Registration & Login
    # -------------------------------------------------------------
    cand_suffix = uuid.uuid4().hex[:6]
    cand_email = f"candidate.{cand_suffix}@signbridge.org"
    cand_password = "CandidatePassword123!"

    cand_reg = register(
        UserCreate(
            email=cand_email,
            password=cand_password,
            full_name=f"Pooja Patel {cand_suffix}",
            role="candidate",
            phone="+91-9876543299",
            education="M.Sc Artificial Intelligence",
            skills="Python, TensorFlow, MediaPipe, ISL",
            preferred_communication_mode="isl",
        ),
        db_session,
    )
    assert cand_reg.access_token is not None
    assert cand_reg.user.email == cand_email
    assert cand_reg.user.role == "candidate"
    cand_user_id = cand_reg.user.id

    cand_login = login(UserLogin(email=cand_email, password=cand_password), db_session)
    assert cand_login.access_token is not None
    assert cand_login.user.id == cand_user_id

    # -------------------------------------------------------------
    # Step 2: Interviewer Registration & Login
    # -------------------------------------------------------------
    inter_suffix = uuid.uuid4().hex[:6]
    inter_email = f"interviewer.{inter_suffix}@signbridge.org"
    inter_password = "InterviewerPassword123!"

    inter_reg = register(
        UserCreate(
            email=inter_email,
            password=inter_password,
            full_name=f"Dr. Arvind Raman {inter_suffix}",
            role="interviewer",
            department="Computer Vision & ML",
            designation="Principal Research Scientist",
        ),
        db_session,
    )
    assert inter_reg.access_token is not None
    assert inter_reg.user.role == "interviewer"
    inter_user_id = inter_reg.user.id

    inter_login = login(UserLogin(email=inter_email, password=inter_password), db_session)
    assert inter_login.access_token is not None

    # -------------------------------------------------------------
    # Step 3: Dynamic Profile Resolution via get_current_user_profile
    # -------------------------------------------------------------
    cand_db_user = db_session.query(User).filter(User.id == cand_user_id).first()
    cand_profile_data = get_current_user_profile(cand_db_user, db_session)
    assert cand_profile_data["user"].id == cand_user_id
    assert "candidate_id" in cand_profile_data["profile"]
    cand_profile_id = cand_profile_data["profile"]["candidate_id"]

    inter_db_user = db_session.query(User).filter(User.id == inter_user_id).first()
    inter_profile_data = get_current_user_profile(inter_db_user, db_session)
    assert inter_profile_data["user"].id == inter_user_id
    assert "interviewer_id" in inter_profile_data["profile"]
    inter_profile_id = inter_profile_data["profile"]["interviewer_id"]

    # -------------------------------------------------------------
    # Step 4: Schedule Interview with Attached Questions (FR-04, FR-05)
    # -------------------------------------------------------------
    start_time = datetime.now(timezone.utc) + timedelta(days=2)
    interview_payload = InterviewCreate(
        title="Machine Learning Engineer — ISL Gesture Recognition",
        candidate_id=cand_profile_id,
        interviewer_id=inter_profile_id,
        scheduled_start=start_time,
        duration_minutes=60,
        notes="Technical discussion on spatial-temporal graph CNNs and WebRTC streaming.",
        questions=[
            "Can you explain how spatial landmarks from MediaPipe are preprocessed?",
            "How do you handle temporal sequence segmentation in continuous sign language?",
            "What strategies do you use to maintain sub-50ms latency across networks?",
        ],
    )
    created = create_interview(interview_payload, db_session)
    interview_id = created.id
    assert created.title == interview_payload.title
    assert created.status == "scheduled"
    assert created.meeting_room_id.startswith("sb-room-")
    assert len(created.interview_questions) == 3
    assert created.interview_questions[0].question_order == 1

    # -------------------------------------------------------------
    # Step 5: Database Persistence & Reload Verification (DoD Exit Criteria)
    # -------------------------------------------------------------
    reloaded = get_interview_by_id(interview_id, db_session)
    assert reloaded.id == interview_id
    assert reloaded.title == interview_payload.title
    assert reloaded.candidate_id == cand_profile_id
    assert reloaded.candidate.user.email == cand_email
    assert reloaded.interviewer_id == inter_profile_id
    assert reloaded.interviewer.user.email == inter_email
    assert len(reloaded.interview_questions) == 3

    # -------------------------------------------------------------
    # Step 6: Candidate & Interviewer Dashboard List Queries
    # -------------------------------------------------------------
    # Interviewer queries their dashboard
    inter_interviews = list_interviews(db=db_session, interviewer_id=inter_profile_id)
    assert any(i.id == interview_id for i in inter_interviews)

    # Candidate queries by candidate profile ID
    cand_interviews = list_interviews(db=db_session, candidate_id=cand_profile_id)
    assert any(i.id == interview_id for i in cand_interviews)

    # Candidate queries by candidate User ID (dynamic fallback)
    cand_uid_interviews = list_interviews(db=db_session, candidate_id=cand_user_id)
    assert any(i.id == interview_id for i in cand_uid_interviews)

    # -------------------------------------------------------------
    # Step 7: Enter Interview Room & Transition State to 'in_progress'
    # -------------------------------------------------------------
    in_prog = update_interview(interview_id, InterviewUpdate(status="in_progress"), db_session)
    assert in_prog.status == "in_progress"

    # Verify persisted in database
    db_check = get_interview_by_id(interview_id, db_session)
    assert db_check.status == "in_progress"

    # -------------------------------------------------------------
    # Step 8: Real-Time Bidirectional Transcripts Exchange (FR-07, FR-08, FR-09)
    # -------------------------------------------------------------
    # 8a: Interviewer asks question (Speech caption)
    t1 = create_transcript_entry(
        TranscriptCreate(
            interview_id=interview_id,
            speaker_role="interviewer",
            speaker_id=inter_user_id,
            message_type="speech_caption",
            content="Good morning Pooja! Could you walk us through your MediaPipe pipeline?",
            confidence_score=0.995,
        ),
        db_session,
    )
    assert t1.id is not None

    # 8b: Candidate signs response (ISL translation)
    t2 = create_transcript_entry(
        TranscriptCreate(
            interview_id=interview_id,
            speaker_role="candidate",
            speaker_id=cand_user_id,
            message_type="sign_prediction",
            content="Good morning. I extract 21 3D hand landmarks and normalize them by wrist origin.",
            confidence_score=0.968,
        ),
        db_session,
    )
    assert t2.id is not None

    # 8c: Interviewer follow-up
    t3 = create_transcript_entry(
        TranscriptCreate(
            interview_id=interview_id,
            speaker_role="interviewer",
            speaker_id=inter_user_id,
            message_type="speech_caption",
            content="Excellent! How do you handle occlusion when hands cross over?",
            confidence_score=0.988,
        ),
        db_session,
    )
    assert t3.id is not None

    # 8d: Candidate second sign response
    t4 = create_transcript_entry(
        TranscriptCreate(
            interview_id=interview_id,
            speaker_role="candidate",
            speaker_id=cand_user_id,
            message_type="sign_prediction",
            content="We use dual-hand pose tracking with LSTM memory gates to infer occluded keypoints.",
            confidence_score=0.952,
        ),
        db_session,
    )
    assert t4.id is not None

    # -------------------------------------------------------------
    # Step 9: Chronological Transcript Reload & Review Report
    # -------------------------------------------------------------
    transcripts = get_interview_transcripts(interview_id, db=db_session)
    assert len(transcripts) == 4

    # Verify chronological sequence and speaker roles
    assert transcripts[0].speaker_role == "interviewer"
    assert transcripts[0].message_type == "speech_caption"
    assert "MediaPipe" in transcripts[0].content

    assert transcripts[1].speaker_role == "candidate"
    assert transcripts[1].message_type == "sign_prediction"
    assert "landmarks" in transcripts[1].content

    assert transcripts[2].speaker_role == "interviewer"
    assert transcripts[3].speaker_role == "candidate"

    # Compute candidate confidence metrics
    cand_scores = [t.confidence_score for t in transcripts if t.speaker_role == "candidate"]
    assert len(cand_scores) == 2
    avg_conf = sum(cand_scores) / len(cand_scores)
    assert avg_conf > 0.95

    # -------------------------------------------------------------
    # Step 10: Conclude Interview & Cascade Deletion Verification
    # -------------------------------------------------------------
    concluded = update_interview(interview_id, InterviewUpdate(status="completed"), db_session)
    assert concluded.status == "completed"

    # Verify reload reflects completed state
    completed_check = get_interview_by_id(interview_id, db_session)
    assert completed_check.status == "completed"

    # Cascade delete interview session
    delete_interview(interview_id, db_session)

    # Confirm interview 404s
    with pytest.raises(HTTPException) as exc_info:
        get_interview_by_id(interview_id, db_session)
    assert exc_info.value.status_code == 404

    # Confirm child transcripts cascaded and also raise 404
    with pytest.raises(HTTPException) as trans_exc:
        get_interview_transcripts(interview_id, db=db_session)
    assert trans_exc.value.status_code == 404
