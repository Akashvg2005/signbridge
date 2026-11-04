import logging
from typing import Dict, Set
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

logger = logging.getLogger("signbridge.signaling")

router = APIRouter(tags=["WebRTC Signaling"])


class SignalingManager:
    """
    Manages WebRTC signaling sessions per meeting room.
    Facilitates SDP Offer/Answer exchanges and ICE candidate forwarding between peers.
    """

    def __init__(self):
        # room_id -> {client_id: WebSocket}
        self.rooms: Dict[str, Dict[str, WebSocket]] = {}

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

    def get_peer_count(self, room_id: str) -> int:
        return len(self.rooms.get(room_id, {}))

    async def broadcast_to_room(self, room_id: str, message: dict, sender_client_id: str):
        """Forward signaling packet to all other peers in the room."""
        if room_id not in self.rooms:
            return

        for client_id, ws in list(self.rooms[room_id].items()):
            if client_id != sender_client_id:
                try:
                    await ws.send_json(message)
                except Exception as e:
                    logger.warning(f"Failed to forward message to peer '{client_id}': {e}")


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


@router.websocket("/ws/signal/{room_id}")
async def websocket_signaling_endpoint(
    websocket: WebSocket,
    room_id: str,
    client_id: str = Query(None),
):
    """
    FR-06 / Phase 6: Real-time WebRTC Signaling Channel.
    Exchanges SDP Offer/Answer and ICE candidates between candidate and interviewer browser tabs.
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
        "peer_count": len(signaling_manager.rooms[room_id]),
    })

    # Notify other peers in the room that a new peer arrived
    await signaling_manager.broadcast_to_room(
        room_id,
        {"type": "peer-joined", "client_id": cid, "peer_count": len(signaling_manager.rooms[room_id])},
        sender_client_id=cid,
    )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            # Forward signaling payload (offer, answer, ice-candidate, media-state, ready)
            payload = {
                **data,
                "sender_id": cid,
                "room_id": room_id,
            }
            await signaling_manager.broadcast_to_room(
                room_id,
                payload,
                sender_client_id=cid,
            )

    except WebSocketDisconnect:
        signaling_manager.disconnect(room_id, cid)
        await signaling_manager.broadcast_to_room(
            room_id,
            {"type": "peer-left", "client_id": cid, "peer_count": signaling_manager.get_peer_count(room_id)},
            sender_client_id=cid,
        )
    except Exception as e:
        logger.error(f"Signaling error in room '{room_id}' for client '{cid}': {e}")
        signaling_manager.disconnect(room_id, cid)
        await signaling_manager.broadcast_to_room(
            room_id,
            {"type": "peer-left", "client_id": cid, "peer_count": signaling_manager.get_peer_count(room_id)},
            sender_client_id=cid,
        )

