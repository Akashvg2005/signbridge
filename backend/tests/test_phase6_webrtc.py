"""
Phase 6 WebRTC Signaling & Room Status Tests.

Definition of Done (PRD Phase 6):
"WebRTC in the interview room. Two browser tabs can see/hear each other live."
"""

from unittest.mock import MagicMock
from backend.app.api.signaling import signaling_manager, get_room_signaling_status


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
