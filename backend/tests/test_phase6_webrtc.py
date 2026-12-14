"""
Phase 6 WebRTC Signaling & Room Status Tests.

Definition of Done (PRD Phase 6):
"WebRTC in the interview room. Two browser tabs can see/hear each other live."
"""

import asyncio
from unittest.mock import MagicMock
from backend.app.api.signaling import (
    signaling_manager,
    get_room_signaling_status,
    get_room_lobby_status,
    request_room_entry,
    decide_room_entry,
    leave_room_lobby,
    LobbyJoinRequest,
    LobbyDecisionRequest,
    LobbyLeaveRequest,
)


def test_webrtc_signaling_manager_lifecycle():
    room_id = "test-sb-room-webrtc-1"

    # 1. Initial State
    assert signaling_manager.get_peer_count(room_id) == 0
    initial_status = get_room_signaling_status(room_id)
    assert initial_status["room_id"] == room_id
    assert initial_status["active_peers"] == 0
    assert initial_status["status"] == "waiting"

    # 2. Add Candidate Peer
    mock_candidate_ws = MagicMock()
    if room_id not in signaling_manager.rooms:
        signaling_manager.rooms[room_id] = {}
    signaling_manager.rooms[room_id]["candidate_peer"] = mock_candidate_ws

    assert signaling_manager.get_peer_count(room_id) == 1
    candidate_status = get_room_signaling_status(room_id)
    assert candidate_status["active_peers"] == 1
    assert candidate_status["status"] == "ready"

    # 3. Add Interviewer Peer
    mock_interviewer_ws = MagicMock()
    signaling_manager.rooms[room_id]["interviewer_peer"] = mock_interviewer_ws

    assert signaling_manager.get_peer_count(room_id) == 2
    full_status = get_room_signaling_status(room_id)
    assert full_status["active_peers"] == 2
    assert full_status["status"] == "ready"

    # 4. Disconnect Candidate
    signaling_manager.disconnect(room_id, "candidate_peer")
    assert signaling_manager.get_peer_count(room_id) == 1
    assert "candidate_peer" not in signaling_manager.rooms[room_id]
    assert "interviewer_peer" in signaling_manager.rooms[room_id]

    # 5. Disconnect Interviewer & Verify Room Purge
    signaling_manager.disconnect(room_id, "interviewer_peer")
    assert signaling_manager.get_peer_count(room_id) == 0
    assert room_id not in signaling_manager.rooms


def test_waiting_lobby_ask_to_join_admit_decline():
    room_id = "test-lobby-room-1"
    cand_uid = "cand-user-1"

    try:
        # 1. Initially idle
        state0 = get_room_lobby_status(room_id, user_id=cand_uid)
        assert state0["user_status"] == "idle"
        assert state0["pending_requests"] == []

        # 2. Candidate clicks Ask to Join
        req_res = asyncio.run(
            request_room_entry(
                room_id,
                LobbyJoinRequest(
                    user_id=cand_uid,
                    full_name="Akash V G",
                    email="akash@example.com",
                    role="candidate",
                ),
            )
        )
        assert req_res["status"] == "pending"

        # 3. Interviewer sees pending request
        state1 = get_room_lobby_status(room_id, user_id=cand_uid)
        assert state1["user_status"] == "pending"
        assert len(state1["pending_requests"]) == 1
        assert state1["pending_requests"][0]["user_id"] == cand_uid

        # 4. Interviewer declines first
        dec_decl = asyncio.run(
            decide_room_entry(
                room_id,
                LobbyDecisionRequest(target_user_id=cand_uid, decision="declined", decided_by="int-1"),
            )
        )
        assert dec_decl["user_status"] == "declined"
        assert dec_decl["pending_requests"] == []

        # 5. Candidate asks again -> pending
        req_again = asyncio.run(
            request_room_entry(
                room_id,
                LobbyJoinRequest(user_id=cand_uid, full_name="Akash V G", role="candidate"),
            )
        )
        assert req_again["status"] == "pending"

        # 6. Interviewer admits -> admitted
        dec_adm = asyncio.run(
            decide_room_entry(
                room_id,
                LobbyDecisionRequest(target_user_id=cand_uid, decision="admitted", decided_by="int-1"),
            )
        )
        assert dec_adm["user_status"] == "admitted"
        assert dec_adm["pending_requests"] == []

        # 7. Candidate leaves -> reset to idle
        asyncio.run(leave_room_lobby(room_id, LobbyLeaveRequest(user_id=cand_uid)))
        state_end = get_room_lobby_status(room_id, user_id=cand_uid)
        assert state_end["user_status"] == "idle"
    finally:
        signaling_manager.leave_lobby(room_id, cand_uid)
        signaling_manager.room_messages.pop(room_id, None)
        signaling_manager.room_seq.pop(room_id, None)
