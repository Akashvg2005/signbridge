"""
Test Target Candidate Interview Routing & Filtering:
Verifies that scheduled interviews reach the exact intended target candidate,
and that filtering prevents cross-candidate exposure.
"""
import uuid
import pytest
from datetime import datetime, timezone
from backend.app.database import SessionLocal
from backend.app.models.user import User
from backend.app.models.candidate import Candidate
from backend.app.models.interviewer import Interviewer
from backend.app.models.interview import Interview
from backend.app.core.security import hash_password
from backend.app.api.interviews import list_interviews, create_interview
from backend.app.schemas.interview import InterviewCreate


@pytest.fixture
def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def test_target_candidate_interview_routing(db_session):
    uid_suffix = uuid.uuid4().hex[:6]

    # 1. Create Interviewer
    interviewer_user = User(
        email=f"interviewer.{uid_suffix}@techcorp.com",
        password_hash=hash_password("Password123!"),
        full_name=f"Lead Interviewer {uid_suffix}",
        role="interviewer",
    )
    db_session.add(interviewer_user)
    db_session.commit()
    db_session.refresh(interviewer_user)

    interviewer_profile = Interviewer(
        user_id=interviewer_user.id,
        department="AI & Machine Learning",
        designation="Staff ML Manager",
    )
    db_session.add(interviewer_profile)
    db_session.commit()
    db_session.refresh(interviewer_profile)

    # 2. Create Candidate A (Target User)
    cand_a_user = User(
        email=f"target.candidate.{uid_suffix}@gmail.com",
        password_hash=hash_password("Password123!"),
        full_name=f"Target Candidate {uid_suffix}",
        role="candidate",
    )
    db_session.add(cand_a_user)
    db_session.commit()
    db_session.refresh(cand_a_user)

    cand_a_profile = Candidate(
        user_id=cand_a_user.id,
        preferred_communication_mode="isl",
        skills="React, WebRTC, MediaPipe",
    )
    db_session.add(cand_a_profile)
    db_session.commit()
    db_session.refresh(cand_a_profile)

    # 3. Create Candidate B (Other User)
    cand_b_user = User(
        email=f"other.candidate.{uid_suffix}@gmail.com",
        password_hash=hash_password("Password123!"),
        full_name=f"Other Candidate {uid_suffix}",
        role="candidate",
    )
    db_session.add(cand_b_user)
    db_session.commit()
    db_session.refresh(cand_b_user)

    cand_b_profile = Candidate(
        user_id=cand_b_user.id,
        preferred_communication_mode="isl",
        skills="Python, SQL",
    )
    db_session.add(cand_b_profile)
    db_session.commit()
    db_session.refresh(cand_b_profile)

    # 4. Schedule interview specifically for Candidate A
    payload = InterviewCreate(
        title=f"AI Engineer Session for {cand_a_user.full_name}",
        candidate_id=cand_a_profile.id,
        interviewer_id=interviewer_profile.id,
        scheduled_start=datetime.now(timezone.utc),
        duration_minutes=45,
        status="scheduled",
        notes="Targeted ISL assessment",
        questions=["Describe your experience with WebRTC video pipeline."],
    )
    created = create_interview(interview_in=payload, db=db_session)
    assert created.id is not None
    assert created.candidate_id == cand_a_profile.id

    # 5. Query interviews filtering by Candidate A's candidate_id
    cand_a_interviews = list_interviews(candidate_id=cand_a_profile.id, db=db_session)
    assert any(i.id == created.id for i in cand_a_interviews)
    for i in cand_a_interviews:
        assert i.candidate_id == cand_a_profile.id or i.candidate.user_id == cand_a_profile.user_id

    # 6. Query interviews filtering by Candidate B's candidate_id
    cand_b_interviews = list_interviews(candidate_id=cand_b_profile.id, db=db_session)
    assert not any(i.id == created.id for i in cand_b_interviews)

    # 7. Query interviews filtering by Candidate A's user_id
    cand_a_user_interviews = list_interviews(candidate_id=cand_a_user.id, db=db_session)
    assert any(i.id == created.id for i in cand_a_user_interviews)

    # Cleanup
    db_session.delete(created)
    db_session.delete(cand_a_profile)
    db_session.delete(cand_a_user)
    db_session.delete(cand_b_profile)
    db_session.delete(cand_b_user)
    db_session.delete(interviewer_profile)
    db_session.delete(interviewer_user)
    db_session.commit()

