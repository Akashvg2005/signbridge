import uuid
import pytest
from datetime import datetime, timezone, timedelta
from backend.app.database import SessionLocal
from backend.app.seeds.seed_data import seed_database
from backend.app.models.user import User
from backend.app.models.candidate import Candidate
from backend.app.models.interviewer import Interviewer
from backend.app.models.interview import Interview
from backend.app.models.transcript import Transcript

from backend.app.schemas.user import UserCreate, UserLogin, UserUpdate
from backend.app.schemas.candidate import CandidateUpdate
from backend.app.schemas.interviewer import InterviewerUpdate
from backend.app.schemas.interview import InterviewCreate, InterviewUpdate
from backend.app.schemas.transcript import TranscriptCreate, TranscriptUpdate
from backend.app.schemas.question import InterviewQuestionCreate

from backend.app.api.auth import register, login, get_current_user_profile
from backend.app.api.users import (
    list_users,
    get_user_by_id,
    update_user,
    delete_user,
    get_candidate,
    update_candidate,
    get_interviewer,
    update_interviewer,
)
from backend.app.api.interviews import (
    create_interview,
    list_interviews,
    get_interview_by_id,
    update_interview,
    delete_interview,
    add_question_to_interview,
    list_interview_questions,
)
from backend.app.api.transcripts import (
    create_transcript_entry,
    get_interview_transcripts,
    get_transcript_by_id,
    update_transcript_entry,
    delete_transcript_entry,
)
from fastapi import HTTPException


@pytest.fixture(scope="module")
def db_session():
    seed_database()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ==========================================
# 1. AUTH API TESTS (FR-01, FR-02, FR-03)
# ==========================================

def test_auth_register_candidate(db_session):
    unique_suffix = uuid.uuid4().hex[:6]
    candidate_in = UserCreate(
        email=f"ananya.{unique_suffix}@gmail.com",
        full_name="Ananya Sharma",
        password="securePassword123!",
        role="candidate",
        phone="+91-9123456780",
        education="B.Sc Computer Science",
        skills="Python, SQL, ISL Fluent",
        preferred_communication_mode="isl",
    )

    res = register(candidate_in, db_session)
    assert res.access_token is not None
    assert res.token_type == "bearer"
    assert res.user.email == candidate_in.email
    assert res.user.role == "candidate"

    # Verify candidate profile was automatically created and linked
    candidate_prof = db_session.query(Candidate).filter(Candidate.user_id == res.user.id).first()
    assert candidate_prof is not None
    assert candidate_prof.education == "B.Sc Computer Science"
    assert candidate_prof.preferred_communication_mode == "isl"


def test_auth_register_interviewer(db_session):
    unique_suffix = uuid.uuid4().hex[:6]
    interviewer_in = UserCreate(
        email=f"marcus.{unique_suffix}@techcorp.com",
        full_name="Marcus Vance",
        password="securePassword123!",
        role="interviewer",
        department="Platform Infrastructure",
        designation="Principal Architect",
    )

    res = register(interviewer_in, db_session)
    assert res.access_token is not None
    assert res.user.email == interviewer_in.email
    assert res.user.role == "interviewer"

    # Verify interviewer profile was automatically created
    interviewer_prof = db_session.query(Interviewer).filter(Interviewer.user_id == res.user.id).first()
    assert interviewer_prof is not None
    assert interviewer_prof.department == "Platform Infrastructure"
    assert interviewer_prof.designation == "Principal Architect"


def test_auth_register_duplicate_email_fails(db_session):
    existing_user = db_session.query(User).first()
    user_dup = UserCreate(
        email=existing_user.email,
        full_name="Duplicate Name",
        password="password123",
        role="candidate",
    )

    with pytest.raises(HTTPException) as exc:
        register(user_dup, db_session)
    assert exc.value.status_code == 409


def test_auth_login_success(db_session):
    unique_suffix = uuid.uuid4().hex[:6]
    email = f"testlogin.{unique_suffix}@example.com"
    pwd = "mySecretPassword123!"

    register(
        UserCreate(email=email, full_name="Login Tester", password=pwd, role="interviewer"),
        db_session,
    )

    # Login with valid password
    login_res = login(UserLogin(email=email, password=pwd), db_session)
    assert login_res.access_token is not None
    assert login_res.user.email == email


def test_auth_login_invalid_password_fails(db_session):
    existing_user = db_session.query(User).filter(User.role == "candidate").first()
    with pytest.raises(HTTPException) as exc:
        login(UserLogin(email=existing_user.email, password="wrongPassword!"), db_session)
    assert exc.value.status_code == 401


# ==========================================
# 2. USER & PROFILE CRUD TESTS
# ==========================================

def test_list_and_filter_users(db_session):
    all_users = list_users(None, db_session)
    assert len(all_users) >= 3

    candidates = list_users("candidate", db_session)
    assert len(candidates) >= 1
    assert all(u.role == "candidate" for u in candidates)

    interviewers = list_users("interviewer", db_session)
    assert len(interviewers) >= 1
    assert all(u.role == "interviewer" for u in interviewers)


def test_get_and_update_user(db_session):
    user = db_session.query(User).filter(User.role == "candidate").first()
    fetched = get_user_by_id(user.id, db_session)
    assert fetched.id == user.id

    # Update full_name
    updated = update_user(
        user.id,
        UserUpdate(full_name="Updated Name Candidate"),
        db_session,
    )
    assert updated.full_name == "Updated Name Candidate"


def test_candidate_and_interviewer_profile_update(db_session):
    cand = db_session.query(Candidate).first()
    updated_cand = update_candidate(
        cand.id,
        CandidateUpdate(skills="Python, PyTorch, Real-Time WebRTC, ISL", phone="+91-9999988888"),
        db_session,
    )
    assert updated_cand.skills == "Python, PyTorch, Real-Time WebRTC, ISL"
    assert updated_cand.phone == "+91-9999988888"

    interviewer = db_session.query(Interviewer).first()
    updated_int = update_interviewer(
        interviewer.id,
        InterviewerUpdate(designation="Director of Engineering"),
        db_session,
    )
    assert updated_int.designation == "Director of Engineering"


# ==========================================
# 3. INTERVIEWS CRUD TESTS (FR-04, FR-05)
# ==========================================

def test_interview_full_lifecycle_crud(db_session):
    candidate = db_session.query(Candidate).first()
    interviewer = db_session.query(Interviewer).first()

    now = datetime.now(timezone.utc)
    interview_in = InterviewCreate(
        title="Senior AI Engineer Interview",
        candidate_id=candidate.id,
        interviewer_id=interviewer.id,
        scheduled_start=now + timedelta(days=2),
        duration_minutes=60,
        status="scheduled",
        notes="Assess computer vision landmarks & ISL model architecture understanding.",
        questions=[
            "Please describe your experience working with real-time video streams.",
            "How do you handle low-confidence predictions in ML translation models?",
        ],
    )

    # 1. CREATE Interview
    created = create_interview(interview_in, db_session)
    assert created.id is not None
    assert created.title == "Senior AI Engineer Interview"
    assert created.candidate_id == candidate.id
    assert created.interviewer_id == interviewer.id
    assert created.meeting_room_id.startswith("sb-room-")
    assert len(created.interview_questions) == 2

    # 2. READ Interview
    fetched = get_interview_by_id(created.id, db_session)
    assert fetched.id == created.id
    assert fetched.candidate.id == candidate.id
    assert fetched.interviewer.id == interviewer.id

    # 3. UPDATE Interview status
    updated = update_interview(
        created.id,
        InterviewUpdate(status="in_progress", notes="Interview started and live."),
        db_session,
    )
    assert updated.status == "in_progress"
    assert updated.notes == "Interview started and live."

    # 4. ADD custom question during interview (FR-05)
    new_q = add_question_to_interview(
        created.id,
        InterviewQuestionCreate(
            interview_id=created.id,
            question_order=3,
            custom_prompt="Can you explain your final year project on SignBridge?",
            status="pending",
        ),
        db_session,
    )
    assert new_q.custom_prompt == "Can you explain your final year project on SignBridge?"

    questions = list_interview_questions(created.id, db_session)
    assert len(questions) == 3

    # ==========================================
    # 4. TRANSCRIPTS CRUD (FR-09, FR-10)
    # ==========================================

    # A. Interviewer speaks (Speech-to-text caption)
    t1 = create_transcript_entry(
        TranscriptCreate(
            interview_id=created.id,
            speaker_role="interviewer",
            speaker_id=interviewer.user_id,
            message_type="speech_caption",
            content="Welcome to the interview! Can you introduce yourself?",
        ),
        db_session,
    )
    assert t1.id is not None
    assert t1.speaker_role == "interviewer"
    assert t1.message_type == "speech_caption"

    # B. Candidate signs (ISL prediction translation with confidence score)
    t2 = create_transcript_entry(
        TranscriptCreate(
            interview_id=created.id,
            speaker_role="candidate",
            speaker_id=candidate.user_id,
            message_type="sign_prediction",
            content="Hello. Thank you. I have experience in Python.",
            confidence_score=0.965,
        ),
        db_session,
    )
    assert t2.id is not None
    assert t2.speaker_role == "candidate"
    assert t2.message_type == "sign_prediction"
    assert t2.confidence_score == 0.965

    # C. RETRIEVE Chronological Transcripts (FR-09)
    transcripts = get_interview_transcripts(created.id, None, None, db_session)
    assert len(transcripts) == 2
    assert transcripts[0].content == "Welcome to the interview! Can you introduce yourself?"
    assert transcripts[1].content == "Hello. Thank you. I have experience in Python."

    # D. UPDATE Transcript entry
    upd_t = update_transcript_entry(
        t2.id,
        TranscriptUpdate(content="Hello. Thank you. I have strong experience in Python."),
        db_session,
    )
    assert upd_t.content == "Hello. Thank you. I have strong experience in Python."

    # E. DELETE Transcript entry
    delete_transcript_entry(t1.id, db_session)
    remaining_transcripts = get_interview_transcripts(created.id, None, None, db_session)
    assert len(remaining_transcripts) == 1

    # 5. DELETE Interview (Cascade test)
    delete_interview(created.id, db_session)
    with pytest.raises(HTTPException) as exc:
        get_interview_by_id(created.id, db_session)
    assert exc.value.status_code == 404

