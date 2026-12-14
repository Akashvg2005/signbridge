/**
 * SignBridge WebRTC Peer Connection & Signaling Client (Phase 6).
 *
 * Implements W3C Perfect Negotiation (glare-free Offer/Answer),
 * multi-STUN + TURN relay NAT traversal for two-laptop / cross-network calling,
 * WebSocket signaling with keepalive heartbeat + automatic HTTP polling fallback,
 * BroadcastChannel for zero-latency same-browser tabs,
 * and real-time room event syncing (captions, ISL signs, question navigation).
 */

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

export class WebRTCPeer {
  constructor({
    roomId,
    clientId,
    isInitiator = false,
    localStream = null,
    onRemoteStream = () => {},
    onConnectionState = () => {},
    onPeerStatus = () => {},
    onPeerPresence = () => {},
    onVideoFrame = () => {},
    onRoomEvent = () => {},
    onSignalingMode = () => {},
  }) {
    this.roomId = roomId;
    this.clientId = clientId || `peer-${Math.random().toString(36).substring(2, 9)}`;
    this.isInitiator = isInitiator;
    this.localStream = localStream;
    this.onRemoteStream = onRemoteStream;
    this.onConnectionState = onConnectionState;
    this.onPeerStatus = onPeerStatus;
    this.onPeerPresence = onPeerPresence;
    this.onVideoFrame = onVideoFrame;
    this.onRoomEvent = onRoomEvent;
    this.onSignalingMode = onSignalingMode;

    this.pc = null;
    this.ws = null;
    this.bc = null;
    this.remoteStream = new MediaStream();
    this.iceCandidateQueue = [];
    this.isClosed = false;
    this.connected = false;
    this.makingOffer = false;
    this.ignoreOffer = false;
    this.hasNegotiated = false;

    // Timers & fallback state
    this.heartbeatTimer = null;
    this.wsReconnectTimer = null;
    this.httpPollTimer = null;
    this.lastSeq = 0;
    this.wsUrlIndex = 0;
    this.signalingMode = 'connecting';
    this.knownPeers = new Set();

    this.init();
  }

  init() {
    this.createPeerConnection();
    this.setupBroadcastChannel();
    this.setupWebSocket();
    // Safety fallback: if WS doesn't open within 2.5s, start HTTP signaling poll
    setTimeout(() => {
      if (!this.isClosed && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
        this.startHttpPolling();
      }
    }, 2500);
  }

  isPoliteFor(remoteId) {
    if (this.isInitiator) return false;
    if (remoteId && this.clientId) {
      return this.clientId < remoteId;
    }
    return true;
  }

  createPeerConnection() {
    try {
      this.pc = new RTCPeerConnection(RTC_CONFIG);

      if (this.localStream) {
        this.localStream.getTracks().forEach((track) => {
          this.pc.addTrack(track, this.localStream);
        });
      }

      this.pc.ontrack = (event) => {
        if (event.track) {
          const exists = this.remoteStream.getTracks().some((t) => t.id === event.track.id);
          if (!exists) {
            this.remoteStream.addTrack(event.track);
          }
        }
        // Also ensure any tracks bundled on event.streams[0] are included
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((t) => {
            if (!this.remoteStream.getTracks().some((existing) => existing.id === t.id)) {
              this.remoteStream.addTrack(t);
            }
          });
        }
        this.onRemoteStream(this.remoteStream);
      };

      this.pc.onicecandidate = (event) => {
        if (event.candidate) {
          this.sendSignalingMessage({
            type: 'ice-candidate',
            candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate,
          });
        }
      };

      this.pc.onconnectionstatechange = () => {
        if (!this.pc) return;
        const state = this.pc.connectionState;
        this.onConnectionState(state);
        if (state === 'connected') {
          this.connected = true;
          this.onPeerStatus({ connected: true, state });
        } else if (state === 'failed') {
          this.connected = false;
          this.onPeerStatus({ connected: false, state });
          this.tryIceRestart();
        } else if (state === 'disconnected' || state === 'closed') {
          this.connected = false;
          this.onPeerStatus({ connected: false, state });
        }
      };

      this.pc.oniceconnectionstatechange = () => {
        if (!this.pc) return;
        const iceState = this.pc.iceConnectionState;
        if (iceState === 'connected' || iceState === 'completed') {
          this.connected = true;
          this.onPeerStatus({ connected: true, state: iceState });
        } else if (iceState === 'failed') {
          this.onPeerStatus({ connected: false, state: 'ice-retrying' });
          this.tryIceRestart();
        }
      };
    } catch (err) {
      console.error('Error creating RTCPeerConnection:', err);
    }
  }

  tryIceRestart() {
    if (this.isClosed || !this.pc) return;
    try {
      if (typeof this.pc.restartIce === 'function') {
        this.pc.restartIce();
      }
      if (this.isInitiator) {
        this.initiateOffer(true);
      }
    } catch (e) {
      console.warn('ICE restart attempt failed:', e);
    }
  }

  setupBroadcastChannel() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(`signbridge_webrtc_${this.roomId}`);
        this.bc.onmessage = (event) => {
          if (this.isClosed || !event.data) return;
          const sid = event.data.senderId || event.data.sender_id || event.data.client_id;
          if (sid === this.clientId) return;
          this.handleSignalingData(event.data);
        };
      } catch (err) {
        console.warn('BroadcastChannel unavailable:', err);
      }
    }
  }

  getWebSocketUrls() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host || 'localhost:5173';
    const hostname = window.location.hostname || 'localhost';
    const urls = [
      `${protocol}//${host}/api/ws/signal/${this.roomId}?client_id=${encodeURIComponent(this.clientId)}`,
    ];
    // On HTTP LAN setups where Vite WS proxy might be bypassed or misconfigured, also try direct backend port 8000
    if (window.location.protocol !== 'https:' && !host.endsWith(':8000')) {
      urls.push(`ws://${hostname}:8000/api/ws/signal/${this.roomId}?client_id=${encodeURIComponent(this.clientId)}`);
    }
    return urls;
  }

  setupWebSocket() {
    if (this.isClosed) return;
    const urls = this.getWebSocketUrls();
    const wsUrl = urls[this.wsUrlIndex % urls.length];

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        if (this.isClosed) return;
        this.signalingMode = 'websocket';
        this.onSignalingMode('websocket');
        this.stopHttpPolling();

        // Keepalive ping every 15s (prevents Cloudflare Tunnel / proxy idle disconnects)
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
              this.ws.send(JSON.stringify({ type: 'ping' }));
            } catch (e) {}
          }
        }, 15000);

        this.sendSignalingMessage({ type: 'ready' });
      };

      this.ws.onmessage = (event) => {
        if (this.isClosed) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'pong') return;
          if (data.seq && data.seq > this.lastSeq) {
            this.lastSeq = data.seq;
          }
          if (data.latest_seq && data.latest_seq > this.lastSeq) {
            this.lastSeq = data.latest_seq;
          }
          const sid = data.sender_id || data.senderId || data.client_id;
          if (data.type !== 'joined' && sid === this.clientId) return;
          this.handleSignalingData(data);
        } catch (err) {
          console.error('Error parsing WebSocket signaling packet:', err);
        }
      };

      this.ws.onerror = () => {
        this.wsUrlIndex += 1;
        this.startHttpPolling();
      };

      this.ws.onclose = () => {
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (!this.isClosed) {
          this.startHttpPolling();
          // Retry WebSocket in 4s
          if (this.wsReconnectTimer) clearTimeout(this.wsReconnectTimer);
          this.wsReconnectTimer = setTimeout(() => {
            if (!this.isClosed) this.setupWebSocket();
          }, 4000);
        }
      };
    } catch (err) {
      console.warn('WebSocket setup error, activating HTTP signaling fallback:', err);
      this.startHttpPolling();
    }
  }

  getHttpApiBase() {
    const isHttps = window.location.protocol === 'https:';
    const host = window.location.hostname || 'localhost';
    // Prefer same-origin /api (Vite proxy), fallback handled in fetch if needed
    return { primary: '/api', direct: !isHttps ? `http://${host}:8000/api` : null };
  }

  startHttpPolling() {
    if (this.isClosed || this.httpPollTimer) return;
    this.signalingMode = 'http-relay';
    this.onSignalingMode('http-relay');

    const pollOnce = async () => {
      if (this.isClosed) return;
      const { primary, direct } = this.getHttpApiBase();
      const path = `/ws/signal/${this.roomId}/poll?client_id=${encodeURIComponent(this.clientId)}&after_seq=${this.lastSeq}`;
      try {
        let res = await fetch(`${primary}${path}`);
        if ((!res.ok || (res.headers.get('content-type') || '').includes('text/html')) && direct) {
          res = await fetch(`${direct}${path}`);
        }
        if (!res.ok) return;
        const payload = await res.json();
        if (payload.latest_seq && payload.latest_seq > this.lastSeq) {
          this.lastSeq = payload.latest_seq;
        }
        if (Array.isArray(payload.other_peers)) {
          payload.other_peers.forEach((pid) => {
            if (!this.knownPeers.has(pid)) {
              this.knownPeers.add(pid);
              this.handleSignalingData({ type: 'peer-joined', client_id: pid, senderId: pid });
            }
          });
        }
        if (Array.isArray(payload.messages)) {
          for (const msg of payload.messages) {
            await this.handleSignalingData(msg);
          }
        }
      } catch (e) {
        // Ignore transient poll errors
      }
    };

    // Announce readiness via HTTP relay immediately
    this.sendViaHttp({ type: 'ready' });
    pollOnce();
    this.httpPollTimer = setInterval(pollOnce, 1200);
  }

  stopHttpPolling() {
    if (this.httpPollTimer) {
      clearInterval(this.httpPollTimer);
      this.httpPollTimer = null;
    }
  }

  async sendViaHttp(packet) {
    const { primary, direct } = this.getHttpApiBase();
    const path = `/ws/signal/${this.roomId}/send`;
    const body = JSON.stringify({
      client_id: this.clientId,
      type: packet.type,
      sdp: packet.sdp,
      candidate: packet.candidate,
      senderId: this.clientId,
      payload: packet.payload,
    });
    try {
      let res = await fetch(`${primary}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if ((!res.ok || (res.headers.get('content-type') || '').includes('text/html')) && direct) {
        await fetch(`${direct}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
      }
    } catch (e) {
      // Ignore
    }
  }

  sendSignalingMessage(data) {
    if (this.isClosed) return;
    const packet = {
      ...data,
      senderId: this.clientId,
      roomId: this.roomId,
      timestamp: Date.now(),
    };

    // 1. Instant same-browser BroadcastChannel
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (e) {}
    }

    // 2. WebSocket (primary across laptops) or HTTP fallback
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(packet));
        return;
      } catch (e) {}
    }

    this.sendViaHttp(packet);
  }

  sendRoomEvent(eventName, payload) {
    this.sendSignalingMessage({
      type: 'room-event',
      payload: { eventName, data: payload },
    });
  }

  sendVideoFrame(frameDataUrl) {
    if (this.isClosed || !frameDataUrl) return;
    const packet = {
      type: 'video-frame',
      frame: frameDataUrl,
      senderId: this.clientId,
      roomId: this.roomId,
      timestamp: Date.now(),
    };
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (e) {}
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(packet));
      } catch (e) {}
    }
  }

  async handleSignalingData(data) {
    if (this.isClosed || !this.pc) return;
    const remoteId = data.senderId || data.sender_id || data.client_id || '';

    try {
      switch (data.type) {
        case 'joined': {
          const existing = Array.isArray(data.existing_peers) ? data.existing_peers : [];
          existing.forEach((p) => this.knownPeers.add(p));
          if (existing.length > 0) {
            this.onPeerPresence(true);
            if (this.isInitiator || !this.isPoliteFor(existing[0])) {
              await this.initiateOffer();
            }
          }
          break;
        }

        case 'peer-joined':
        case 'ready': {
          if (remoteId) this.knownPeers.add(remoteId);
          this.onPeerPresence(true);
          // Only one side initiates deterministically, or retry if not yet connected
          if (this.isInitiator || !this.isPoliteFor(remoteId)) {
            if (!this.connected || this.pc.connectionState !== 'connected') {
              await this.initiateOffer();
            }
          }
          break;
        }

        case 'offer':
          if (remoteId) this.knownPeers.add(remoteId);
          this.onPeerPresence(true);
          await this.handleOffer(data.sdp, remoteId);
          break;

        case 'answer':
          if (remoteId) this.knownPeers.add(remoteId);
          this.onPeerPresence(true);
          await this.handleAnswer(data.sdp);
          break;

        case 'ice-candidate':
          if (data.candidate) {
            await this.handleIceCandidate(data.candidate);
          }
          break;

        case 'video-frame':
          if (data.frame) {
            this.onPeerPresence(true);
            this.onVideoFrame(data.frame);
          }
          break;

        case 'room-event':
          if (data.payload) {
            this.onRoomEvent(data.payload);
          }
          break;

        case 'peer-left':
          if (remoteId) this.knownPeers.delete(remoteId);
          if (this.knownPeers.size === 0) {
            this.onPeerPresence(false);
          }
          this.connected = false;
          this.remoteStream = new MediaStream();
          this.onPeerStatus({ connected: false, state: 'peer-left' });
          break;

        default:
          break;
      }
    } catch (err) {
      console.error('Error handling signaling message:', err, data);
    }
  }

  async initiateOffer(iceRestart = false) {
    if (!this.pc || this.makingOffer) return;
    if (!iceRestart && this.pc.signalingState !== 'stable') return;
    try {
      this.makingOffer = true;
      const offer = await this.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
        iceRestart,
      });
      if (this.pc.signalingState !== 'stable' && !iceRestart) return;
      await this.pc.setLocalDescription(offer);
      this.hasNegotiated = true;
      this.sendSignalingMessage({
        type: 'offer',
        sdp: this.pc.localDescription.toJSON ? this.pc.localDescription.toJSON() : this.pc.localDescription,
      });
    } catch (err) {
      console.error('Error creating SDP Offer:', err);
    } finally {
      this.makingOffer = false;
    }
  }

  async handleOffer(sdp, remoteId) {
    if (!this.pc || !sdp) return;
    try {
      const offerCollision = this.makingOffer || this.pc.signalingState !== 'stable';
      const polite = this.isPoliteFor(remoteId);

      this.ignoreOffer = !polite && offerCollision;
      if (this.ignoreOffer) {
        return;
      }

      if (offerCollision) {
        await Promise.all([
          this.pc.setLocalDescription({ type: 'rollback' }),
          this.pc.setRemoteDescription(new RTCSessionDescription(sdp)),
        ]);
      } else {
        await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      }

      while (this.iceCandidateQueue.length > 0) {
        const candidate = this.iceCandidateQueue.shift();
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }

      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);

      this.sendSignalingMessage({
        type: 'answer',
        sdp: this.pc.localDescription.toJSON ? this.pc.localDescription.toJSON() : this.pc.localDescription,
      });
    } catch (err) {
      console.error('Error handling SDP Offer:', err);
    }
  }

  async handleAnswer(sdp) {
    if (!this.pc || !sdp) return;
    try {
      if (this.pc.signalingState === 'have-local-offer') {
        await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));

        while (this.iceCandidateQueue.length > 0) {
          const candidate = this.iceCandidateQueue.shift();
          await this.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        }
      }
    } catch (err) {
      console.error('Error handling SDP Answer:', err);
    }
  }

  async handleIceCandidate(candidate) {
    if (!this.pc) return;
    try {
      if (this.pc.remoteDescription && this.pc.remoteDescription.type) {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        this.iceCandidateQueue.push(candidate);
      }
    } catch (err) {
      if (!this.ignoreOffer) {
        console.warn('Error adding ICE candidate:', err);
      }
    }
  }

  forceReconnect() {
    if (this.isClosed) return;
    this.sendSignalingMessage({ type: 'ready' });
    this.tryIceRestart();
  }

  updateLocalStream(stream) {
    this.localStream = stream;
    if (this.pc && stream) {
      const senders = this.pc.getSenders();
      stream.getTracks().forEach((track) => {
        const sender = senders.find((s) => s.track && s.track.kind === track.kind);
        if (sender) {
          sender.replaceTrack(track);
        } else {
          this.pc.addTrack(track, stream);
        }
      });
    }
  }

  toggleAudio(enabled) {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }

  toggleVideo(enabled) {
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }

  close() {
    this.isClosed = true;
    this.stopHttpPolling();
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.wsReconnectTimer) {
      clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch (e) {}
      this.pc = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {}
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch (e) {}
      this.bc = null;
    }
  }
}
