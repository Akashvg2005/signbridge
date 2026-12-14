import logging
import time
from collections import deque
from typing import Dict, Deque, List, Optional, Any, Set
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from pydantic import BaseModel

logger = logging.getLogger("signbridge.signaling")

router = APIRouter(tags=["WebRTC Signaling"])


class HttpSignalMessage(BaseModel):
    client_id: str
    type: str
    sdp: Optional[Any] = None
    candidate: Optional[Any] = None
    senderId: Optional[str] = None
    payload: Optional[Any] = None


class LobbyJoinRequest(BaseModel):
    user_id: str
    full_name: str
    email: Optional[str] = None
    role: str = "candidate"


class LobbyDecisionRequest(BaseModel):
    target_user_id: str
    decision: str  # "admitted" | "declined"
    decided_by: Optional[str] = None


class LobbyLeaveRequest(BaseModel):
    user_id: str


class SignalingManager:
    """
    Manages WebRTC signaling sessions per meeting room.
    Facilitates SDP Offer/Answer exchanges, ICE candidate forwarding,
    waiting-lobby admission control, room state sync, and HTTP polling fallback.
    """

    def __init__(self):
        # room_id -> {client_id: WebSocket}
        self.rooms: Dict[str, Dict[str, WebSocket]] = {}
        # HTTP signaling fallback ring buffer: room_id -> deque of {seq, sender_id, data, ts}
        self.room_messages: Dict[str, Deque[dict]] = {}
        self.room_seq: Dict[str, int] = {}
        # Track active HTTP-only peers with last seen timestamp
        self.http_peers: Dict[str, Dict[str, float]] = {}
        # Waiting Lobby admission tracking per room
        self.pending_requests: Dict[str, Dict[str, dict]] = {}
        self.admitted_users: Dict[str, Set[str]] = {}
        self.declined_users: Dict[str, Set[str]] = {}

    def _record_message(self, room_id: str, sender_client_id: str, message: dict) -> dict:
        if room_id not in self.room_messages:
            self.room_messages[room_id] = deque(maxlen=200)
            self.room_seq[room_id] = 0
        self.room_seq[room_id] += 1
        seq = self.room_seq[room_id]
        envelope = {
            **message,
            "seq": seq,
            "sender_id": sender_client_id,
            "room_id": room_id,
        }
        self.room_messages[room_id].append(envelope)
        return envelope

    async def connect(self, room_id: str, client_id: str, websocket: WebSocket):
        await websocket.accept()
        if room_id not in self.rooms:
            self.rooms[room_id] = {}
        self.rooms[room_id][client_id] = websocket
        logger.info(f"Peer '{client_id}' joined room '{room_id}'. Total peers: {len(self.rooms[room_id])}")

    def disconnect(self, room_id: str, client_id: str):
        if room_id in self.rooms:
            self.rooms[room_id].pop(client_id, None)
            logger.info(f"Peer '{client_id}' left room '{room_id}'. Remaining: {len(self.rooms[room_id])}")
            if not self.rooms[room_id]:
                del self.rooms[room_id]
        if room_id in self.http_peers:
            self.http_peers[room_id].pop(client_id, None)
            if not self.http_peers[room_id]:
                del self.http_peers[room_id]

    def touch_http_peer(self, room_id: str, client_id: str) -> List[str]:
        now = time.time()
        if room_id not in self.http_peers:
            self.http_peers[room_id] = {}
        self.http_peers[room_id][client_id] = now
        # Prune stale HTTP peers (> 25s)
        stale = [cid for cid, ts in self.http_peers[room_id].items() if now - ts > 25]
        for cid in stale:
            self.http_peers[room_id].pop(cid, None)
        ws_peers = set(self.rooms.get(room_id, {}).keys())
        http_peers = set(self.http_peers.get(room_id, {}).keys())
        return sorted((ws_peers | http_peers) - {client_id})

    def get_peer_count(self, room_id: str) -> int:
        ws_peers = set(self.rooms.get(room_id, {}).keys())
        now = time.time()
        http_peers = {
            cid for cid, ts in self.http_peers.get(room_id, {}).items()
            if now - ts <= 25
        }
        return len(ws_peers | http_peers)

    async def broadcast_ephemeral(self, room_id: str, message: dict, sender_client_id: str):
        """Forward ephemeral media relay frames directly over live WebSockets without storing in HTTP history."""
        if room_id not in self.rooms:
            return
        for client_id, ws in list(self.rooms[room_id].items()):
            if client_id != sender_client_id:
                try:
                    await ws.send_json(message)
                except Exception:
                    pass

    async def broadcast_to_room(self, room_id: str, message: dict, sender_client_id: str):
        """Forward signaling packet to all other peers in the room (WebSocket + HTTP buffer)."""
        envelope = self._record_message(room_id, sender_client_id, message)

        if room_id not in self.rooms:
            return

        for client_id, ws in list(self.rooms[room_id].items()):
            if client_id != sender_client_id:
                try:
                    await ws.send_json(envelope)
                except Exception as e:
                    logger.warning(f"Failed to forward message to peer '{client_id}': {e}")

    def get_messages_for_peer(self, room_id: str, client_id: str, after_seq: int = 0) -> List[dict]:
        msgs = self.room_messages.get(room_id, [])
        return [
            m for m in msgs
            if m.get("seq", 0) > after_seq and m.get("sender_id") != client_id and m.get("client_id") != client_id
        ]

    # --- Waiting Lobby Helpers ---

    def request_join(self, room_id: str, user_id: str, full_name: str, email: Optional[str] = None, role: str = "candidate") -> str:
        if room_id in self.admitted_users and user_id in self.admitted_users[room_id]:
            return "admitted"
        if room_id in self.declined_users:
            self.declined_users[room_id].discard(user_id)
        if room_id not in self.pending_requests:
            self.pending_requests[room_id] = {}
        self.pending_requests[room_id][user_id] = {
            "user_id": user_id,
            "full_name": full_name,
            "email": email,
            "role": role,
            "requested_at": time.time(),
        }
        return "pending"

    def decide_join(self, room_id: str, target_user_id: str, decision: str) -> str:
        if room_id in self.pending_requests:
            self.pending_requests[room_id].pop(target_user_id, None)
        if decision == "admitted":
            if room_id not in self.admitted_users:
                self.admitted_users[room_id] = set()
            self.admitted_users[room_id].add(target_user_id)
            if room_id in self.declined_users:
                self.declined_users[room_id].discard(target_user_id)
            return "admitted"
        else:
            if room_id not in self.declined_users:
                self.declined_users[room_id] = set()
            self.declined_users[room_id].add(target_user_id)
            if room_id in self.admitted_users:
                self.admitted_users[room_id].discard(target_user_id)
            return "declined"

    def leave_lobby(self, room_id: str, user_id: str):
        if room_id in self.pending_requests:
            self.pending_requests[room_id].pop(user_id, None)
        if room_id in self.admitted_users:
            self.admitted_users[room_id].discard(user_id)
        if room_id in self.declined_users:
            self.declined_users[room_id].discard(user_id)

    def get_lobby_state(self, room_id: str, user_id: Optional[str] = None) -> dict:
        pending = list(self.pending_requests.get(room_id, {}).values())
        user_status = "idle"
        if user_id:
            if user_id in self.admitted_users.get(room_id, set()):
                user_status = "admitted"
            elif user_id in self.declined_users.get(room_id, set()):
                user_status = "declined"
            elif user_id in self.pending_requests.get(room_id, {}):
                user_status = "pending"
        return {
            "room_id": room_id,
            "pending_requests": pending,
            "user_status": user_status,
        }


signaling_manager = SignalingManager()


@router.get("/ws/rooms/{room_id}/status")
def get_room_signaling_status(room_id: str):
    """Check WebRTC room signaling occupancy."""
    peers = signaling_manager.get_peer_count(room_id)
    return {
        "room_id": room_id,
        "active_peers": peers,
        "status": "ready" if peers > 0 else "waiting",
    }


@router.get("/ws/rooms/{room_id}/lobby")
def get_room_lobby_status(room_id: str, user_id: Optional[str] = Query(None)):
    """Retrieve pending candidate join requests and admission status for a room."""
    return signaling_manager.get_lobby_state(room_id, user_id=user_id)


@router.post("/ws/rooms/{room_id}/lobby/request")
async def request_room_entry(room_id: str, req: LobbyJoinRequest):
    """Candidate asks the interviewer to join the interview room."""
    result_status = signaling_manager.request_join(
        room_id=room_id,
        user_id=req.user_id,
        full_name=req.full_name,
        email=req.email,
        role=req.role,
    )
    await signaling_manager.broadcast_to_room(
        room_id,
        {
            "type": "room-event",
            "payload": {
                "eventName": "lobby-updated",
                "data": signaling_manager.get_lobby_state(room_id),
            },
        },
        sender_client_id=f"lobby_{req.user_id}",
    )
    return {
        "room_id": room_id,
        "status": result_status,
        "user_id": req.user_id,
    }


@router.post("/ws/rooms/{room_id}/lobby/decision")
async def decide_room_entry(room_id: str, req: LobbyDecisionRequest):
    """Interviewer admits or declines a candidate waiting in the room lobby."""
    decision = "admitted" if req.decision == "admitted" else "declined"
    signaling_manager.decide_join(room_id, req.target_user_id, decision)
    await signaling_manager.broadcast_to_room(
        room_id,
        {
            "type": "room-event",
            "payload": {
                "eventName": "lobby-decision",
                "data": {
                    "target_user_id": req.target_user_id,
                    "decision": decision,
                    "decided_by": req.decided_by,
                },
            },
        },
        sender_client_id=f"lobby_decision_{req.decided_by or 'interviewer'}",
    )
    return signaling_manager.get_lobby_state(room_id, user_id=req.target_user_id)


@router.post("/ws/rooms/{room_id}/lobby/leave")
async def leave_room_lobby(room_id: str, req: LobbyLeaveRequest):
    """Reset candidate lobby admission when exiting the room."""
    signaling_manager.leave_lobby(room_id, req.user_id)
    await signaling_manager.broadcast_to_room(
        room_id,
        {
            "type": "room-event",
            "payload": {
                "eventName": "lobby-updated",
                "data": signaling_manager.get_lobby_state(room_id),
            },
        },
        sender_client_id=f"lobby_leave_{req.user_id}",
    )
    return {"status": "left", "user_id": req.user_id}


@router.post("/ws/signal/{room_id}/send")
async def http_send_signaling_message(room_id: str, msg: HttpSignalMessage):
    """HTTP fallback endpoint to send WebRTC signaling packets when WebSocket is unavailable."""
    signaling_manager.touch_http_peer(room_id, msg.client_id)
    payload = msg.model_dump(exclude_none=True)
    await signaling_manager.broadcast_to_room(
        room_id,
        payload,
        sender_client_id=msg.client_id,
    )
    return {"status": "sent", "seq": signaling_manager.room_seq.get(room_id, 0)}


@router.get("/ws/signal/{room_id}/poll")
def http_poll_signaling_messages(
    room_id: str,
    client_id: str = Query(...),
    after_seq: int = Query(0),
):
    """HTTP fallback endpoint to receive WebRTC signaling packets."""
    other_peers = signaling_manager.touch_http_peer(room_id, client_id)
    messages = signaling_manager.get_messages_for_peer(room_id, client_id, after_seq)
    latest_seq = signaling_manager.room_seq.get(room_id, after_seq)
    return {
        "room_id": room_id,
        "latest_seq": latest_seq,
        "other_peers": other_peers,
        "messages": messages,
    }


@router.websocket("/ws/signal/{room_id}")
async def websocket_signaling_endpoint(
    websocket: WebSocket,
    room_id: str,
    client_id: str = Query(None),
):
    """
    FR-06 / Phase 6: Real-time WebRTC Signaling Channel.
    Exchanges SDP Offer/Answer, ICE candidates, and live room updates between peers.
    """
    cid = client_id or f"peer-{id(websocket)}"
    await signaling_manager.connect(room_id, cid, websocket)

    # Notify new peer of successful connection
    existing_peers = [p for p in signaling_manager.rooms[room_id].keys() if p != cid]
    await websocket.send_json({
        "type": "joined",
        "room_id": room_id,
        "client_id": cid,
        "existing_peers": existing_peers,
        "peer_count": signaling_manager.get_peer_count(room_id),
        "latest_seq": signaling_manager.room_seq.get(room_id, 0),
    })

    # Notify other peers in the room that a new peer arrived
    await signaling_manager.broadcast_to_room(
        room_id,
        {"type": "peer-joined", "client_id": cid, "senderId": cid, "peer_count": signaling_manager.get_peer_count(room_id)},
        sender_client_id=cid,
    )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "ping":
                await websocket.send_json({"type": "pong", "ts": time.time()})
                continue

            payload = {
                **data,
                "sender_id": cid,
                "senderId": cid,
                "room_id": room_id,
            }

            if msg_type == "video-frame":
                await signaling_manager.broadcast_ephemeral(
                    room_id,
                    payload,
                    sender_client_id=cid,
                )
                continue

            # Forward signaling payload (offer, answer, ice-candidate, media-state, ready, room-sync)
            await signaling_manager.broadcast_to_room(
                room_id,
                payload,
                sender_client_id=cid,
            )

    except WebSocketDisconnect:
        signaling_manager.disconnect(room_id, cid)
        await signaling_manager.broadcast_to_room(
            room_id,
            {"type": "peer-left", "client_id": cid, "senderId": cid, "peer_count": signaling_manager.get_peer_count(room_id)},
            sender_client_id=cid,
        )
    except Exception as e:
        logger.error(f"Signaling error in room '{room_id}' for client '{cid}': {e}")
        signaling_manager.disconnect(room_id, cid)
        await signaling_manager.broadcast_to_room(
            room_id,
            {"type": "peer-left", "client_id": cid, "senderId": cid, "peer_count": signaling_manager.get_peer_count(room_id)},
            sender_client_id=cid,
        )

