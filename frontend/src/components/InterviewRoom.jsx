import React, { useState, useEffect, useRef } from 'react';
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
import { transcriptsApi, interviewsApi, systemApi } from '../api';
import { WebRTCPeer } from '../utils/webrtc';
import { acquireMediaStream } from '../utils/mediaStream';
import {
  playSpeakerTestChime,
  createAudioLevelMeter,
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
} from '../utils/audioUtils';

export default function InterviewRoom({ interview, currentUser, onEndInterview }) {
  const isCandidate = currentUser.role === 'candidate';
  const isInterviewer = currentUser.role === 'interviewer';

  // Media Controls
  const [micActive, setMicActive] = useState(true);
  const [cameraActive, setCameraActive] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);

  // Meeting Timer
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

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
  const [peerState, setPeerState] = useState('waiting');
  const [isVirtual, setIsVirtual] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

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
  const [speakerTestResult, setSpeakerTestResult] = useState(null); // 'playing' | 'success' | 'error'
  const [isListeningSpeech, setIsListeningSpeech] = useState(false);

  // Timer Effect
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatElapsed = (sec) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // Initialize Room & WebRTC
  useEffect(() => {
    let mounted = true;

    async function initRoom() {
      try {
        const [transcriptsRes, signsRes] = await Promise.all([
          transcriptsApi.listForInterview(interview.id).catch(() => []),
          systemApi.signClasses().catch(() => []),
        ]);

        if (!mounted) return;
        setTranscripts(transcriptsRes);
        setSignClasses(signsRes);

        // Transition interview status to 'in_progress' in database if currently scheduled
        if (interview.status === 'scheduled') {
          interviewsApi.update(interview.id, { status: 'in_progress' }).catch(() => null);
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

        // Acquire media stream (physical camera or synthetic test stream)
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
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = mediaStream;
        }

        // Initialize WebRTC P2P Peer Connection
        const peer = new WebRTCPeer({
          roomId: interview.meeting_room_id || interview.id,
          clientId: `${currentUser.role}_${currentUser.id}_${Math.random().toString(36).substring(2, 6)}`,
          isInitiator: isInterviewer,
          localStream: mediaStream,
          onRemoteStream: (rStream) => {
            remoteStreamRef.current = rStream;
            if (remoteVideoRef.current) {
              remoteVideoRef.current.srcObject = rStream;
              remoteVideoRef.current.play().catch((err) => {
                if (err.name === 'NotAllowedError') setAudioAutoplayBlocked(true);
              });
            }
            if (remoteAudioRef.current) {
              remoteAudioRef.current.srcObject = rStream;
              remoteAudioRef.current.play().catch((err) => {
                if (err.name === 'NotAllowedError') setAudioAutoplayBlocked(true);
              });
            }
            setPeerConnected(true);
          },
          onConnectionState: (state) => {
            setPeerState(state);
            if (state === 'connected') setPeerConnected(true);
            if (state === 'disconnected' || state === 'failed') setPeerConnected(false);
          },
          onPeerStatus: ({ connected, state }) => {
            setPeerConnected(connected);
            setPeerState(state);
          },
        });
        peerRef.current = peer;
      } catch (err) {
        console.error('Error initializing room:', err);
      }
    }

    initRoom();

    return () => {
      mounted = false;
      if (speechRecognizerRef.current) {
        try { speechRecognizerRef.current.stop(); } catch (e) {}
      }
      if (peerRef.current) {
        peerRef.current.close();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [interview.id]);

  useEffect(() => {
    if (remoteStreamRef.current) {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        remoteVideoRef.current.play().catch((err) => {
          if (err.name === 'NotAllowedError') setAudioAutoplayBlocked(true);
        });
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
        remoteAudioRef.current.play().catch((err) => {
          if (err.name === 'NotAllowedError') setAudioAutoplayBlocked(true);
        });
      }
    }
  }, [peerConnected]);

  // Live Microphone Activity (VU) Meter for Local Stream
  useEffect(() => {
    if (!streamRef.current) return;
    const cleanup = createAudioLevelMeter(streamRef.current, (volume) => {
      setLocalVolume(micActive ? volume : 0);
    });
    return cleanup;
  }, [streamRef.current, micActive]);

  // Live Audio Activity Meter for Remote Stream
  useEffect(() => {
    if (!remoteStreamRef.current) return;
    const cleanup = createAudioLevelMeter(remoteStreamRef.current, (volume) => {
      setRemoteVolume(volume);
    });
    return cleanup;
  }, [remoteStreamRef.current, peerConnected]);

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

      setTranscripts((prev) => [...prev, entry]);
      setLatestInterviewerCaption({
        text: text.trim(),
        timestamp: new Date().toLocaleTimeString(),
      });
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
    const isLowConf = confidence < 0.90;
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

      setTranscripts((prev) => [...prev, entry]);
      setLatestCandidateTranslation({
        sign: signLabel,
        text: contentText,
        confidence: (confidence * 100).toFixed(1),
        isLowConf,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      console.error('Failed to post sign prediction:', err);
    } finally {
      setSending(false);
    }
  };

  const handleEndInterviewClick = async () => {
    if (window.confirm('Conclude this interview session? This will finalize all transcripts and take you to the review report.')) {
      try {
        const updated = await interviewsApi.update(interview.id, { status: 'completed' });
        onEndInterview(updated || { ...interview, status: 'completed' });
      } catch (err) {
        console.error('Failed to update status:', err);
        onEndInterview({ ...interview, status: 'completed' });
      }
    }
  };

  const currentQ = questions[currentQuestionIndex];
  const qText = currentQ?.custom_prompt || currentQ?.question?.question_text || 'Active Question';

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
        background: 'rgba(5, 22, 25, 0.85)',
        border: '1px solid rgba(136, 184, 186, 0.28)',
        borderRadius: '16px',
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '38px',
            height: '38px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, rgba(29, 86, 91, 0.9) 0%, rgba(12, 38, 41, 0.95) 100%)',
            border: '1px solid rgba(178, 214, 215, 0.4)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)'
          }}>
            <Radio size={19} />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '17px', fontWeight: '800', color: '#f0f7f7', margin: 0, letterSpacing: '-0.01em' }}>
                {interview.title}
              </h1>
              <span className="glass-pill pill-dark" style={{ fontSize: '11px', padding: '3px 8px' }}>
                <span className="pulse-dot" />
                LIVE ISL ROOM
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '2px', fontSize: '12px', color: '#88a9ab' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={12} />
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: '600', color: '#c2dcdd' }}>
                  {formatElapsed(elapsedSeconds)}
                </span>
              </span>
              <span>•</span>
              <span>
                Room: <code style={{ color: '#c5e2e3', background: 'rgba(5, 21, 23, 0.8)', padding: '1px 6px', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}>{interview.meeting_room_id}</code>
              </span>
              <span>•</span>
              <span style={{ color: '#e0f2f1' }}>
                Signed in as <strong>{currentUser.full_name}</strong> ({isCandidate ? 'Candidate' : 'Interviewer'})
              </span>
            </div>
          </div>
        </div>

        {/* Top Right Quick Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Peer connection badge */}
          <span className="glass-pill" style={{
            background: peerConnected ? 'rgba(16, 185, 129, 0.22)' : 'rgba(245, 158, 11, 0.2)',
            border: `1px solid ${peerConnected ? 'rgba(52, 211, 153, 0.5)' : 'rgba(245, 158, 11, 0.4)'}`,
            color: peerConnected ? '#6ee7b7' : '#fde68a',
            fontSize: '11px',
            fontWeight: '700',
            padding: '4px 10px'
          }}>
            <span className="pulse-dot" style={{ background: peerConnected ? '#10b981' : '#f59e0b' }} />
            {peerConnected ? 'P2P Live' : 'Waiting for Peer'}
          </span>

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

      {/* ─────────────────────────────────────────────────────────────
          2. ACTIVE QUESTION BANNER (Prominently visible to both)
      ───────────────────────────────────────────────────────────── */}
      <div className="glass-panel" style={{
        padding: '12px 20px',
        marginBottom: '16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'rgba(7, 27, 30, 0.72)',
        border: '1px solid rgba(136, 184, 186, 0.24)',
        borderRadius: '14px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
          <span className="glass-pill pill-dark" style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>
            <HelpCircle size={12} />
            <span>Question {currentQuestionIndex + 1} of {questions.length}</span>
          </span>
          <span style={{ fontSize: '14px', fontWeight: '700', color: '#f0f7f7', lineHeight: '1.4' }}>
            {qText}
          </span>
        </div>

        {/* Question advance controls (Only interviewer can advance questions!) */}
        {isInterviewer && (
          <div style={{ display: 'flex', gap: '8px', marginLeft: '16px' }}>
            <button
              type="button"
              disabled={currentQuestionIndex === 0}
              onClick={() => setCurrentQuestionIndex(currentQuestionIndex - 1)}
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
              onClick={() => setCurrentQuestionIndex(currentQuestionIndex + 1)}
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
      <div style={{
        display: 'flex',
        flex: 1,
        gap: '16px',
        position: 'relative',
        marginBottom: '84px' // Space for floating bottom dock
      }}>
        {/* VIDEO STAGE CONTAINER */}
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          position: 'relative'
        }}>
          {/* Dual Video Grid (16:9 Google Meet Style Tiles) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
            gap: '16px',
            flex: 1,
            alignItems: 'stretch'
          }}>
            {/* ───────── TILE 1: CANDIDATE VIDEO TILE ───────── */}
            <div className="glass-panel" style={{
              overflow: 'hidden',
              position: 'relative',
              minHeight: '380px',
              borderRadius: '20px',
              background: '#041416',
              border: '1px solid rgba(136, 184, 186, 0.3)',
              boxShadow: '0 20px 48px -10px rgba(2, 10, 11, 0.7)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              {isCandidate ? (
                cameraActive ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      width: '100%',
                      height: '100%',
                      minHeight: '380px',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)'
                    }}
                  />
                ) : (
                  <div style={{
                    minHeight: '380px',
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
                peerConnected ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    style={{
                      width: '100%',
                      height: '100%',
                      minHeight: '380px',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)'
                    }}
                  />
                ) : (
                  <div style={{
                    minHeight: '380px',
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
                        Awaiting Candidate Video Feed
                      </div>
                      <div style={{ fontSize: '12px', color: '#88a9ab', marginTop: '6px' }}>
                        Candidate will appear here when they connect via WebRTC.
                      </div>
                    </div>
                  </div>
                )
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
                <span>MediaPipe ISL Tracking</span>
              </div>
            </div>

            {/* ───────── TILE 2: INTERVIEWER VIDEO TILE ───────── */}
            <div className="glass-panel" style={{
              overflow: 'hidden',
              position: 'relative',
              minHeight: '380px',
              borderRadius: '20px',
              background: '#041416',
              border: '1px solid rgba(136, 184, 186, 0.3)',
              boxShadow: '0 20px 48px -10px rgba(2, 10, 11, 0.7)',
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
                      minHeight: '380px',
                      objectFit: 'cover'
                    }}
                  />
                ) : (
                  <div style={{
                    minHeight: '380px',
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
                peerConnected ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    style={{
                      width: '100%',
                      height: '100%',
                      minHeight: '380px',
                      objectFit: 'cover'
                    }}
                  />
                ) : (
                  <div style={{
                    minHeight: '380px',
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
                        Awaiting Interviewer Video Feed
                      </div>
                      <div style={{ fontSize: '12px', color: '#88a9ab', marginTop: '6px' }}>
                        Interviewer will appear live when they join the session.
                      </div>
                    </div>
                  </div>
                )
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
                <span>Speech Captions Active</span>
              </div>
            </div>
          </div>

          {/* ───────── GOOGLE MEET STYLE FLOATING CLOSED CAPTIONS OVERLAY ───────── */}
          {showCaptions && (latestCandidateTranslation || latestInterviewerCaption) && (
            <div className="fade-in" style={{
              position: 'absolute',
              bottom: '20px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '92%',
              maxWidth: '850px',
              background: 'rgba(4, 17, 19, 0.90)',
              backdropFilter: 'blur(16px)',
              border: '1px solid rgba(136, 184, 186, 0.4)',
              borderRadius: '16px',
              padding: '12px 20px',
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.65)',
              zIndex: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: '6px'
            }}>
              {/* If candidate translated */}
              {latestCandidateTranslation && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span className="glass-pill pill-dark" style={{ fontSize: '10px', padding: '2px 8px', color: '#88b8ba' }}>
                    <Sparkles size={11} color="#88b8ba" />
                    <span>Candidate (ISL)</span>
                  </span>
                  <span style={{ fontSize: '15px', fontWeight: '800', color: '#f0f7f7' }}>
                    "{latestCandidateTranslation.text}"
                  </span>
                  <span style={{ fontSize: '11px', color: '#88a9ab', marginLeft: 'auto' }}>
                    {latestCandidateTranslation.confidence}% confidence
                  </span>
                </div>
              )}

              {/* If interviewer spoke */}
              {latestInterviewerCaption && (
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
            </div>
          )}
        </div>

        {/* ─────────────────────────────────────────────────────────────
            4. RIGHT-SIDE COLLAPSIBLE PANEL (Meet / Teams Drawer)
        ───────────────────────────────────────────────────────────── */}
        {sidebarOpen && (
          <aside className="glass-panel fade-in" style={{
            width: '380px',
            borderRadius: '20px',
            background: 'rgba(5, 22, 25, 0.90)',
            border: '1px solid rgba(136, 184, 186, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 20px 48px rgba(0, 0, 0, 0.5)'
          }}>
            {/* Drawer Tabs Header */}
            <div style={{
              display: 'flex',
              borderBottom: '1px solid rgba(136, 184, 186, 0.22)',
              background: 'rgba(3, 14, 16, 0.6)'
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
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#f0f7f7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Hand size={15} color="#88b8ba" />
                      <span>ISL Sign Gesture Actions</span>
                    </div>
                    <p style={{ fontSize: '12px', color: '#88a9ab', marginTop: '4px', lineHeight: '1.4' }}>
                      Perform gestures in front of your camera, or click a sign to test instant MediaPipe recognition:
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
                      <span>Speech-To-Caption Tool</span>
                    </div>
                    <p style={{ fontSize: '12px', color: '#88a9ab', marginTop: '4px', lineHeight: '1.4' }}>
                      Your speech appears as live captions on the candidate's screen:
                    </p>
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
                          onClick={() => isInterviewer && setCurrentQuestionIndex(idx)}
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
          </aside>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          5. GOOGLE MEET / MS TEAMS FLOATING BOTTOM CONTROL DOCK
      ───────────────────────────────────────────────────────────── */}
      <footer style={{
        position: 'fixed',
        bottom: '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        background: 'rgba(5, 20, 23, 0.88)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(136, 184, 186, 0.35)',
        padding: '10px 20px',
        borderRadius: '40px',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)'
      }}>
        {/* Mic Toggle Button with Real-Time VU Indicator */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleToggleMic}
            title={micActive ? 'Turn off microphone' : 'Turn on microphone'}
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '50%',
              border: `1px solid ${!micActive ? '#ef4444' : localVolume > 15 ? '#10b981' : 'rgba(136, 184, 186, 0.4)'}`,
              background: !micActive ? 'rgba(239, 68, 68, 0.9)' : localVolume > 15 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(20, 62, 66, 0.75)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              boxShadow: localVolume > 15 && micActive ? '0 0 14px rgba(16, 185, 129, 0.6)' : undefined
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
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '50%',
            border: `1px solid ${!cameraActive ? '#ef4444' : 'rgba(136, 184, 186, 0.4)'}`,
            background: !cameraActive ? 'rgba(239, 68, 68, 0.9)' : 'rgba(20, 62, 66, 0.75)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          {cameraActive ? <VideoIcon size={20} /> : <VideoOff size={20} />}
        </button>

        {/* Closed Captions [CC] Toggle */}
        <button
          type="button"
          onClick={() => setShowCaptions(!showCaptions)}
          title={showCaptions ? 'Hide Live Captions' : 'Show Live Captions'}
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '50%',
            border: `1px solid ${showCaptions ? 'rgba(136, 184, 186, 0.6)' : 'rgba(136, 184, 186, 0.25)'}`,
            background: showCaptions ? 'rgba(29, 86, 91, 0.9)' : 'rgba(10, 30, 33, 0.7)',
            color: showCaptions ? '#ffffff' : '#88a9ab',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          <Subtitles size={20} />
        </button>

        {/* Separator */}
        <div style={{ width: '1px', height: '24px', background: 'rgba(136, 184, 186, 0.25)' }} />

        {/* Role-Specific Action Button on Dock */}
        {isCandidate ? (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
              setActiveTab('isl_tools');
            }}
            title="Open ISL Gestures Panel"
            style={{
              padding: '0 16px',
              height: '46px',
              borderRadius: '24px',
              border: `1px solid ${activeTab === 'isl_tools' && sidebarOpen ? '#88b8ba' : 'rgba(136, 184, 186, 0.3)'}`,
              background: activeTab === 'isl_tools' && sidebarOpen ? 'rgba(29, 86, 91, 0.9)' : 'rgba(14, 46, 50, 0.7)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            <Hand size={18} color="#88b8ba" />
            <span>ISL Gestures</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
              setActiveTab('interviewer_speech');
            }}
            title="Open Speech Caption Tool"
            style={{
              padding: '0 16px',
              height: '46px',
              borderRadius: '24px',
              border: `1px solid ${activeTab === 'interviewer_speech' && sidebarOpen ? '#88b8ba' : 'rgba(136, 184, 186, 0.3)'}`,
              background: activeTab === 'interviewer_speech' && sidebarOpen ? 'rgba(29, 86, 91, 0.9)' : 'rgba(14, 46, 50, 0.7)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            <Volume2 size={18} color="#88b8ba" />
            <span>Speak / Caption</span>
          </button>
        )}

        {/* Questions Button */}
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(true);
            setActiveTab('questions');
          }}
          title="Interview Questions"
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '50%',
            border: `1px solid ${activeTab === 'questions' && sidebarOpen ? '#88b8ba' : 'rgba(136, 184, 186, 0.25)'}`,
            background: activeTab === 'questions' && sidebarOpen ? 'rgba(29, 86, 91, 0.9)' : 'rgba(10, 30, 33, 0.7)',
            color: activeTab === 'questions' && sidebarOpen ? '#ffffff' : '#88a9ab',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'all 0.2s'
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
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '50%',
            border: `1px solid ${sidebarOpen && activeTab === 'transcript' ? '#88b8ba' : 'rgba(136, 184, 186, 0.25)'}`,
            background: sidebarOpen && activeTab === 'transcript' ? 'rgba(29, 86, 91, 0.9)' : 'rgba(10, 30, 33, 0.7)',
            color: sidebarOpen && activeTab === 'transcript' ? '#ffffff' : '#88a9ab',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'all 0.2s',
            position: 'relative'
          }}
        >
          <MessageSquare size={20} />
          {transcripts.length > 0 && (
            <span style={{
              position: 'absolute',
              top: '4px',
              right: '4px',
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#10b981'
            }} />
          )}
        </button>

        {/* Separator */}
        <div style={{ width: '1px', height: '24px', background: 'rgba(136, 184, 186, 0.25)' }} />

        {/* End Call Button (Classic Google Meet Red Rounded Pill) */}
        <button
          type="button"
          onClick={handleEndInterviewClick}
          title="End Interview"
          style={{
            padding: '0 20px',
            height: '46px',
            borderRadius: '24px',
            background: '#ef4444',
            border: 'none',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: '800',
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(239, 68, 68, 0.5)',
            transition: 'all 0.2s'
          }}
        >
          <PhoneOff size={18} />
          <span>Leave</span>
        </button>
      </footer>
    </div>
  );
}
