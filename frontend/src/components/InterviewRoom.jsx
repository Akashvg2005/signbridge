import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../motion/tokens';
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  ChevronLeft,
  ChevronRight,
  Activity,
  Sparkles,
  MessageSquare,
  Send,
  Volume2,
  VolumeX,
  Volume1,
  User,
  Briefcase,
  HelpCircle,
  Radio,
  Clock,
  Key,
  Copy,
  Check,
  ExternalLink,
  Wifi,
  Subtitles,
  Hand,
  Info,
  Users,
  X,
  Maximize2,
  RotateCw,
} from 'lucide-react';
import { transcriptsApi, interviewsApi, systemApi, lobbyApi, aiApi } from '../api';
import { WebRTCPeer } from '../utils/webrtc';
import { acquireMediaStream } from '../utils/mediaStream';
import {
  ensureMediaPipeLandmarkers,
  buildLandmarkVector154,
  drawHandSkeletonOverlay,
  computeHandMotionEnergy,
} from '../utils/islTracker';
import {
  playSpeakerTestChime,
  createAudioLevelMeter,
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
  createContinuousSpeechRecognizer,
  isSpeechSynthesisSupported,
  speakText,
  stopSpeechSynthesis,
} from '../utils/audioUtils';
import {
  getSyncedNowMs,
  formatClockTime,
  formatCountdown,
  formatTimeRange,
  getInterviewWindowStatus,
} from '../utils/timeUtils';

export default function InterviewRoom({ interview, currentUser, onEndInterview, onBackToDashboard }) {
  const isCandidate = currentUser.role === 'candidate';
  const isInterviewer = currentUser.role === 'interviewer' || currentUser.role === 'admin';
  const roomId = interview.meeting_room_id || interview.id;
  const shouldReduceMotion = useReducedMotion();

  const cardRevealTransition = shouldReduceMotion
    ? { duration: MOTION_DURATIONS.reduced, ease: MOTION_EASINGS.standard }
    : { duration: MOTION_DURATIONS.base, ease: MOTION_EASINGS.standard };

  // Waiting Lobby Admission Control ("Ask to Join" -> Interviewer Admit)
  const [lobbyStatus, setLobbyStatus] = useState(isCandidate ? 'checking' : 'admitted'); // 'checking' | 'idle' | 'pending' | 'admitted' | 'declined'
  const [pendingRequests, setPendingRequests] = useState([]);
  const [lobbyActionLoading, setLobbyActionLoading] = useState(false);

  // Media Controls
  const [micActive, setMicActive] = useState(true);
  const [cameraActive, setCameraActive] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);

  // Real-Time Synchronized Clock & Remaining Time
  const [nowMs, setNowMs] = useState(getSyncedNowMs());
  const [signalingMode, setSignalingMode] = useState('connecting');
  const [timeExpiredTriggered, setTimeExpiredTriggered] = useState(false);

  // Right-side Drawer / Panels (Google Meet & MS Teams Style)
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTab, setActiveTab] = useState(isCandidate ? 'isl_tools' : 'questions'); // 'transcript' | 'questions' | 'isl_tools' | 'interviewer_speech'
  const [showInfoModal, setShowInfoModal] = useState(false);

  // Questions State
  const [questions, setQuestions] = useState([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  // Real-Time Transcripts & Vocabulary
  const [transcripts, setTranscripts] = useState([]);
  const [signClasses, setSignClasses] = useState([]);

  // WebRTC P2P Connection States
  const [peerConnected, setPeerConnected] = useState(false);
  const [peerPresent, setPeerPresent] = useState(false);
  const [peerState, setPeerState] = useState('waiting');
  const [isVirtual, setIsVirtual] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [localStreamVersion, setLocalStreamVersion] = useState(0);
  const [remoteStreamVersion, setRemoteStreamVersion] = useState(0);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [remoteRelayFrame, setRemoteRelayFrame] = useState(null);

  // Latest Live Streams (for Meet-style floating CC bubble)
  const [latestCandidateTranslation, setLatestCandidateTranslation] = useState(null);
  const [latestInterviewerCaption, setLatestInterviewerCaption] = useState(null);

  // Interviewer Speech Input Composer
  const [speechInput, setSpeechInput] = useState('');
  const [sending, setSending] = useState(false);

  // Video & Audio Element Refs
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const streamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const peerRef = useRef(null);
  const transcriptsEndRef = useRef(null);
  const speechRecognizerRef = useRef(null);

  // Audio Pipeline & Hardware Verification States
  const [localVolume, setLocalVolume] = useState(0); // 0 - 100
  const [remoteVolume, setRemoteVolume] = useState(0); // 0 - 100
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false);
  const [speakerTesting, setSpeakerTesting] = useState(false);

  // Phase 7 Live MediaPipe + Pretrained ISL AI States
  const [islAiEnabled, setIslAiEnabled] = useState(true);
  const [islAiMode, setIslAiMode] = useState('hybrid'); // 'hybrid' | 'custom' | 'pretrained'
  const islAiModeRef = useRef('hybrid');
  const [islAiStatus, setIslAiStatus] = useState('idle'); // 'idle' | 'loading' | 'active' | 'paused' | 'error'
  const [islLivePrediction, setIslLivePrediction] = useState(null);
  const islCanvasRef = useRef(null);
  const islInferInFlightRef = useRef(false);
  const islLastEmitMsRef = useRef(0);

  useEffect(() => {
    islAiModeRef.current = islAiMode;
  }, [islAiMode]);
  const [speakerTestResult, setSpeakerTestResult] = useState(null); // 'playing' | 'success' | 'error'
  const [isListeningSpeech, setIsListeningSpeech] = useState(false);

  // Phase 8 Bidirectional Live STT & Optional TTS States
  const speechRecSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();
  const [autoCaptionsEnabled, setAutoCaptionsEnabled] = useState(() => isSpeechRecognitionSupported());
  const [liveInterimCaption, setLiveInterimCaption] = useState('');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  const ttsEnabledRef = useRef(true);
  const spokenTranscriptIdsRef = useRef(new Set());

  const autoEndingRef = useRef(false);
  const lastTranscriptCountRef = useRef(0);

  useEffect(() => {
    ttsEnabledRef.current = ttsEnabled;
    if (!ttsEnabled) {
      stopSpeechSynthesis();
      setTtsSpeaking(false);
    }
  }, [ttsEnabled]);

  const windowStatus = getInterviewWindowStatus(interview, nowMs);
  const isInsecureLan = typeof window !== 'undefined' && !window.isSecureContext;

  // Helper to merge transcript lists cleanly without duplicates (+ optional TTS for Interviewer)
  const appendTranscriptIfNew = (entry) => {
    if (!entry || !entry.id) return;
    setTranscripts((prev) => {
      if (prev.some((t) => t.id === entry.id)) return prev;
      return [...prev, entry];
    });
    if (entry.speaker_role === 'interviewer') {
      setLiveInterimCaption('');
      setLatestInterviewerCaption({
        text: entry.content,
        timestamp: new Date(entry.timestamp || Date.now()).toLocaleTimeString(),
      });
    } else if (entry.speaker_role === 'candidate') {
      const score = entry.confidence_score ?? 0.95;
      const confPct = (score * 100).toFixed(1);
      setLatestCandidateTranslation({
        sign: entry.content,
        text: entry.content,
        confidence: confPct,
        isLowConf: score < 0.85,
        timestamp: new Date(entry.timestamp || Date.now()).toLocaleTimeString(),
      });

      if (isInterviewer && !spokenTranscriptIdsRef.current.has(entry.id)) {
        spokenTranscriptIdsRef.current.add(entry.id);
        if (ttsEnabledRef.current && entry.content) {
          speakText(entry.content, {
            onStart: () => setTtsSpeaking(true),
            onEnd: () => setTtsSpeaking(false),
          });
        }
      }
    }
  };

  // Real-Time 1-Second Clock & Scheduled Window Auto-Conclude
  useEffect(() => {
    const timer = setInterval(() => {
      const current = getSyncedNowMs();
      setNowMs(current);

      const status = getInterviewWindowStatus(interview, current);
      if (status.phase === 'expired' && !autoEndingRef.current) {
        autoEndingRef.current = true;
        setTimeExpiredTriggered(true);
        interviewsApi.update(interview.id, { status: 'completed' }).catch(() => null);
        peerRef.current?.sendRoomEvent('interview-ended', { reason: 'time_expired' });
        setTimeout(() => {
          onEndInterview({ ...interview, status: 'completed' });
        }, 2500);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [interview.id]);

  // 1. Acquire local camera/mic + load metadata & initial lobby status
  useEffect(() => {
    let mounted = true;

    async function setupLocalStage() {
      try {
        const [transcriptsRes, signsRes, lobbyRes] = await Promise.all([
          transcriptsApi.listForInterview(interview.id).catch(() => []),
          systemApi.signClasses().catch(() => []),
          lobbyApi.getState(roomId, currentUser.id).catch(() => null),
        ]);

        if (!mounted) return;
        transcriptsRes.forEach((t) => {
          if (t?.id) spokenTranscriptIdsRef.current.add(t.id);
        });
        setTranscripts(transcriptsRes);
        lastTranscriptCountRef.current = transcriptsRes.length;
        setSignClasses(signsRes);

        if (isCandidate) {
          const initialStatus = lobbyRes?.user_status || 'idle';
          setLobbyStatus(initialStatus === 'admitted' ? 'admitted' : initialStatus);
        } else {
          setLobbyStatus('admitted');
          if (Array.isArray(lobbyRes?.pending_requests)) {
            setPendingRequests(lobbyRes.pending_requests);
          }
        }

        if (interview.interview_questions && interview.interview_questions.length > 0) {
          setQuestions(interview.interview_questions);
        } else {
          setQuestions([
            { custom_prompt: 'Please introduce yourself and your background in software engineering.' },
            { custom_prompt: 'Can you describe your experience with machine learning and real-time models?' },
            { custom_prompt: 'What was the most challenging technical bug you resolved?' },
          ]);
        }

        // Acquire media stream once for both lobby preview & active WebRTC call
        const { stream: mediaStream, isVirtual: virtualActive } = await acquireMediaStream({
          userName: currentUser.full_name,
          role: currentUser.role,
        });

        if (!mounted) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = mediaStream;
        setIsVirtual(virtualActive);
        setLocalStreamVersion((v) => v + 1);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = mediaStream;
          localVideoRef.current.play().catch(() => {});
        }
      } catch (err) {
        console.error('Error preparing room stage:', err);
      }
    }

    setupLocalStage();

    return () => {
      mounted = false;
      if (isCandidate) {
        lobbyApi.leave(roomId, currentUser.id).catch(() => {});
      }
      if (speechRecognizerRef.current) {
        try { speechRecognizerRef.current.stop(); } catch (e) {}
      }
      stopSpeechSynthesis();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [interview.id]);

  // Re-attach localVideoRef whenever swapping between Lobby view and Active Room view or toggling camera
  useEffect(() => {
    if (streamRef.current && localVideoRef.current && cameraActive) {
      if (localVideoRef.current.srcObject !== streamRef.current) {
        localVideoRef.current.srcObject = streamRef.current;
      }
      localVideoRef.current.play().catch(() => {});
    }
  }, [lobbyStatus, cameraActive, localStreamVersion]);

  // 2. Waiting Lobby Polling Effect
  useEffect(() => {
    let mounted = true;
    const pollLobby = async () => {
      if (!mounted) return;
      try {
        const res = await lobbyApi.getState(roomId, currentUser.id);
        if (!mounted || !res) return;
        if (isCandidate) {
          if (res.user_status === 'admitted' && lobbyStatus !== 'admitted') {
            setLobbyStatus('admitted');
          } else if (res.user_status === 'declined' && lobbyStatus !== 'declined') {
            setLobbyStatus('declined');
          }
        } else if (Array.isArray(res.pending_requests)) {
          setPendingRequests(res.pending_requests);
        }
      } catch (e) {}
    };

    // Candidate polls while pending; Interviewer polls for incoming join requests
    if ((isCandidate && lobbyStatus === 'pending') || isInterviewer) {
      pollLobby();
      const timer = setInterval(pollLobby, 1500);
      return () => {
        mounted = false;
        clearInterval(timer);
      };
    }
    return () => { mounted = false; };
  }, [roomId, currentUser.id, isCandidate, isInterviewer, lobbyStatus]);

  // 3. Connect WebRTC P2P & Live Sync ONLY after admitted into the room
  useEffect(() => {
    if (lobbyStatus !== 'admitted' || localStreamVersion === 0 || !streamRef.current) {
      return;
    }

    let mounted = true;
    let transcriptPollTimer = null;

    if (interview.status === 'scheduled') {
      interviewsApi.update(interview.id, { status: 'in_progress' }).catch(() => null);
    }

    const peer = new WebRTCPeer({
      roomId,
      clientId: `${currentUser.role}_${currentUser.id}_${Math.random().toString(36).substring(2, 6)}`,
      isInitiator: isInterviewer,
      localStream: streamRef.current,
      onRemoteStream: (rStream) => {
        if (!mounted) return;
        remoteStreamRef.current = rStream;
        setRemoteStreamVersion((v) => v + 1);
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = rStream;
          remoteVideoRef.current.play().catch(() => {});
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = rStream;
          remoteAudioRef.current.play().catch((err) => {
            if (err.name === 'NotAllowedError') setAudioAutoplayBlocked(true);
          });
        }
        setPeerConnected(true);
        setPeerPresent(true);
      },
      onConnectionState: (state) => {
        if (!mounted) return;
        setPeerState(state);
        if (state === 'connected') {
          setPeerConnected(true);
          setPeerPresent(true);
        }
        if (state === 'disconnected' || state === 'failed') {
          setPeerConnected(false);
          setHasRemoteVideo(false);
        }
      },
      onPeerStatus: ({ connected, state }) => {
        if (!mounted) return;
        setPeerConnected(connected);
        setPeerState(state);
        if (connected) setPeerPresent(true);
        if (!connected && state === 'peer-left') {
          setPeerPresent(false);
          setHasRemoteVideo(false);
          setRemoteRelayFrame(null);
        }
      },
      onPeerPresence: (present) => {
        if (!mounted) return;
        setPeerPresent(present);
        if (!present) {
          setHasRemoteVideo(false);
          setRemoteRelayFrame(null);
        }
      },
      onVideoFrame: (frameUrl) => {
        if (mounted) setRemoteRelayFrame(frameUrl);
      },
      onSignalingMode: (mode) => {
        if (mounted) setSignalingMode(mode);
      },
      onRoomEvent: ({ eventName, data }) => {
        if (!mounted) return;
        if (eventName === 'transcript-entry' && data) {
          appendTranscriptIfNew(data);
        } else if (eventName === 'interim-caption' && data) {
          setLiveInterimCaption(data.text || '');
        } else if (eventName === 'question-change' && typeof data?.index === 'number') {
          setCurrentQuestionIndex(data.index);
        } else if (eventName === 'lobby-updated' && isInterviewer && Array.isArray(data?.pending_requests)) {
          setPendingRequests(data.pending_requests);
        } else if (eventName === 'interview-ended' && !autoEndingRef.current) {
          autoEndingRef.current = true;
          onEndInterview({ ...interview, status: 'completed' });
        }
      },
    });
    peerRef.current = peer;

    // Background DB transcript sync every 2.5s
    transcriptPollTimer = setInterval(async () => {
      if (!mounted) return;
      try {
        const latest = await transcriptsApi.listForInterview(interview.id);
        if (Array.isArray(latest) && latest.length > lastTranscriptCountRef.current) {
          lastTranscriptCountRef.current = latest.length;
          latest.forEach((item) => appendTranscriptIfNew(item));
        }
      } catch (e) {}
    }, 2500);

    return () => {
      mounted = false;
      if (transcriptPollTimer) clearInterval(transcriptPollTimer);
      peer.close();
      peerRef.current = null;
    };
  }, [interview.id, roomId, lobbyStatus, localStreamVersion]);

  useEffect(() => {
    if (remoteStreamRef.current) {
      if (remoteVideoRef.current) {
        if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
          remoteVideoRef.current.srcObject = remoteStreamRef.current;
        }
        remoteVideoRef.current.play().catch(() => {});
        if (remoteVideoRef.current.videoWidth > 0) {
          setHasRemoteVideo(true);
        }
      }
      if (remoteAudioRef.current) {
        if (remoteAudioRef.current.srcObject !== remoteStreamRef.current) {
          remoteAudioRef.current.srcObject = remoteStreamRef.current;
        }
        remoteAudioRef.current.play().catch((err) => {
          if (err.name === 'NotAllowedError') setAudioAutoplayBlocked(true);
        });
      }
    }
  }, [peerConnected, remoteStreamVersion]);

  // Verify live P2P video frames & activate WebSocket Video Relay Fallback if carrier/firewall blocks UDP
  useEffect(() => {
    if (!peerPresent) return;

    let fallbackTimer = null;
    let frameInterval = null;
    const offscreen = document.createElement('canvas');
    offscreen.width = 320;
    offscreen.height = 240;
    const ctx = offscreen.getContext('2d');

    const checkVideoHealth = () => {
      const vid = remoteVideoRef.current;
      const isPlayingP2P = !!(vid && vid.videoWidth > 0 && vid.readyState >= 2);
      if (isPlayingP2P) {
        setHasRemoteVideo(true);
        setRemoteRelayFrame(null);
        if (frameInterval) {
          clearInterval(frameInterval);
          frameInterval = null;
        }
      }
    };

    const healthCheck = setInterval(checkVideoHealth, 800);

    // Wait 3.5s for native WebRTC P2P; if P2P UDP hasn't delivered video frames yet, stream compressed relay frames
    fallbackTimer = setTimeout(() => {
      const vid = remoteVideoRef.current;
      if (vid && vid.videoWidth > 0 && vid.readyState >= 2) return;

      frameInterval = setInterval(() => {
        if (!peerRef.current || !cameraActive) return;
        const rVid = remoteVideoRef.current;
        if (rVid && rVid.videoWidth > 0 && rVid.readyState >= 2) {
          setHasRemoteVideo(true);
          setRemoteRelayFrame(null);
          clearInterval(frameInterval);
          frameInterval = null;
          return;
        }
        const lVid = localVideoRef.current;
        if (lVid && lVid.readyState >= 2 && ctx) {
          try {
            ctx.drawImage(lVid, 0, 0, 320, 240);
            const dataUrl = offscreen.toDataURL('image/jpeg', 0.55);
            peerRef.current.sendVideoFrame(dataUrl);
          } catch (e) {}
        }
      }, 130);
    }, 3500);

    return () => {
      clearInterval(healthCheck);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (frameInterval) clearInterval(frameInterval);
    };
  }, [peerPresent, hasRemoteVideo, cameraActive]);

  // Live Microphone Activity (VU) Meter for Local Stream
  useEffect(() => {
    if (!streamRef.current) return;
    const cleanup = createAudioLevelMeter(streamRef.current, (volume) => {
      setLocalVolume(micActive ? volume : 0);
    });
    return cleanup;
  }, [localStreamVersion, micActive]);

  // Live Audio Activity Meter for Remote Stream
  useEffect(() => {
    if (!remoteStreamRef.current) return;
    const cleanup = createAudioLevelMeter(remoteStreamRef.current, (volume) => {
      setRemoteVolume(volume);
    });
    return cleanup;
  }, [remoteStreamVersion, peerConnected]);

  // Phase 7: Real-Time MediaPipe + Hierarchical Two-Stream ISL Recognition Loop (Candidate only)
  useEffect(() => {
    if (!isCandidate || lobbyStatus !== 'admitted' || !cameraActive || !islAiEnabled) {
      setIslAiStatus(islAiEnabled ? 'idle' : 'paused');
      if (islCanvasRef.current) {
        const ctx = islCanvasRef.current.getContext('2d');
        ctx?.clearRect(0, 0, islCanvasRef.current.width, islCanvasRef.current.height);
      }
      return undefined;
    }

    let cancelled = false;
    let rafTimer = null;
    const landmarkBuffer = [];
    const frameBuffer = [];
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = 128;
    captureCanvas.height = 128;
    const captureCtx = captureCanvas.getContext('2d');
    let lastTimestampMs = 0;

    async function startRecognition() {
      setIslAiStatus('loading');
      try {
        await Promise.all([
          aiApi.warmup().catch(() => null),
          ensureMediaPipeLandmarkers(),
        ]).then(async ([, mp]) => {
          if (cancelled || !mp?.handLandmarker) return;
          setIslAiStatus('active');

          // Refresh synced vocabulary classes after warmup
          systemApi.signClasses().then((cls) => {
            if (!cancelled && Array.isArray(cls) && cls.length > 0) setSignClasses(cls);
          }).catch(() => {});

          const tick = async () => {
            if (cancelled) return;
            const vid = localVideoRef.current;
            if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
              const ts = Math.max(lastTimestampMs + 1, performance.now());
              lastTimestampMs = ts;

              try {
                const handRes = mp.handLandmarker.detectForVideo(vid, ts);
                const poseRes = mp.poseLandmarker
                  ? mp.poseLandmarker.detectForVideo(vid, ts)
                  : null;

                if (islCanvasRef.current) {
                  if (islCanvasRef.current.width !== vid.videoWidth) {
                    islCanvasRef.current.width = vid.videoWidth;
                    islCanvasRef.current.height = vid.videoHeight;
                  }
                  drawHandSkeletonOverlay(islCanvasRef.current, handRes);
                }

                const vec154 = buildLandmarkVector154(handRes, poseRes);
                landmarkBuffer.push(vec154);
                if (landmarkBuffer.length > 30) landmarkBuffer.shift();

                if (captureCtx) {
                  captureCtx.drawImage(vid, 0, 0, 128, 128);
                  frameBuffer.push(captureCanvas.toDataURL('image/jpeg', 0.55));
                  if (frameBuffer.length > 30) frameBuffer.shift();
                }

                const handsDetected = Boolean(handRes?.landmarks?.length);
                const nowTime = Date.now();
                const energy = computeHandMotionEnergy(landmarkBuffer);

                if (
                  handsDetected &&
                  landmarkBuffer.length >= 20 &&
                  energy >= 0.004 &&
                  !islInferInFlightRef.current &&
                  nowTime - islLastEmitMsRef.current >= 1900
                ) {
                  islInferInFlightRef.current = true;
                  const windowLandmarks = landmarkBuffer.slice(-30);
                  const windowFrames = frameBuffer.slice(-30);

                  aiApi
                    .predict({
                      interview_id: interview.id,
                      speaker_id: currentUser?.id || null,
                      landmarks: windowLandmarks,
                      frames_b64: windowFrames,
                      confidence_threshold: 0.85,
                      auto_create_transcript: true,
                      mode: islAiModeRef.current,
                    })
                    .then((res) => {
                      if (cancelled || !res) return;
                      if (res.predicted_sign) {
                        setIslLivePrediction({
                          sign: res.display_name || res.predicted_sign,
                          confidence: Math.round((res.confidence || 0) * 1000) / 10,
                          accepted: Boolean(res.accepted),
                          latencyMs: Math.round(res.latency_ms || 0),
                          group: res.group,
                        });
                      }
                      if (res.accepted && res.transcript) {
                        islLastEmitMsRef.current = Date.now();
                        appendTranscriptIfNew(res.transcript);
                        peerRef.current?.sendRoomEvent('transcript-entry', res.transcript);
                      }
                    })
                    .catch(() => {})
                    .finally(() => {
                      islInferInFlightRef.current = false;
                    });
                }
              } catch (e) {
                // Ignore transient WebGL frame timing errors cleanly
              }
            }
            if (!cancelled) {
              rafTimer = setTimeout(tick, 90);
            }
          };

          rafTimer = setTimeout(tick, 120);
        });
      } catch (err) {
        if (!cancelled) {
          console.warn('MediaPipe ISL tracker failed to initialize:', err);
          setIslAiStatus('error');
        }
      }
    }

    startRecognition();

    return () => {
      cancelled = true;
      if (rafTimer) clearTimeout(rafTimer);
    };
  }, [isCandidate, lobbyStatus, cameraActive, islAiEnabled, interview.id, currentUser?.id]);

  // Phase 8: Hands-Free Continuous Speech-to-Caption Loop (Interviewer -> Candidate [CC])
  useEffect(() => {
    if (
      !isInterviewer ||
      lobbyStatus !== 'admitted' ||
      !micActive ||
      !autoCaptionsEnabled ||
      !isSpeechRecognitionSupported()
    ) {
      setLiveInterimCaption('');
      return undefined;
    }

    let cancelled = false;
    let restartTimer = null;
    let lastInterimSentMs = 0;
    let recognizer = null;

    const startContinuous = () => {
      if (cancelled) return;
      recognizer = createContinuousSpeechRecognizer({
        onInterim: (text) => {
          if (cancelled) return;
          setLiveInterimCaption(text);
          const now = Date.now();
          if (now - lastInterimSentMs >= 200) {
            lastInterimSentMs = now;
            peerRef.current?.sendRoomEvent('interim-caption', { text });
          }
        },
        onFinal: async (finalText) => {
          if (cancelled || !finalText.trim()) return;
          setLiveInterimCaption('');
          peerRef.current?.sendRoomEvent('interim-caption', { text: '' });
          try {
            const entry = await transcriptsApi.create({
              interview_id: interview.id,
              speaker_role: 'interviewer',
              speaker_id: currentUser?.id || null,
              message_type: 'speech_caption',
              content: finalText.trim(),
              confidence_score: 0.98,
            });
            appendTranscriptIfNew(entry);
            peerRef.current?.sendRoomEvent('transcript-entry', entry);
          } catch (err) {
            console.warn('Auto Speech-to-Caption commit failed:', err);
          }
        },
        onError: (err) => {
          if (err === 'not-allowed' || err === 'service-not-allowed') {
            setAutoCaptionsEnabled(false);
          }
        },
        onEnd: () => {
          if (!cancelled) {
            restartTimer = setTimeout(startContinuous, 350);
          }
        },
      });

      if (recognizer) {
        try {
          recognizer.start();
        } catch (e) {
          // Ignore already-started errors
        }
      }
    };

    startContinuous();

    return () => {
      cancelled = true;
      if (restartTimer) clearTimeout(restartTimer);
      if (recognizer) {
        try { recognizer.stop(); } catch (e) {}
      }
      setLiveInterimCaption('');
      peerRef.current?.sendRoomEvent('interim-caption', { text: '' });
    };
  }, [isInterviewer, lobbyStatus, micActive, autoCaptionsEnabled, interview.id, currentUser?.id]);

  useEffect(() => {
    transcriptsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  // Unblock Autoplay Audio
  const handleUnblockAudio = () => {
    if (remoteAudioRef.current) remoteAudioRef.current.play().catch(() => {});
    if (remoteVideoRef.current) remoteVideoRef.current.play().catch(() => {});
    setAudioAutoplayBlocked(false);
  };

  // Test Speaker Chime
  const handleTestSpeaker = async () => {
    setSpeakerTesting(true);
    setSpeakerTestResult('playing');
    const ok = await playSpeakerTestChime();
    setSpeakerTesting(false);
    setSpeakerTestResult(ok ? 'success' : 'error');
    setTimeout(() => setSpeakerTestResult(null), 3500);
  };

  // Interviewer Speech-To-Text Voice Recognition
  const toggleSpeechRecognition = () => {
    if (isListeningSpeech) {
      speechRecognizerRef.current?.stop();
      setIsListeningSpeech(false);
    } else {
      if (!isSpeechRecognitionSupported()) {
        alert('Web Speech Recognition is not supported by your browser. You can type directly in the caption input.');
        return;
      }
      const recognizer = createSpeechRecognizer({
        onResult: (text) => {
          setSpeechInput(text);
        },
        onError: (err) => {
          console.warn('Speech recognition error:', err);
          setIsListeningSpeech(false);
        },
        onEnd: () => {
          setIsListeningSpeech(false);
        },
      });
      if (recognizer) {
        speechRecognizerRef.current = recognizer;
        try {
          recognizer.start();
          setIsListeningSpeech(true);
        } catch (e) {
          console.warn('Could not start speech recognition:', e);
        }
      }
    }
  };

  // Mic Toggle
  const handleToggleMic = () => {
    const next = !micActive;
    setMicActive(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    peerRef.current?.toggleAudio(next);
  };

  // Camera Toggle
  const handleToggleCamera = () => {
    const next = !cameraActive;
    setCameraActive(next);
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    peerRef.current?.toggleVideo(next);
  };

  // Copy Room Details
  const handleCopyRoomId = () => {
    navigator.clipboard?.writeText(interview.meeting_room_id);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleOpenSecondTab = () => {
    window.open(window.location.href, '_blank');
  };

  // Interviewer Speech Caption Composer (FR-07)
  const handleSendSpeechCaption = async (textToSend) => {
    const text = textToSend || speechInput;
    if (!text.trim()) return;

    setSending(true);
    try {
      const entry = await transcriptsApi.create({
        interview_id: interview.id,
        speaker_role: 'interviewer',
        speaker_id: currentUser?.id || null,
        message_type: 'speech_caption',
        content: text.trim(),
        confidence_score: 0.99,
      });

      appendTranscriptIfNew(entry);
      peerRef.current?.sendRoomEvent('transcript-entry', entry);
      setSpeechInput('');
    } catch (err) {
      console.error('Failed to post speech caption:', err);
    } finally {
      setSending(false);
    }
  };

  // Candidate ISL Sign Gesture Trigger (FR-08, FR-10)
  const handleSendSignPrediction = async (signLabel, displayName) => {
    setSending(true);
    const confidence = parseFloat((0.92 + Math.random() * 0.07).toFixed(3));
    const contentText = displayName || signLabel;

    try {
      const entry = await transcriptsApi.create({
        interview_id: interview.id,
        speaker_role: 'candidate',
        speaker_id: currentUser?.id || null,
        message_type: 'sign_prediction',
        content: contentText,
        confidence_score: confidence,
      });

      appendTranscriptIfNew(entry);
      peerRef.current?.sendRoomEvent('transcript-entry', entry);
    } catch (err) {
      console.error('Failed to post sign prediction:', err);
    } finally {
      setSending(false);
    }
  };

  const handleSelectQuestion = (nextIdx) => {
    setCurrentQuestionIndex(nextIdx);
    peerRef.current?.sendRoomEvent('question-change', { index: nextIdx });
  };

  const handleEndInterviewClick = async () => {
    if (window.confirm('Conclude this interview session? This will finalize all transcripts and take you to the review report.')) {
      autoEndingRef.current = true;
      peerRef.current?.sendRoomEvent('interview-ended', { reason: 'manual' });
      try {
        const updated = await interviewsApi.update(interview.id, { status: 'completed' });
        onEndInterview(updated || { ...interview, status: 'completed' });
      } catch (err) {
        console.error('Failed to update status:', err);
        onEndInterview({ ...interview, status: 'completed' });
      }
    }
  };

  const handleAskToJoin = async () => {
    setLobbyActionLoading(true);
    try {
      const res = await lobbyApi.requestJoin(roomId, {
        user_id: currentUser.id,
        full_name: currentUser.full_name,
        email: currentUser.email,
        role: currentUser.role,
      });
      setLobbyStatus(res?.status === 'admitted' ? 'admitted' : 'pending');
    } catch (err) {
      console.error('Ask to join failed:', err);
      alert(err.message || 'Could not send join request');
    } finally {
      setLobbyActionLoading(false);
    }
  };

  const handleLobbyDecision = async (targetUserId, decision) => {
    setLobbyActionLoading(true);
    try {
      const res = await lobbyApi.decide(roomId, {
        target_user_id: targetUserId,
        decision,
        decided_by: currentUser.id,
      });
      if (Array.isArray(res?.pending_requests)) {
        setPendingRequests(res.pending_requests);
      } else {
        setPendingRequests((prev) => prev.filter((r) => r.user_id !== targetUserId));
      }
    } catch (err) {
      console.error('Lobby decision failed:', err);
    } finally {
      setLobbyActionLoading(false);
    }
  };

  const handleExitWaitingLobby = async () => {
    try {
      await lobbyApi.leave(roomId, currentUser.id);
    } catch (e) {}
    if (onBackToDashboard) {
      onBackToDashboard();
    } else {
      onEndInterview(interview);
    }
  };

  const currentQ = questions[currentQuestionIndex];
  const qText = currentQ?.custom_prompt || currentQ?.question?.question_text || 'Active Question';

  // ─────────────────────────────────────────────────────────────
  // CANDIDATE PRE-JOIN WAITING LOBBY ("Ask to Join" Gate)
  // ─────────────────────────────────────────────────────────────
  if (isCandidate && lobbyStatus !== 'admitted') {
    return (
      <motion.div
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={cardRevealTransition}
        style={{ maxWidth: '960px', margin: '10px auto 40px', padding: '0 16px' }}
      >
        <div className="glass-panel" style={{
          padding: '28px',
          borderRadius: '26px',
          background: 'linear-gradient(145deg, rgba(255, 255, 255, 0.08) 0%, rgba(5, 24, 27, 0.56) 100%)',
          backdropFilter: 'blur(26px) saturate(165%)',
          WebkitBackdropFilter: 'blur(26px) saturate(165%)',
          border: '1px solid rgba(255, 255, 255, 0.18)',
          boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 24px 60px rgba(0, 0, 0, 0.58)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          gap: '26px',
          alignItems: 'center'
        }}>
          {/* Left: Candidate Camera & Audio Check */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{
              position: 'relative',
              borderRadius: '18px',
              overflow: 'hidden',
              background: '#041416',
              border: '1px solid rgba(136, 184, 186, 0.3)',
              minHeight: '280px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {cameraActive ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: '100%',
                    height: '280px',
                    objectFit: 'cover',
                    transform: 'scaleX(-1)'
                  }}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', color: '#88a9ab' }}>
                  <VideoOff size={36} />
                  <span style={{ fontSize: '13px' }}>Camera is turned off</span>
                </div>
              )}

              <div style={{
                position: 'absolute',
                bottom: '12px',
                left: '12px',
                background: 'rgba(4, 18, 20, 0.82)',
                padding: '5px 12px',
                borderRadius: '10px',
                border: '1px solid rgba(136, 184, 186, 0.35)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                {micActive ? <Mic size={13} color="#6ee7b7" /> : <MicOff size={13} color="#ef4444" />}
                <span>{currentUser.full_name} (Preview)</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleToggleMic}
                className="glass-btn"
                style={{
                  padding: '9px 14px',
                  fontSize: '12px',
                  background: !micActive ? 'rgba(239, 68, 68, 0.85)' : undefined
                }}
              >
                {micActive ? <Mic size={14} color="#6ee7b7" /> : <MicOff size={14} />}
                <span>{micActive ? 'Mic On' : 'Mic Off'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleCamera}
                className="glass-btn"
                style={{
                  padding: '9px 14px',
                  fontSize: '12px',
                  background: !cameraActive ? 'rgba(239, 68, 68, 0.85)' : undefined
                }}
              >
                {cameraActive ? <VideoIcon size={14} color="#6ee7b7" /> : <VideoOff size={14} />}
                <span>{cameraActive ? 'Camera On' : 'Camera Off'}</span>
              </button>

              <button
                type="button"
                onClick={handleTestSpeaker}
                disabled={speakerTesting}
                className="glass-btn"
                style={{ padding: '9px 14px', fontSize: '12px' }}
              >
                <Volume2 size={14} color="#88b8ba" />
                <span>{speakerTesting ? 'Playing...' : speakerTestResult === 'success' ? 'Speaker OK' : 'Test Speaker'}</span>
              </button>
            </div>
          </div>

          {/* Right: Ask to Join Card */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <span className="glass-pill pill-dark" style={{ fontSize: '11px', marginBottom: '10px' }}>
                <span className="pulse-dot" />
                Waiting Lobby
              </span>
              <h2 style={{
                fontFamily: 'var(--font-brand)',
                fontSize: '25px',
                fontWeight: '800',
                color: '#f0f7f7',
                margin: '10px 0 6px',
                letterSpacing: '-0.02em'
              }}>
                {interview.title}
              </h2>
              <p style={{ fontSize: '13px', color: '#c2dcdd', margin: 0, lineHeight: '1.6' }}>
                Interviewer: <strong style={{ color: '#ffffff' }}>{interview.interviewer?.user?.full_name || 'Technical Interviewer'}</strong>
              </p>
              <p style={{ fontSize: '12px', color: '#88a9ab', margin: '4px 0 0' }}>
                Scheduled: {formatTimeRange(interview.scheduled_start, interview.duration_minutes)} • Time Left: <strong style={{ color: '#6ee7b7' }}>{formatCountdown(windowStatus.msRemaining)}</strong>
              </p>
            </div>

            <AnimatePresence mode="wait">
              {lobbyStatus === 'pending' && (
                <motion.div
                  key="lobby-pending"
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={cardRevealTransition}
                  style={{
                    padding: '16px',
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(6, 78, 59, 0.36) 100%)',
                    backdropFilter: 'blur(16px)',
                    border: '1px solid rgba(52, 211, 153, 0.45)',
                    color: '#a7f3d0',
                    fontSize: '13px',
                    lineHeight: '1.5'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', marginBottom: '4px' }}>
                    <span className="pulse-dot" style={{ background: '#10b981' }} />
                    <span>Asking to join...</span>
                  </div>
                  You will enter the video room automatically as soon as the interviewer accepts your request.
                </motion.div>
              )}

              {lobbyStatus === 'declined' && (
                <motion.div
                  key="lobby-declined"
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={cardRevealTransition}
                  style={{
                    padding: '16px',
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, rgba(220, 38, 38, 0.22) 0%, rgba(127, 29, 29, 0.38) 100%)',
                    backdropFilter: 'blur(16px)',
                    border: '1px solid rgba(248, 113, 113, 0.48)',
                    color: '#fecaca',
                    fontSize: '13px',
                    lineHeight: '1.5'
                  }}
                >
                  <strong>Request Declined:</strong> The interviewer did not admit your request right now. You can ask again when ready.
                </motion.div>
              )}
            </AnimatePresence>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '6px' }}>
              {lobbyStatus !== 'pending' && (
                <button
                  type="button"
                  disabled={lobbyActionLoading || lobbyStatus === 'checking'}
                  onClick={handleAskToJoin}
                  className="glass-btn glass-btn-primary"
                  style={{
                    flex: 1,
                    padding: '14px 22px',
                    borderRadius: '14px',
                    fontSize: '15px',
                    fontWeight: '800',
                    justifyContent: 'center'
                  }}
                >
                  <VideoIcon size={17} />
                  <span>{lobbyStatus === 'declined' ? 'Ask to Join Again' : 'Ask to Join'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExitWaitingLobby}
                className="glass-btn"
                style={{
                  padding: '14px 18px',
                  borderRadius: '14px',
                  fontSize: '13px',
                  fontWeight: '700'
                }}
              >
                <span>Back to Dashboard</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div style={{
      maxWidth: '1440px',
      margin: '0 auto',
      padding: '0 16px 20px',
      minHeight: 'calc(100vh - 100px)',
      display: 'flex',
      flexDirection: 'column',
      position: 'relative'
    }}>
      {/* ─────────────────────────────────────────────────────────────
          1. GOOGLE MEET / TEAMS TOP MEETING APP BAR
      ───────────────────────────────────────────────────────────── */}
      <header className="glass-panel" style={{
        padding: '12px 22px',
        marginBottom: '16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
        background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(6, 26, 29, 0.54) 100%)',
        backdropFilter: 'blur(24px) saturate(165%)',
        WebkitBackdropFilter: 'blur(24px) saturate(165%)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        borderRadius: '20px',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 12px 34px rgba(0, 0, 0, 0.45)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, rgba(45, 128, 134, 0.42) 0%, rgba(12, 38, 41, 0.72) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 6px 16px rgba(0, 0, 0, 0.35)'
          }}>
            <Radio size={19} />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1 style={{
                fontFamily: 'var(--font-brand)',
                fontSize: '18px',
                fontWeight: '800',
                color: '#f0f7f7',
                margin: 0,
                letterSpacing: '-0.02em'
              }}>
                {interview.title}
              </h1>
              <span className="glass-pill pill-dark" style={{ fontSize: '11px', padding: '3px 9px' }}>
                <span className="pulse-dot" />
                LIVE ISL ROOM
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '3px', fontSize: '12px', color: '#88a9ab', flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }} title="Real-time clock">
                <Clock size={12} color="#88b8ba" />
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: '700', color: '#ffffff' }}>
                  {formatClockTime(nowMs)}
                </span>
              </span>
              <span>•</span>
              <span style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '1px 8px',
                borderRadius: '6px',
                background: windowStatus.msRemaining < 60000
                  ? 'rgba(239, 68, 68, 0.25)'
                  : windowStatus.msRemaining < 300000
                    ? 'rgba(245, 158, 11, 0.22)'
                    : 'rgba(16, 185, 129, 0.16)',
                border: `1px solid ${
                  windowStatus.msRemaining < 60000
                    ? 'rgba(248, 113, 113, 0.5)'
                    : windowStatus.msRemaining < 300000
                      ? 'rgba(251, 191, 36, 0.45)'
                      : 'rgba(52, 211, 153, 0.35)'
                }`,
                color: windowStatus.msRemaining < 60000
                  ? '#fca5a5'
                  : windowStatus.msRemaining < 300000
                    ? '#fde68a'
                    : '#6ee7b7',
                fontFamily: 'var(--font-mono)',
                fontWeight: '700'
              }} title={formatTimeRange(interview.scheduled_start, interview.duration_minutes)}>
                Time Left: {formatCountdown(windowStatus.msRemaining)}
              </span>
              <span>•</span>
              <span>
                Room: <code style={{ color: '#c5e2e3', background: 'rgba(5, 21, 23, 0.8)', padding: '1px 6px', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}>{interview.meeting_room_id}</code>
              </span>
              <span>•</span>
              <span style={{ color: '#e0f2f1' }}>
                Signed in as <strong>{currentUser.full_name}</strong> ({isCandidate ? 'Candidate' : currentUser.role})
              </span>
            </div>
          </div>
        </div>

        {/* Top Right Quick Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Peer connection badge */}
          <span className="glass-pill" style={{
            background: (peerConnected || hasRemoteVideo || remoteRelayFrame) ? 'rgba(16, 185, 129, 0.22)' : 'rgba(245, 158, 11, 0.2)',
            border: `1px solid ${(peerConnected || hasRemoteVideo || remoteRelayFrame) ? 'rgba(52, 211, 153, 0.5)' : 'rgba(245, 158, 11, 0.4)'}`,
            color: (peerConnected || hasRemoteVideo || remoteRelayFrame) ? '#6ee7b7' : '#fde68a',
            fontSize: '11px',
            fontWeight: '700',
            padding: '4px 10px'
          }} title={`Signaling: ${signalingMode} | ICE: ${peerState} | Video: ${hasRemoteVideo ? 'WebRTC P2P' : remoteRelayFrame ? 'WS Relay' : 'Pending'}`}>
            <span className="pulse-dot" style={{ background: (peerConnected || hasRemoteVideo || remoteRelayFrame) ? '#10b981' : '#f59e0b' }} />
            {hasRemoteVideo ? 'P2P Video Live' : remoteRelayFrame ? 'Live Video Relay' : peerConnected ? 'P2P Connected' : peerPresent ? `Connecting (${peerState})` : `Waiting (${signalingMode})`}
          </span>

          {!hasRemoteVideo && (
            <button
              type="button"
              onClick={() => peerRef.current?.forceReconnect()}
              className="glass-btn"
              title="Retry WebRTC P2P handshake & ICE restart"
              style={{ padding: '7px 10px', fontSize: '12px' }}
            >
              <RotateCw size={13} />
              <span>Reconnect</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyRoomId}
            className="glass-btn"
            title="Copy Meeting Room ID"
            style={{ padding: '7px 12px', fontSize: '12px' }}
          >
            {copiedLink ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
            <span>{copiedLink ? 'Copied' : 'Room ID'}</span>
          </button>

          <button
            type="button"
            onClick={handleTestSpeaker}
            disabled={speakerTesting}
            className="glass-btn"
            title="Test speaker output by playing a melodic chime"
            style={{
              padding: '7px 12px',
              fontSize: '12px',
              background: speakerTestResult === 'success' ? 'rgba(16, 185, 129, 0.2)' : undefined,
              color: speakerTestResult === 'success' ? '#6ee7b7' : undefined,
              borderColor: speakerTestResult === 'success' ? 'rgba(52, 211, 153, 0.5)' : undefined
            }}
          >
            <Volume2 size={13} color={speakerTestResult === 'success' ? '#10b981' : '#88b8ba'} />
            <span>{speakerTesting ? 'Chime...' : speakerTestResult === 'success' ? 'Speaker OK' : 'Test Speaker'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenSecondTab}
            className="glass-btn glass-btn-primary"
            title="Open second tab to test peer video"
            style={{ padding: '7px 12px', fontSize: '12px' }}
          >
            <ExternalLink size={13} />
            <span>2nd Tab</span>
          </button>
        </div>
      </header>

      {/* Dedicated Remote Audio Playback Element */}
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      {/* Autoplay Audio Blocked Recovery Banner */}
      {audioAutoplayBlocked && (
        <div className="fade-in" style={{
          background: 'rgba(185, 28, 28, 0.92)',
          border: '1px solid rgba(254, 202, 202, 0.5)',
          color: '#ffffff',
          padding: '10px 18px',
          borderRadius: '12px',
          marginBottom: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          fontSize: '13px',
          fontWeight: '700'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <VolumeX size={16} />
            <span>Incoming speaker audio is paused by browser autoplay policy.</span>
          </div>
          <button
            type="button"
            onClick={handleUnblockAudio}
            style={{
              background: '#ffffff',
              color: '#b91c1c',
              border: 'none',
              padding: '5px 14px',
              borderRadius: '8px',
              fontWeight: '800',
              cursor: 'pointer',
              fontSize: '12px'
            }}
          >
            Click to Unmute Sound
          </button>
        </div>
      )}

      {/* Scheduled Time Window Ended Banner */}
      {timeExpiredTriggered && (
        <div className="fade-in" style={{
          background: 'rgba(185, 28, 28, 0.92)',
          border: '1px solid rgba(254, 202, 202, 0.5)',
          color: '#ffffff',
          padding: '12px 18px',
          borderRadius: '12px',
          marginBottom: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontSize: '13px',
          fontWeight: '700'
        }}>
          <Clock size={16} />
          <span>Scheduled interview duration has concluded. Finalizing transcripts and closing room...</span>
        </div>
      )}

      {/* Non-HTTPS LAN Warning for 2nd Laptop Camera/Mic */}
      {isInsecureLan && (
        <div className="fade-in" style={{
          background: 'rgba(120, 53, 15, 0.85)',
          border: '1px solid rgba(251, 191, 36, 0.45)',
          color: '#fef3c7',
          padding: '9px 16px',
          borderRadius: '10px',
          marginBottom: '14px',
          fontSize: '12px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px'
        }}>
          <Wifi size={15} color="#fbbf24" />
          <span>
            <strong>HTTP LAN Notice:</strong> Browsers disable physical webcam/mic on non-HTTPS LAN URLs. Using synthetic WebRTC stream on this laptop — open via <strong>HTTPS Tunnel</strong> (e.g. Cloudflare Tunnel) for live webcam & mic on both laptops.
          </span>
        </div>
      )}

      {/* Speaker Test Confirmation Banner */}
      {speakerTestResult === 'success' && (
        <div className="fade-in" style={{
          background: 'rgba(6, 78, 59, 0.85)',
          border: '1px solid rgba(52, 211, 153, 0.4)',
          color: '#a7f3d0',
          padding: '8px 16px',
          borderRadius: '10px',
          marginBottom: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '12px',
          fontWeight: '600'
        }}>
          <Check size={14} color="#34d399" />
          <span>Melodic chime played! If you heard two tones, your speaker hardware is operating properly.</span>
        </div>
      )}

      {/* Interviewer Admission Banner for Waiting Candidates ("Ask to Join" Requests) */}
      <AnimatePresence>
        {isInterviewer && pendingRequests.length > 0 && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={cardRevealTransition}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              marginBottom: '16px'
            }}
          >
            {pendingRequests.map((req) => (
              <div
                key={req.user_id}
                className="glass-panel"
                style={{
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.24) 0%, rgba(6, 78, 59, 0.56) 100%)',
                  backdropFilter: 'blur(22px) saturate(165%)',
                  WebkitBackdropFilter: 'blur(22px) saturate(165%)',
                  border: '1px solid rgba(52, 211, 153, 0.55)',
                  padding: '14px 20px',
                  borderRadius: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '14px',
                  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 14px 36px rgba(0, 0, 0, 0.48)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    background: 'rgba(16, 185, 129, 0.28)',
                    border: '1px solid rgba(52, 211, 153, 0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff'
                  }}>
                    <User size={20} />
                  </div>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: '800', color: '#ffffff' }}>
                      {req.full_name} wants to join this interview
                    </div>
                    <div style={{ fontSize: '12px', color: '#a7f3d0' }}>
                      {req.email || 'Candidate'} • Waiting in lobby for your permission
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    disabled={lobbyActionLoading}
                    onClick={() => handleLobbyDecision(req.user_id, 'declined')}
                    className="glass-btn glass-btn-danger"
                    style={{ padding: '9px 16px', fontSize: '13px', fontWeight: '700', borderRadius: '12px' }}
                  >
                    <X size={14} />
                    <span>Decline</span>
                  </button>
                  <button
                    type="button"
                    disabled={lobbyActionLoading}
                    onClick={() => handleLobbyDecision(req.user_id, 'admitted')}
                    className="glass-btn glass-btn-primary"
                    style={{
                      padding: '9px 20px',
                      fontSize: '13px',
                      fontWeight: '800',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.85) 0%, rgba(5, 150, 105, 0.9) 100%)',
                      borderColor: 'rgba(110, 231, 183, 0.6)',
                      color: '#032018'
                    }}
                  >
                    <Check size={15} />
                    <span>Admit</span>
                  </button>
                </div>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─────────────────────────────────────────────────────────────
          2. ACTIVE QUESTION BANNER (Prominently visible to both)
      ───────────────────────────────────────────────────────────── */}
      <div className="glass-panel" style={{
        padding: '12px 20px',
        marginBottom: '16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
        background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.06) 0%, rgba(7, 27, 30, 0.5) 100%)',
        backdropFilter: 'blur(20px) saturate(155%)',
        WebkitBackdropFilter: 'blur(20px) saturate(155%)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: '18px',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 8px 26px rgba(0, 0, 0, 0.35)'
      }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={currentQuestionIndex}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: shouldReduceMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro, ease: MOTION_EASINGS.standard }}
            style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '220px' }}
          >
            <span className="glass-pill pill-dark" style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>
              <HelpCircle size={12} />
              <span>Question {currentQuestionIndex + 1} of {questions.length}</span>
            </span>
            <span style={{ fontSize: '14px', fontWeight: '700', color: '#f0f7f7', lineHeight: '1.45' }}>
              {qText}
            </span>
          </motion.div>
        </AnimatePresence>

        {/* Question advance controls (Only interviewer can advance questions!) */}
        {isInterviewer && (
          <div style={{ display: 'flex', gap: '8px', marginLeft: 'auto' }}>
            <button
              type="button"
              disabled={currentQuestionIndex === 0}
              onClick={() => handleSelectQuestion(currentQuestionIndex - 1)}
              className="glass-btn"
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                opacity: currentQuestionIndex === 0 ? 0.4 : 1,
                cursor: currentQuestionIndex === 0 ? 'not-allowed' : 'pointer'
              }}
            >
              <ChevronLeft size={13} />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={currentQuestionIndex >= questions.length - 1}
              onClick={() => handleSelectQuestion(currentQuestionIndex + 1)}
              className="glass-btn glass-btn-primary"
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                opacity: currentQuestionIndex >= questions.length - 1 ? 0.4 : 1,
                cursor: currentQuestionIndex >= questions.length - 1 ? 'not-allowed' : 'pointer'
              }}
            >
              <span>Next</span>
              <ChevronRight size={13} />
            </button>
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. MAIN STAGE: DUAL VIDEO GRID & COLLAPSIBLE DRAWER
      ───────────────────────────────────────────────────────────── */}
      <div className="interview-stage-layout">
        {/* VIDEO STAGE CONTAINER */}
        <div className="interview-video-stage">
          {/* Dual Video Grid (16:10 Widescreen Laptop Fit) */}
          <div className="interview-video-grid">
            {/* ───────── TILE 1: CANDIDATE VIDEO TILE ───────── */}
            <div className="glass-panel interview-video-tile" style={{
              overflow: 'hidden',
              position: 'relative',
              borderRadius: '24px',
              background: 'rgba(4, 18, 20, 0.72)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              border: (isCandidate ? (micActive && localVolume > 15) : (remoteVolume > 15))
                ? '1.5px solid rgba(52, 211, 153, 0.78)'
                : '1px solid rgba(255, 255, 255, 0.16)',
              boxShadow: (isCandidate ? (micActive && localVolume > 15) : (remoteVolume > 15))
                ? 'inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 20px 48px -10px rgba(2, 10, 11, 0.72)'
                : 'inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 20px 48px -10px rgba(2, 10, 11, 0.7)',
              transition: 'border-color 0.2s ease, box-shadow 0.25s ease',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              {isCandidate ? (
                cameraActive ? (
                  <>
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transform: 'scaleX(-1)'
                      }}
                    />
                    <canvas
                      ref={islCanvasRef}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        pointerEvents: 'none',
                        zIndex: 1
                      }}
                    />
                  </>
                ) : (
                  <div style={{
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'column',
                    gap: '10px',
                    color: '#88a9ab',
                    background: '#071f22'
                  }}>
                    <VideoOff size={36} />
                    <span style={{ fontSize: '13px' }}>Your camera is turned off</span>
                  </div>
                )
              ) : (
                <>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={() => setHasRemoteVideo(true)}
                    onPlaying={() => setHasRemoteVideo(true)}
                    style={{
                      display: (hasRemoteVideo || (peerConnected && !remoteRelayFrame)) ? 'block' : 'none',
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)'
                    }}
                  />
                  {!hasRemoteVideo && remoteRelayFrame && (
                    <img
                      src={remoteRelayFrame}
                      alt="Candidate live feed"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transform: 'scaleX(-1)'
                      }}
                    />
                  )}
                  {!hasRemoteVideo && !peerConnected && !remoteRelayFrame && (
                    <div style={{
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexDirection: 'column',
                      gap: '14px',
                      color: '#c5e2e3',
                      background: 'radial-gradient(circle at center, rgba(16, 52, 56, 0.5) 0%, rgba(4, 18, 20, 0.98) 100%)',
                      padding: '24px',
                      textAlign: 'center'
                    }}>
                      <div style={{
                        width: '64px',
                        height: '64px',
                        borderRadius: '18px',
                        background: 'rgba(29, 86, 91, 0.5)',
                        border: '1px solid rgba(136, 184, 186, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ffffff'
                      }}>
                        <User size={30} />
                      </div>
                      <div>
                        <div style={{ fontWeight: '800', color: '#f0f7f7', fontSize: '16px' }}>
                          {peerPresent ? 'Connecting Candidate Video...' : 'Awaiting Candidate Video Feed'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#88a9ab', marginTop: '6px' }}>
                          {peerPresent ? 'Peer joined room — establishing live video stream.' : 'Candidate will appear here when they connect via WebRTC.'}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Bottom-Left Name Badge (Meet / Teams Style) */}
              <div style={{
                position: 'absolute',
                bottom: '14px',
                left: '14px',
                background: 'rgba(4, 18, 20, 0.82)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(136, 184, 186, 0.35)',
                padding: '6px 12px',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: '700',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                zIndex: 2
              }}>
                {isCandidate ? (
                  micActive ? <Mic size={13} color="#6ee7b7" /> : <MicOff size={13} color="#ef4444" />
                ) : (
                  <Mic size={13} color={peerConnected ? '#6ee7b7' : '#94a3b8'} />
                )}
                {/* Audio VU Activity Equalizer */}
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '2px', height: '11px' }}>
                  <span style={{
                    width: '2px',
                    height: `${Math.max(3, Math.min(11, (((isCandidate ? localVolume : remoteVolume) * (isCandidate ? (micActive ? 1 : 0) : 1)) / 100) * 11))}px`,
                    background: (isCandidate ? micActive : peerConnected) ? '#34d399' : '#94a3b8',
                    borderRadius: '1px',
                    transition: 'height 0.08s ease'
                  }} />
                  <span style={{
                    width: '2px',
                    height: `${Math.max(3, Math.min(13, (((isCandidate ? localVolume : remoteVolume) * (isCandidate ? (micActive ? 1 : 0) : 1)) / 100) * 13))}px`,
                    background: (isCandidate ? micActive : peerConnected) ? '#34d399' : '#94a3b8',
                    borderRadius: '1px',
                    transition: 'height 0.08s ease'
                  }} />
                  <span style={{
                    width: '2px',
                    height: `${Math.max(3, Math.min(15, (((isCandidate ? localVolume : remoteVolume) * (isCandidate ? (micActive ? 1 : 0) : 1)) / 100) * 15))}px`,
                    background: (isCandidate ? micActive : peerConnected) ? '#34d399' : '#94a3b8',
                    borderRadius: '1px',
                    transition: 'height 0.08s ease'
                  }} />
                </div>
                <span>
                  {isCandidate ? 'You (Candidate • ISL)' : `Candidate: ${interview.candidate?.user?.full_name || 'Candidate'}`}
                </span>
              </div>

              {/* Top-Right Landmark / Tech Badge */}
              <div style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                background: 'rgba(4, 18, 20, 0.82)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(136, 184, 186, 0.35)',
                padding: '4px 10px',
                borderRadius: '14px',
                fontSize: '11px',
                fontWeight: '700',
                color: '#88b8ba',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                zIndex: 2
              }}>
                <span className="pulse-dot" />
                <Activity size={12} />
                <span>
                  {isCandidate
                    ? islAiStatus === 'active'
                      ? 'AI ISL Active'
                      : islAiStatus === 'loading'
                        ? 'Loading ISL Model...'
                        : islAiStatus === 'paused'
                          ? 'ISL AI Paused'
                          : 'MediaPipe ISL Tracking'
                    : 'MediaPipe ISL Tracking'}
                </span>
              </div>
            </div>

            {/* ───────── TILE 2: INTERVIEWER VIDEO TILE ───────── */}
            <div className="glass-panel interview-video-tile" style={{
              overflow: 'hidden',
              position: 'relative',
              borderRadius: '24px',
              background: 'rgba(4, 18, 20, 0.72)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              border: (isInterviewer ? (micActive && localVolume > 15) : (remoteVolume > 15))
                ? '1.5px solid rgba(52, 211, 153, 0.78)'
                : '1px solid rgba(255, 255, 255, 0.16)',
              boxShadow: (isInterviewer ? (micActive && localVolume > 15) : (remoteVolume > 15))
                ? 'inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 20px 48px -10px rgba(2, 10, 11, 0.72)'
                : 'inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 20px 48px -10px rgba(2, 10, 11, 0.7)',
              transition: 'border-color 0.2s ease, box-shadow 0.25s ease',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              {isInterviewer ? (
                cameraActive ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover'
                    }}
                  />
                ) : (
                  <div style={{
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'column',
                    gap: '10px',
                    color: '#88a9ab',
                    background: '#071f22'
                  }}>
                    <VideoOff size={36} />
                    <span style={{ fontSize: '13px' }}>Your camera is turned off</span>
                  </div>
                )
              ) : (
                <>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={() => setHasRemoteVideo(true)}
                    onPlaying={() => setHasRemoteVideo(true)}
                    style={{
                      display: (hasRemoteVideo || (peerConnected && !remoteRelayFrame)) ? 'block' : 'none',
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover'
                    }}
                  />
                  {!hasRemoteVideo && remoteRelayFrame && (
                    <img
                      src={remoteRelayFrame}
                      alt="Interviewer live feed"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover'
                      }}
                    />
                  )}
                  {!hasRemoteVideo && !peerConnected && !remoteRelayFrame && (
                    <div style={{
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexDirection: 'column',
                      gap: '14px',
                      color: '#c5e2e3',
                      background: 'radial-gradient(circle at center, rgba(16, 52, 56, 0.5) 0%, rgba(4, 18, 20, 0.98) 100%)',
                      padding: '24px',
                      textAlign: 'center'
                    }}>
                      <div style={{
                        width: '64px',
                        height: '64px',
                        borderRadius: '18px',
                        background: 'rgba(29, 86, 91, 0.5)',
                        border: '1px solid rgba(136, 184, 186, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ffffff'
                      }}>
                        <Briefcase size={30} />
                      </div>
                      <div>
                        <div style={{ fontWeight: '800', color: '#f0f7f7', fontSize: '16px' }}>
                          {peerPresent ? 'Connecting Interviewer Video...' : 'Awaiting Interviewer Video Feed'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#88a9ab', marginTop: '6px' }}>
                          {peerPresent ? 'Peer joined room — establishing live video stream.' : 'Interviewer will appear live when they join the session.'}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Bottom-Left Name Badge */}
              <div style={{
                position: 'absolute',
                bottom: '14px',
                left: '14px',
                background: 'rgba(4, 18, 20, 0.82)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(136, 184, 186, 0.35)',
                padding: '6px 12px',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: '700',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                zIndex: 2
              }}>
                {isInterviewer ? (
                  micActive ? <Mic size={13} color="#6ee7b7" /> : <MicOff size={13} color="#ef4444" />
                ) : (
                  <Mic size={13} color={peerConnected ? '#6ee7b7' : '#94a3b8'} />
                )}
                {/* Audio VU Activity Equalizer */}
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '2px', height: '11px' }}>
                  <span style={{
                    width: '2px',
                    height: `${Math.max(3, Math.min(11, (((isInterviewer ? localVolume : remoteVolume) * (isInterviewer ? (micActive ? 1 : 0) : 1)) / 100) * 11))}px`,
                    background: (isInterviewer ? micActive : peerConnected) ? '#34d399' : '#94a3b8',
                    borderRadius: '1px',
                    transition: 'height 0.08s ease'
                  }} />
                  <span style={{
                    width: '2px',
                    height: `${Math.max(3, Math.min(13, (((isInterviewer ? localVolume : remoteVolume) * (isInterviewer ? (micActive ? 1 : 0) : 1)) / 100) * 13))}px`,
                    background: (isInterviewer ? micActive : peerConnected) ? '#34d399' : '#94a3b8',
                    borderRadius: '1px',
                    transition: 'height 0.08s ease'
                  }} />
                  <span style={{
                    width: '2px',
                    height: `${Math.max(3, Math.min(15, (((isInterviewer ? localVolume : remoteVolume) * (isInterviewer ? (micActive ? 1 : 0) : 1)) / 100) * 15))}px`,
                    background: (isInterviewer ? micActive : peerConnected) ? '#34d399' : '#94a3b8',
                    borderRadius: '1px',
                    transition: 'height 0.08s ease'
                  }} />
                </div>
                <span>
                  {isInterviewer ? 'You (Interviewer)' : `Interviewer: ${interview.interviewer?.user?.full_name || 'Technical Interviewer'}`}
                </span>
              </div>

              {/* Top-Right Audio Status Badge */}
              <div style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                background: 'rgba(4, 18, 20, 0.82)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(136, 184, 186, 0.35)',
                padding: '4px 10px',
                borderRadius: '14px',
                fontSize: '11px',
                fontWeight: '700',
                color: '#88b8ba',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                zIndex: 2
              }}>
                <Volume2 size={12} />
                <span>
                  {isInterviewer
                    ? (micActive && autoCaptionsEnabled && speechRecSupported
                      ? (liveInterimCaption ? 'Live Captions Streaming...' : 'Auto Speech-to-Caption ON')
                      : 'Manual Speech Captions')
                    : (liveInterimCaption ? 'Speaking Live...' : 'Speech Captions Active')}
                </span>
              </div>
            </div>
          </div>

          {/* ───────── GOOGLE MEET STYLE FLOATING CLOSED CAPTIONS OVERLAY ───────── */}
          <AnimatePresence>
            {showCaptions && (latestCandidateTranslation || latestInterviewerCaption || liveInterimCaption) && (
              <div style={{
                position: 'absolute',
                bottom: '20px',
                left: '50%',
                transform: 'translateX(-50%)',
                width: '92%',
                maxWidth: '850px',
                zIndex: 10,
                pointerEvents: 'none'
              }}>
                <motion.div
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  transition={cardRevealTransition}
                  style={{
                    background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(4, 17, 19, 0.72) 100%)',
                    backdropFilter: 'blur(22px) saturate(165%)',
                    WebkitBackdropFilter: 'blur(22px) saturate(165%)',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    borderRadius: '18px',
                    padding: '12px 20px',
                    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 12px 36px rgba(0, 0, 0, 0.55)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}
                >
                  {/* If candidate translated */}
                  {latestCandidateTranslation && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span className="glass-pill pill-dark" style={{ fontSize: '10px', padding: '2px 8px', color: '#88b8ba' }}>
                        <Sparkles size={11} color="#88b8ba" />
                        <span>Candidate (ISL)</span>
                      </span>
                      <span style={{ fontSize: '15px', fontWeight: '800', color: '#f0f7f7' }}>
                        "{latestCandidateTranslation.text}"
                      </span>
                      <span style={{
                        fontSize: '11px',
                        marginLeft: 'auto',
                        color: latestCandidateTranslation.isLowConf ? '#fbbf24' : '#9ccfd0',
                        fontWeight: latestCandidateTranslation.isLowConf ? '800' : '600'
                      }}>
                        {latestCandidateTranslation.isLowConf
                          ? `Low confidence (${latestCandidateTranslation.confidence}%) — ask to repeat`
                          : `${latestCandidateTranslation.confidence}% confidence`}
                      </span>
                    </div>
                  )}

                  {/* Live Interim Interviewer Speech (mid-sentence streaming) */}
                  {liveInterimCaption && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className="glass-pill pill-dark" style={{ fontSize: '10px', padding: '2px 8px', color: '#c5e2e3' }}>
                        <Mic size={11} color="#88b8ba" />
                        <span>Interviewer (Live)</span>
                      </span>
                      <span style={{ fontSize: '14.5px', fontWeight: '600', fontStyle: 'italic', color: '#d4ebeb' }}>
                        "{liveInterimCaption}..."
                      </span>
                    </div>
                  )}

                  {/* Committed Interviewer Caption */}
                  {latestInterviewerCaption && !liveInterimCaption && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className="glass-pill pill-dark" style={{ fontSize: '10px', padding: '2px 8px', color: '#c5e2e3' }}>
                        <Volume2 size={11} color="#88b8ba" />
                        <span>Interviewer (Caption)</span>
                      </span>
                      <span style={{ fontSize: '15px', fontWeight: '700', color: '#e0f2f1' }}>
                        "{latestInterviewerCaption.text}"
                      </span>
                      <span style={{ fontSize: '11px', color: '#88a9ab', marginLeft: 'auto' }}>
                        {latestInterviewerCaption.timestamp}
                      </span>
                    </div>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            4. RIGHT-SIDE COLLAPSIBLE PANEL (Meet / Teams Drawer)
        ───────────────────────────────────────────────────────────── */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.aside
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 20 }}
              transition={cardRevealTransition}
              className="glass-panel interview-drawer"
              style={{
                borderRadius: '24px',
                background: 'linear-gradient(155deg, rgba(255, 255, 255, 0.08) 0%, rgba(5, 22, 25, 0.58) 100%)',
                backdropFilter: 'blur(26px) saturate(165%)',
                WebkitBackdropFilter: 'blur(26px) saturate(165%)',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 20px 48px rgba(0, 0, 0, 0.5)'
              }}
            >
              {/* Drawer Tabs Header */}
              <div style={{
                display: 'flex',
                borderBottom: '1px solid rgba(255, 255, 255, 0.14)',
                background: 'rgba(3, 14, 16, 0.36)'
              }}>
              {/* Tab: Transcript */}
              <button
                type="button"
                onClick={() => setActiveTab('transcript')}
                style={{
                  flex: 1,
                  padding: '14px 10px',
                  background: activeTab === 'transcript' ? 'rgba(20, 62, 66, 0.65)' : 'transparent',
                  border: 'none',
                  borderBottom: activeTab === 'transcript' ? '2px solid #88b8ba' : '2px solid transparent',
                  color: activeTab === 'transcript' ? '#ffffff' : '#88a9ab',
                  fontWeight: '700',
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <MessageSquare size={14} />
                <span>Transcript ({transcripts.length})</span>
              </button>

              {/* Tab: Role-specific action */}
              {isCandidate ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('isl_tools')}
                  style={{
                    flex: 1,
                    padding: '14px 10px',
                    background: activeTab === 'isl_tools' ? 'rgba(20, 62, 66, 0.65)' : 'transparent',
                    border: 'none',
                    borderBottom: activeTab === 'isl_tools' ? '2px solid #88b8ba' : '2px solid transparent',
                    color: activeTab === 'isl_tools' ? '#ffffff' : '#88a9ab',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <Hand size={14} />
                  <span>ISL Gestures</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('interviewer_speech')}
                  style={{
                    flex: 1,
                    padding: '14px 10px',
                    background: activeTab === 'interviewer_speech' ? 'rgba(20, 62, 66, 0.65)' : 'transparent',
                    border: 'none',
                    borderBottom: activeTab === 'interviewer_speech' ? '2px solid #88b8ba' : '2px solid transparent',
                    color: activeTab === 'interviewer_speech' ? '#ffffff' : '#88a9ab',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <Volume2 size={14} />
                  <span>Speak / Caption</span>
                </button>
              )}

              {/* Tab: Question Bank */}
              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                style={{
                  flex: 1,
                  padding: '14px 10px',
                  background: activeTab === 'questions' ? 'rgba(20, 62, 66, 0.65)' : 'transparent',
                  border: 'none',
                  borderBottom: activeTab === 'questions' ? '2px solid #88b8ba' : '2px solid transparent',
                  color: activeTab === 'questions' ? '#ffffff' : '#88a9ab',
                  fontWeight: '700',
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <HelpCircle size={14} />
                <span>Questions</span>
              </button>

              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="Hide Panel"
                style={{
                  padding: '0 12px',
                  background: 'transparent',
                  border: 'none',
                  color: '#88a9ab',
                  cursor: 'pointer'
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Drawer Body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column' }}>
              {/* TAB 1: LIVE TRANSCRIPT */}
              {activeTab === 'transcript' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                  <div style={{ fontSize: '11px', color: '#88a9ab', textTransform: 'uppercase', fontWeight: '800', letterSpacing: '0.04em', marginBottom: '12px' }}>
                    Timestamped Live Communication
                  </div>

                  <div style={{
                    flex: 1,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    paddingRight: '4px'
                  }}>
                    {transcripts.length === 0 ? (
                      <div style={{ color: '#88a9ab', fontSize: '13px', textAlign: 'center', padding: '40px 10px' }}>
                        No conversation logged yet. Start speaking or signing to log dialogue!
                      </div>
                    ) : (
                      transcripts.map((t) => {
                        const isCand = t.speaker_role === 'candidate';
                        return (
                          <div
                            key={t.id}
                            style={{
                              background: isCand ? 'rgba(20, 62, 66, 0.65)' : 'rgba(7, 27, 30, 0.85)',
                              borderLeft: `4px solid ${isCand ? '#88b8ba' : '#4b8588'}`,
                              border: '1px solid rgba(136, 184, 186, 0.22)',
                              padding: '10px 14px',
                              borderRadius: '10px',
                              fontSize: '13px'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', alignItems: 'center' }}>
                              <span style={{ fontWeight: '800', color: isCand ? '#c5e2e3' : '#88b8ba', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                {isCand ? <Sparkles size={11} color="#88b8ba" /> : <Volume2 size={11} color="#4b8588" />}
                                <span>{isCand ? 'Candidate (ISL)' : 'Interviewer'}</span>
                              </span>
                              <span style={{ fontSize: '10px', color: '#88a9ab' }}>
                                {new Date(t.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                            <div style={{ fontWeight: '500', lineHeight: '1.4', color: '#f0f7f7' }}>
                              {t.content}
                            </div>
                            {isCand && t.confidence_score !== null && t.confidence_score !== undefined && (
                              <div style={{
                                marginTop: '4px',
                                fontSize: '10.5px',
                                fontWeight: '700',
                                color: t.confidence_score < 0.85 ? '#fbbf24' : '#88b8ba'
                              }}>
                                {t.confidence_score < 0.85 ? 'Low confidence • ' : 'Confidence: '}
                                {(t.confidence_score * 100).toFixed(1)}%
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                    <div ref={transcriptsEndRef} />
                  </div>
                </div>
              )}

              {/* TAB 2: CANDIDATE-ONLY ISL TOOLS */}
              {activeTab === 'isl_tools' && isCandidate && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Live AI Recognition Card */}
                  <div style={{
                    padding: '12px',
                    borderRadius: '12px',
                    background: 'rgba(6, 22, 25, 0.72)',
                    border: '1px solid rgba(136, 184, 186, 0.28)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '12px', fontWeight: '800', color: '#f0f7f7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Sparkles size={14} color="#88b8ba" />
                        <span>Live AI Sign Recognition</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIslAiEnabled((v) => !v)}
                        className="glass-btn"
                        style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '8px' }}
                      >
                        {islAiEnabled ? 'Pause AI' : 'Resume AI'}
                      </button>
                    </div>
                    <div style={{ fontSize: '11px', color: '#9ccfd0' }}>
                      Status:{' '}
                      <strong style={{ color: '#ffffff' }}>
                        {islAiStatus === 'active'
                          ? `Active (${islAiMode === 'custom' ? 'Interview Custom' : islAiMode === 'pretrained' ? 'Abs6187 28-Class' : 'Hybrid Custom + Pretrained'})`
                          : islAiStatus === 'loading'
                            ? 'Initializing MediaPipe & model...'
                            : islAiStatus === 'paused'
                              ? 'Paused'
                              : islAiStatus === 'error'
                                ? 'Camera/WASM unavailable (use manual signs below)'
                                : 'Waiting for camera feed'}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {[
                        { id: 'hybrid', label: 'Hybrid' },
                        { id: 'custom', label: 'Custom Only' },
                        { id: 'pretrained', label: 'General 28' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setIslAiMode(m.id)}
                          className={`glass-btn ${islAiMode === m.id ? 'glass-btn-primary' : ''}`}
                          style={{ padding: '4px 8px', fontSize: '10.5px', borderRadius: '7px' }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    {islLivePrediction && (
                      <div style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: 'rgba(20, 62, 66, 0.65)',
                        border: '1px solid rgba(136, 184, 186, 0.25)',
                        fontSize: '11.5px',
                        color: '#e2f4f4',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '8px'
                      }}>
                        <span>
                          Last: <strong>{islLivePrediction.sign}</strong>
                        </span>
                        <span style={{ color: '#9ccfd0' }}>
                          {islLivePrediction.confidence}% • {islLivePrediction.latencyMs}ms
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#f0f7f7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Hand size={15} color="#88b8ba" />
                      <span>ISL Sign Vocabulary Shortcuts</span>
                    </div>
                    <p style={{ fontSize: '12px', color: '#88a9ab', marginTop: '4px', lineHeight: '1.4' }}>
                      Perform gestures naturally on camera, or click a sign from the synced vocabulary:
                    </p>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                    {signClasses.map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSendSignPrediction(sc.label, sc.display_name)}
                        className="glass-btn glass-btn-primary"
                        style={{
                          padding: '10px 8px',
                          borderRadius: '10px',
                          fontSize: '12px',
                          fontWeight: '700',
                          textAlign: 'center'
                        }}
                      >
                        🤟 {sc.label}
                      </button>
                    ))}
                  </div>

                  <div style={{
                    marginTop: '10px',
                    padding: '12px',
                    borderRadius: '10px',
                    background: 'rgba(4, 18, 20, 0.65)',
                    border: '1px solid rgba(136, 184, 186, 0.2)',
                    fontSize: '11px',
                    color: '#88a9ab',
                    lineHeight: '1.5'
                  }}>
                    <strong style={{ color: '#c5e2e3' }}>Tip for Candidate:</strong> Center your upper torso and hands in the frame for optimal landmark tracking.
                  </div>
                </div>
              )}

              {/* TAB 3: INTERVIEWER-ONLY SPEECH TO CAPTION COMPOSER */}
              {activeTab === 'interviewer_speech' && isInterviewer && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#f0f7f7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Volume2 size={15} color="#88b8ba" />
                      <span>Bidirectional Speech &amp; Voice (Phase 8)</span>
                    </div>
                    <p style={{ fontSize: '12px', color: '#88a9ab', marginTop: '4px', lineHeight: '1.4' }}>
                      Your voice auto-streams live captions to the candidate, and candidate ISL signs can be spoken aloud via TTS:
                    </p>
                  </div>

                  {/* Phase 8 Auto-STT + TTS Status Card */}
                  <div style={{
                    padding: '12px',
                    borderRadius: '12px',
                    background: 'rgba(6, 22, 25, 0.72)',
                    border: '1px solid rgba(136, 184, 186, 0.28)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: '700', color: '#f0f7f7' }}>
                          Live Auto Speech-to-Caption
                        </div>
                        <div style={{ fontSize: '11px', color: '#9ccfd0' }}>
                          {!speechRecSupported
                            ? 'Browser STT unavailable — use text composer below'
                            : !micActive
                              ? 'Paused while microphone is muted'
                              : autoCaptionsEnabled
                                ? 'Streaming live mic speech to Candidate [CC]'
                                : 'Auto-captions paused'}
                        </div>
                      </div>
                      {speechRecSupported && (
                        <button
                          type="button"
                          onClick={() => setAutoCaptionsEnabled((v) => !v)}
                          className={`glass-btn ${autoCaptionsEnabled ? 'glass-btn-primary' : ''}`}
                          style={{ padding: '5px 10px', fontSize: '11px', borderRadius: '8px' }}
                        >
                          {autoCaptionsEnabled ? 'Live ON' : 'Paused'}
                        </button>
                      )}
                    </div>

                    <div style={{ height: '1px', background: 'rgba(136, 184, 186, 0.16)' }} />

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: '700', color: '#f0f7f7' }}>
                          Candidate Sign Voice Readout (TTS)
                        </div>
                        <div style={{ fontSize: '11px', color: '#9ccfd0' }}>
                          {!ttsSupported
                            ? 'Browser SpeechSynthesis unavailable'
                            : ttsSpeaking
                              ? 'Speaking translated sign aloud...'
                              : ttsEnabled
                                ? 'Auto-speaks incoming candidate ISL signs'
                                : 'Voice readout muted (captions only)'}
                        </div>
                      </div>
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => setTtsEnabled((v) => !v)}
                          className={`glass-btn ${ttsEnabled ? 'glass-btn-primary' : ''}`}
                          style={{ padding: '5px 10px', fontSize: '11px', borderRadius: '8px' }}
                        >
                          {ttsEnabled ? 'TTS ON' : 'TTS OFF'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Input Composer */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <textarea
                      rows={3}
                      value={speechInput}
                      onChange={(e) => setSpeechInput(e.target.value)}
                      placeholder="Type or speak question to candidate..."
                      className="glass-input"
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        fontSize: '13px',
                        resize: 'none'
                      }}
                    />
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={toggleSpeechRecognition}
                        className={`glass-btn ${isListeningSpeech ? 'glass-btn-primary' : ''}`}
                        title="Dictate question using your microphone"
                        style={{
                          flex: 1,
                          padding: '10px 14px',
                          borderRadius: '10px',
                          fontSize: '12px',
                          fontWeight: '700',
                          justifyContent: 'center',
                          background: isListeningSpeech ? 'rgba(239, 68, 68, 0.9)' : undefined,
                          borderColor: isListeningSpeech ? '#ef4444' : undefined
                        }}
                      >
                        <Mic size={14} color={isListeningSpeech ? '#ffffff' : '#88b8ba'} />
                        <span>{isListeningSpeech ? 'Listening...' : 'Voice Dictate'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={sending || !speechInput.trim()}
                        onClick={() => handleSendSpeechCaption()}
                        className="glass-btn glass-btn-primary"
                        style={{
                          flex: 1.4,
                          padding: '10px 16px',
                          borderRadius: '10px',
                          fontSize: '13px',
                          fontWeight: '700',
                          justifyContent: 'center'
                        }}
                      >
                        <Send size={14} />
                        <span>Broadcast Caption</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Interviewer Prompts */}
                  <div>
                    <div style={{ fontSize: '11px', color: '#88a9ab', textTransform: 'uppercase', fontWeight: '800', marginBottom: '8px' }}>
                      Quick Interview Questions
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => handleSendSpeechCaption('Please introduce yourself and your technical background.')}
                        className="glass-btn"
                        style={{ padding: '8px 12px', borderRadius: '8px', fontSize: '12px', textAlign: 'left', justifyContent: 'flex-start' }}
                      >
                        "Introduce yourself and background"
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendSpeechCaption('Can you explain your experience with machine learning and Python?')}
                        className="glass-btn"
                        style={{ padding: '8px 12px', borderRadius: '8px', fontSize: '12px', textAlign: 'left', justifyContent: 'flex-start' }}
                      >
                        "Experience with ML and Python"
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendSpeechCaption('Do you have any questions for our engineering team?')}
                        className="glass-btn"
                        style={{ padding: '8px 12px', borderRadius: '8px', fontSize: '12px', textAlign: 'left', justifyContent: 'flex-start' }}
                      >
                        "Any questions for our team?"
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: QUESTIONS BANK (Visible to both, interactive for interviewer) */}
              {activeTab === 'questions' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ fontSize: '11px', color: '#88a9ab', textTransform: 'uppercase', fontWeight: '800', letterSpacing: '0.04em' }}>
                    Assigned Question Bank ({questions.length})
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {questions.map((q, idx) => {
                      const isActive = idx === currentQuestionIndex;
                      const text = q.custom_prompt || q.question?.question_text || `Question ${idx + 1}`;
                      return (
                        <div
                          key={idx}
                          onClick={() => isInterviewer && handleSelectQuestion(idx)}
                          style={{
                            padding: '12px 14px',
                            borderRadius: '10px',
                            background: isActive ? 'rgba(29, 86, 91, 0.65)' : 'rgba(7, 27, 30, 0.7)',
                            border: `1px solid ${isActive ? '#88b8ba' : 'rgba(136, 184, 186, 0.2)'}`,
                            cursor: isInterviewer ? 'pointer' : 'default',
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ fontSize: '11px', color: isActive ? '#c5e2e3' : '#88a9ab', fontWeight: '800', marginBottom: '4px' }}>
                            Question {idx + 1} {isActive && '• Active'}
                          </div>
                          <div style={{ fontSize: '13px', color: '#f0f7f7', fontWeight: '600' }}>
                            {text}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          5. GOOGLE MEET / MS TEAMS FLOATING BOTTOM CONTROL DOCK
      ───────────────────────────────────────────────────────────── */}
      <footer style={{
        position: 'fixed',
        bottom: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        maxWidth: 'calc(100vw - 24px)',
        gap: '10px',
        background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, rgba(5, 22, 25, 0.56) 100%)',
        backdropFilter: 'blur(26px) saturate(175%)',
        WebkitBackdropFilter: 'blur(26px) saturate(175%)',
        border: '1px solid rgba(255, 255, 255, 0.22)',
        padding: '10px 18px',
        borderRadius: '40px',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 20px 50px rgba(0, 0, 0, 0.58)'
      }}>
        {/* Mic Toggle Button with Real-Time VU Indicator */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleToggleMic}
            title={micActive ? 'Turn off microphone' : 'Turn on microphone'}
            className="glass-btn"
            style={{
              width: '46px',
              height: '46px',
              padding: 0,
              borderRadius: '50%',
              borderColor: !micActive ? 'rgba(248, 113, 113, 0.75)' : localVolume > 15 ? 'rgba(136, 184, 186, 0.8)' : undefined,
              background: !micActive
                ? 'rgba(220, 38, 38, 0.75)'
                : localVolume > 15
                  ? 'rgba(29, 86, 91, 0.85)'
                  : undefined,
              justifyContent: 'center',
              boxShadow: undefined
            }}
          >
            {micActive ? <Mic size={20} /> : <MicOff size={20} />}
          </button>
          {micActive && (
            <div style={{
              position: 'absolute',
              top: '-6px',
              right: '-3px',
              display: 'flex',
              alignItems: 'flex-end',
              gap: '1.5px',
              background: 'rgba(5, 20, 23, 0.95)',
              borderRadius: '6px',
              padding: '2px 4px',
              border: '1px solid rgba(136, 184, 186, 0.3)'
            }}>
              <span style={{
                width: '2px',
                height: `${Math.max(3, Math.min(9, (localVolume / 100) * 9))}px`,
                background: '#10b981',
                borderRadius: '1px',
                transition: 'height 0.08s ease'
              }} />
              <span style={{
                width: '2px',
                height: `${Math.max(3, Math.min(11, (localVolume / 100) * 11))}px`,
                background: '#10b981',
                borderRadius: '1px',
                transition: 'height 0.08s ease'
              }} />
              <span style={{
                width: '2px',
                height: `${Math.max(3, Math.min(13, (localVolume / 100) * 13))}px`,
                background: '#10b981',
                borderRadius: '1px',
                transition: 'height 0.08s ease'
              }} />
            </div>
          )}
        </div>

        {/* Camera Toggle Button */}
        <button
          type="button"
          onClick={handleToggleCamera}
          title={cameraActive ? 'Turn off camera' : 'Turn on camera'}
          className="glass-btn"
          style={{
            width: '46px',
            height: '46px',
            padding: 0,
            borderRadius: '50%',
            borderColor: !cameraActive ? 'rgba(248, 113, 113, 0.75)' : undefined,
            background: !cameraActive ? 'rgba(220, 38, 38, 0.75)' : undefined,
            justifyContent: 'center'
          }}
        >
          {cameraActive ? <VideoIcon size={20} /> : <VideoOff size={20} />}
        </button>

        {/* Closed Captions [CC] Toggle */}
        <button
          type="button"
          onClick={() => setShowCaptions(!showCaptions)}
          title={showCaptions ? 'Hide Live Captions' : 'Show Live Captions'}
          className={`glass-btn ${showCaptions ? 'glass-btn-primary' : ''}`}
          style={{
            width: '46px',
            height: '46px',
            padding: 0,
            borderRadius: '50%',
            color: showCaptions ? '#ffffff' : '#9cc2c3',
            justifyContent: 'center'
          }}
        >
          <Subtitles size={20} />
        </button>

        {/* Separator */}
        <div style={{ width: '1px', height: '24px', background: 'rgba(255, 255, 255, 0.16)' }} />

        {/* Role-Specific Action Button on Dock */}
        {isCandidate ? (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
              setActiveTab('isl_tools');
            }}
            title="Open ISL Gestures Panel"
            className={`glass-btn ${activeTab === 'isl_tools' && sidebarOpen ? 'glass-btn-primary' : ''}`}
            style={{
              padding: '0 16px',
              height: '46px',
              borderRadius: '24px',
              fontSize: '13px',
              fontWeight: '700'
            }}
          >
            <Hand size={18} color="#9ccfd0" />
            <span>ISL Gestures</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(true);
                setActiveTab('interviewer_speech');
              }}
              title="Open Speech Caption Tool"
              className={`glass-btn ${activeTab === 'interviewer_speech' && sidebarOpen ? 'glass-btn-primary' : ''}`}
              style={{
                padding: '0 16px',
                height: '46px',
                borderRadius: '24px',
                fontSize: '13px',
                fontWeight: '700'
              }}
            >
              <Volume2 size={18} color="#9ccfd0" />
              <span>Speak / Caption</span>
            </button>

            {ttsSupported && (
              <button
                type="button"
                onClick={() => setTtsEnabled((v) => !v)}
                title={ttsEnabled ? 'Mute Candidate Sign Voice Readout (TTS)' : 'Enable Candidate Sign Voice Readout (TTS)'}
                className={`glass-btn ${ttsEnabled ? 'glass-btn-primary' : ''}`}
                style={{
                  width: '46px',
                  height: '46px',
                  padding: 0,
                  borderRadius: '50%',
                  color: ttsEnabled ? '#ffffff' : '#9cc2c3',
                  justifyContent: 'center'
                }}
              >
                {ttsEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
              </button>
            )}
          </>
        )}

        {/* Questions Button */}
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(true);
            setActiveTab('questions');
          }}
          title="Interview Questions"
          className={`glass-btn ${activeTab === 'questions' && sidebarOpen ? 'glass-btn-primary' : ''}`}
          style={{
            width: '46px',
            height: '46px',
            padding: 0,
            borderRadius: '50%',
            color: activeTab === 'questions' && sidebarOpen ? '#ffffff' : '#9cc2c3',
            justifyContent: 'center'
          }}
        >
          <HelpCircle size={20} />
        </button>

        {/* Transcripts / Chat Drawer Toggle */}
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(!sidebarOpen);
            if (!sidebarOpen) setActiveTab('transcript');
          }}
          title="Toggle Transcripts Panel"
          className={`glass-btn ${sidebarOpen && activeTab === 'transcript' ? 'glass-btn-primary' : ''}`}
          style={{
            width: '46px',
            height: '46px',
            padding: 0,
            borderRadius: '50%',
            color: sidebarOpen && activeTab === 'transcript' ? '#ffffff' : '#9cc2c3',
            justifyContent: 'center',
            position: 'relative'
          }}
        >
          <MessageSquare size={20} />
          {transcripts.length > 0 && (
            <span style={{
              position: 'absolute',
              top: '7px',
              right: '7px',
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#10b981',
              boxShadow: '0 0 8px rgba(16, 185, 129, 0.8)'
            }} />
          )}
        </button>

        {/* Separator */}
        <div style={{ width: '1px', height: '24px', background: 'rgba(255, 255, 255, 0.16)' }} />

        {/* End Call Button (Liquid-Glass Red Rounded Pill) */}
        <button
          type="button"
          onClick={handleEndInterviewClick}
          title="End Interview"
          className="glass-btn glass-btn-danger"
          style={{
            padding: '0 20px',
            height: '46px',
            borderRadius: '24px',
            fontSize: '13px',
            fontWeight: '800'
          }}
        >
          <PhoneOff size={18} />
          <span>Leave</span>
        </button>
      </footer>
    </div>
  );
}
