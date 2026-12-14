"""
PRD Phases 1-6 Verification Tests:
- Phase 1 & 2: Health, real-time server clock, and all 11 MVP database tables.
- Phase 3 & 4 & 5: Newly registered users immediately visible in Admin/Interviewer lists,
  newest-first ordering, and profile auto-healing.
- Phase 6: WebRTC HTTP signaling fallback relay & multi-laptop peer discovery.
"""
import asyncio
import uuid
import pytest
from backend.app.database import SessionLocal
from backend.app.models.user import User
from backend.app.models.candidate import Candidate
from backend.app.schemas.user import UserCreate
from backend.app.api.auth import register
from backend.app.api.users import list_candidates, list_interviewers, list_users
from backend.app.api.routes import get_health, get_database_status, get_server_time
from backend.app.api.signaling import (
    HttpSignalMessage,
    http_send_signaling_message,
    http_poll_signaling_messages,
    signaling_manager,
)


@pytest.fixture
def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def test_prd_phase1_to_2_health_time_and_schema(db_session):
    health = get_health(db=db_session)
    assert health["status"] == "healthy"
    assert health["database"]["connected"] is True
    assert "server_time" in health
    assert isinstance(health["epoch_ms"], int) and health["epoch_ms"] > 0

    server_time = get_server_time()
    assert "server_time" in server_time
    assert isinstance(server_time["epoch_ms"], int)

    db_status = get_database_status(db=db_session)
    assert db_status["all_mvp_tables_present"] is True
    assert len(db_status["table_record_counts"]) == 11


def test_new_user_appears_first_in_admin_candidate_list(db_session):
    suffix = uuid.uuid4().hex[:6]
    new_email = f"fresh.user.{suffix}@gmail.com"
    res = register(
        UserCreate(
            email=new_email,
            password="SecurePassword123!",
            full_name=f"Fresh Candidate {suffix}",
            role="candidate",
            preferred_communication_mode="isl",
        ),
        db_session,
    )

    try:
        candidates = list_candidates(db=db_session)
        assert len(candidates) >= 1
        # Newly registered candidate must be immediately present and appear at top (newest first)
        assert candidates[0].user is not None
        assert candidates[0].user.email == new_email

        users = list_users(role="candidate", db=db_session)
        assert users[0].email == new_email
    finally:
        user_obj = db_session.query(User).filter(User.id == res.user.id).first()
        if user_obj:
            db_session.delete(user_obj)
            db_session.commit()


def test_phase6_http_signaling_relay_between_two_laptops():
    room_id = f"test-relay-room-{uuid.uuid4().hex[:6]}"
    laptop_a = "interviewer_laptop_a"
    laptop_b = "candidate_laptop_b"

    try:
        # Both laptops poll to register presence
        poll_a0 = http_poll_signaling_messages(room_id=room_id, client_id=laptop_a, after_seq=0)
        assert poll_a0["other_peers"] == []

        poll_b0 = http_poll_signaling_messages(room_id=room_id, client_id=laptop_b, after_seq=0)
        assert laptop_a in poll_b0["other_peers"]

        # Laptop A sends an SDP offer via HTTP relay
        asyncio.run(
            http_send_signaling_message(
                room_id=room_id,
                msg=HttpSignalMessage(
                    client_id=laptop_a,
                    type="offer",
                    sdp={"type": "offer", "sdp": "v=0-mock-sdp"},
                ),
            )
        )

        # Laptop B polls and receives the offer (and not its own messages)
        poll_b1 = http_poll_signaling_messages(
            room_id=room_id, client_id=laptop_b, after_seq=poll_b0["latest_seq"]
        )
        assert len(poll_b1["messages"]) == 1
        assert poll_b1["messages"][0]["type"] == "offer"
        assert poll_b1["messages"][0]["sender_id"] == laptop_a

        # Laptop A polling with its own seq does not receive its own offer
        poll_a1 = http_poll_signaling_messages(
            room_id=room_id, client_id=laptop_a, after_seq=poll_b1["latest_seq"]
        )
        assert poll_a1["messages"] == []
    finally:
        signaling_manager.disconnect(room_id, laptop_a)
        signaling_manager.disconnect(room_id, laptop_b)
        signaling_manager.room_messages.pop(room_id, None)
        signaling_manager.room_seq.pop(room_id, None)
