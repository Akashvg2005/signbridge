import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Video,
  VideoOff,
  Check,
  Trash2,
  Plus,
  Play,
  Square,
  Cpu,
  ArrowLeft,
  Activity,
} from 'lucide-react';
import { aiApi } from '../api';
import {
  ensureMediaPipeLandmarkers,
  buildLandmarkVector154,
  drawHandSkeletonOverlay,
  computeHandMotionEnergy,
} from '../utils/islTracker';

export default function SignStudio({ onBackToDashboard }) {
  const [catalogData, setCatalogData] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState('hello');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Custom sign creation input
  const [customLabelInput, setCustomLabelInput] = useState('');
  const [customCategory, setCustomCategory] = useState('technical');

  // Webcam + MediaPipe state
  const [cameraReady, setCameraReady] = useState(false);
  const [mpReady, setMpReady] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [handsVisible, setHandsVisible] = useState(false);

  // Recording / Training / Live Test state
  const [recording, setRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [training, setTraining] = useState(false);
  const [liveTesting, setLiveTesting] = useState(false);
  const [liveTestResult, setLiveTestResult] = useState(null);
  const [statusBanner, setStatusBanner] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recordingFramesRef = useRef([]);
  const recordingTargetRef = useRef(null);
  const finalizeClipRef = useRef(null);
  const isRecordingRef = useRef(false);
  const liveTestRef = useRef(false);
  const testBufferRef = useRef([]);
  const testInFlightRef = useRef(false);
  const lastTestMsRef = useRef(0);

  useEffect(() => {
    liveTestRef.current = liveTesting;
  }, [liveTesting]);

  const loadCatalog = async () => {
    try {
      const data = await aiApi.customCatalog();
      setCatalogData(data);
    } catch (err) {
      console.error('Failed loading custom sign catalog:', err);
      setStatusBanner({
        type: 'error',
        text: `Could not reach Sign Studio API (${err.message || 'Backend offline'}). Restart the backend server if recently updated.`,
      });
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  // Initialize Webcam + MediaPipe skeleton loop
  useEffect(() => {
    let cancelled = false;
    let rafTimer = null;
    let lastTs = 0;

    async function setupCameraAndTracking() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera API unavailable in this browser context.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16 / 9 }, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);

        const mp = await ensureMediaPipeLandmarkers();
        if (cancelled || !mp?.handLandmarker) return;
        setMpReady(true);

        const loop = () => {
          if (cancelled) return;
          const vid = videoRef.current;
          if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
            const ts = Math.max(lastTs + 1, performance.now());
            lastTs = ts;
            try {
              const handRes = mp.handLandmarker.detectForVideo(vid, ts);
              const poseRes = mp.poseLandmarker ? mp.poseLandmarker.detectForVideo(vid, ts) : null;

              const hasHands = Boolean(handRes?.landmarks?.length);
              setHandsVisible(hasHands);

              if (canvasRef.current) {
                if (canvasRef.current.width !== vid.videoWidth) {
                  canvasRef.current.width = vid.videoWidth;
                  canvasRef.current.height = vid.videoHeight;
                }
                drawHandSkeletonOverlay(canvasRef.current, handRes);
              }

              const vec154 = buildLandmarkVector154(handRes, poseRes);

              // If currently recording a gesture clip
              if (isRecordingRef.current) {
                recordingFramesRef.current.push(vec154);
                const pct = Math.min(100, Math.round((recordingFramesRef.current.length / 28) * 100));
                setRecordProgress(pct);
                if (recordingFramesRef.current.length >= 28) {
                  isRecordingRef.current = false;
                  finalizeClipRef.current?.();
                }
              }

              // If live-testing trained custom model
              if (liveTestRef.current) {
                testBufferRef.current.push(vec154);
                if (testBufferRef.current.length > 30) testBufferRef.current.shift();
                const energy = computeHandMotionEnergy(testBufferRef.current);
                const now = Date.now();
                if (
                  hasHands &&
                  testBufferRef.current.length >= 18 &&
                  energy >= 0.003 &&
                  !testInFlightRef.current &&
                  now - lastTestMsRef.current >= 1200
                ) {
                  testInFlightRef.current = true;
                  lastTestMsRef.current = now;
                  aiApi
                    .customTest({
                      landmarks: testBufferRef.current.slice(-30),
                      confidence_threshold: 0.78,
                    })
                    .then((res) => {
                      if (!cancelled && res?.predicted_sign) {
                        setLiveTestResult(res);
                      }
                    })
                    .catch(() => {})
                    .finally(() => {
                      testInFlightRef.current = false;
                    });
                }
              }
            } catch (e) {}
          }
          if (!cancelled) rafTimer = setTimeout(loop, 80);
        };
        rafTimer = setTimeout(loop, 100);
      } catch (err) {
        if (!cancelled) setCameraError(err.message || 'Could not access webcam.');
      }
    }

    setupCameraAndTracking();

    return () => {
      cancelled = true;
      if (rafTimer) clearTimeout(rafTimer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const catalog = catalogData?.catalog || [];
  const selectedItem = catalog.find((c) => c.slug === selectedSlug) || {
    slug: selectedSlug,
    display_name: selectedSlug.replace(/_/g, ' '),
    category: customCategory,
    gesture_guide: 'Perform a clear, consistent 2-second hand gesture in front of your chest.',
    sample_count: 0,
  };

  const finalizeRecordedClip = async () => {
    const frames = recordingFramesRef.current.slice();
    const target = recordingTargetRef.current || selectedItem;
    setRecording(false);
    setRecordProgress(0);
    if (frames.length < 8) {
      setStatusBanner({ type: 'error', text: 'Recording too short — keep hands in view and try again.' });
      return;
    }

    try {
      const res = await aiApi.customSaveSample({
        label: target.slug,
        display_name: target.display_name,
        category: target.category || 'interview',
        landmarks: frames,
      });
      setStatusBanner({
        type: 'success',
        text: `Saved clip #${res.sample_count} for "${res.display_name}". Record 3–6 clips across at least 2 signs, then click Train.`,
      });
      await loadCatalog();
    } catch (err) {
      setStatusBanner({ type: 'error', text: err.message || 'Failed saving sample clip.' });
    }
  };

  finalizeClipRef.current = finalizeRecordedClip;

  const handleStartRecord = () => {
    if (!cameraReady || !mpReady) return;
    setLiveTesting(false);
    setStatusBanner(null);
    recordingTargetRef.current = {
      slug: selectedItem.slug,
      display_name: selectedItem.display_name,
      category: selectedItem.category || 'interview',
    };
    recordingFramesRef.current = [];
    setRecordProgress(0);
    setRecording(true);
    isRecordingRef.current = true;
  };

  const handleAddCustomSign = (e) => {
    e.preventDefault();
    const raw = customLabelInput.trim();
    if (!raw) return;
    const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!slug) return;

    setCatalogData((prev) => {
      if (!prev) return prev;
      if (prev.catalog.some((i) => i.slug === slug)) return prev;
      return {
        ...prev,
        catalog: [
          {
            slug,
            display_name: raw,
            category: customCategory,
            sample_count: 0,
            in_trained_model: false,
            recommended: false,
          },
          ...prev.catalog,
        ],
      };
    });
    setSelectedSlug(slug);
    setCustomLabelInput('');
  };

  const handleClearSamples = async (slug) => {
    try {
      await aiApi.customClearSamples(slug);
      setStatusBanner({ type: 'info', text: `Cleared samples for "${slug}".` });
      await loadCatalog();
    } catch (err) {
      setStatusBanner({ type: 'error', text: err.message });
    }
  };

  const handleTrainModel = async () => {
    const readyCount = catalogData?.ready_classes_count || 0;
    if (readyCount < 2) {
      setStatusBanner({
        type: 'error',
        text: `Need at least 2 different signs with 2+ clips each to train (currently ${readyCount} sign ready). Select another sign from the list on the right and record clips for it too!`,
      });
      return;
    }

    setTraining(true);
    setStatusBanner(null);
    try {
      const res = await aiApi.customTrain();
      setStatusBanner({
        type: 'success',
        text: `Trained ${res.classes_count} interview signs in ${res.train_time_ms}ms (${(res.accuracy * 100).toFixed(1)}% accuracy)! Live in all Interview Rooms now.`,
      });
      await loadCatalog();
    } catch (err) {
      setStatusBanner({ type: 'error', text: err.message || 'Training failed.' });
    } finally {
      setTraining(false);
    }
  };

  const filteredCatalog = catalog.filter((item) =>
    categoryFilter === 'all' ? true : item.category === categoryFilter
  );

  return (
    <div className="fade-in" style={{ maxWidth: '1220px', margin: '0 auto', padding: '0 16px' }}>
      {/* Header Banner */}
      <div
        className="glass-panel"
        style={{
          padding: '22px 28px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          background: 'linear-gradient(145deg, rgba(8, 30, 34, 0.84) 0%, rgba(4, 17, 20, 0.9) 100%)',
        }}
      >
        <div>
          <span className="glass-pill pill-dark" style={{ marginBottom: '8px' }}>
            <Cpu size={12} color="#9ccfd0" />
            <span>Formal &amp; Technical ISL Studio</span>
          </span>
          <h1 style={{ fontFamily: 'var(--font-brand)', fontSize: '25px', fontWeight: '900', color: '#ffffff', margin: '4px 0' }}>
            Custom Interview Sign Trainer
          </h1>
          <p style={{ fontSize: '13px', color: '#c5e2e3', margin: 0 }}>
            Record 3–6 quick webcam clips for professional &amp; technical signs (`Experience`, `Python`, `Project`, `Yes`, `Please Repeat`) and train on CPU in under 2 seconds.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleTrainModel}
            disabled={training}
            className="glass-btn glass-btn-primary"
            style={{
              padding: '11px 18px',
              fontSize: '13px',
            }}
          >
            <Sparkles size={15} />
            <span>{training ? 'Training CPU Model...' : `Train Interview Model (${catalogData?.ready_classes_count || 0} signs ready)`}</span>
          </button>

          <button
            type="button"
            onClick={onBackToDashboard}
            className="glass-btn"
            style={{ padding: '11px 15px', fontSize: '13px' }}
          >
            <ArrowLeft size={14} />
            <span>Dashboard</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          className="fade-in"
          style={{
            marginBottom: '18px',
            padding: '12px 16px',
            borderRadius: '12px',
            background:
              statusBanner.type === 'error'
                ? 'rgba(85, 23, 30, 0.85)'
                : statusBanner.type === 'success'
                  ? 'rgba(12, 66, 52, 0.85)'
                  : 'rgba(14, 46, 50, 0.85)',
            border: `1px solid ${
              statusBanner.type === 'error'
                ? 'rgba(248, 113, 113, 0.5)'
                : statusBanner.type === 'success'
                  ? 'rgba(52, 211, 153, 0.5)'
                  : 'rgba(136, 184, 186, 0.4)'
            }`,
            color: '#f0f7f7',
            fontSize: '13px',
            fontWeight: '600',
          }}
        >
          {statusBanner.text}
        </div>
      )}

      {/* Two-Column Studio Workspace */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        {/* LEFT: Camera Collector & Live Model Test Pad */}
        <div
          className="glass-panel"
          style={{
            padding: '20px',
            background: 'rgba(5, 21, 24, 0.85)',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '11px', color: '#88a9ab', fontWeight: '800', textTransform: 'uppercase' }}>
                Recording Target
              </div>
              <div style={{ fontSize: '17px', fontWeight: '800', color: '#ffffff' }}>
                {selectedItem.display_name}{' '}
                <span style={{ fontSize: '12px', color: '#9ccfd0' }}>({selectedItem.sample_count} clips)</span>
              </div>
            </div>

            <span className="glass-pill pill-dark" style={{ fontSize: '10.5px' }}>
              <Activity size={12} color={handsVisible ? '#34d399' : '#9ccfd0'} />
              <span>{handsVisible ? 'Hands Tracked' : mpReady ? 'Show Hands' : 'Loading MediaPipe...'}</span>
            </span>
          </div>

          <div
            style={{
              position: 'relative',
              borderRadius: '18px',
              overflow: 'hidden',
              background: '#031113',
              border: recording
                ? '2px solid #34d399'
                : '1px solid rgba(168, 212, 214, 0.3)',
              aspectRatio: '16 / 10',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {cameraError ? (
              <div style={{ textAlign: 'center', padding: '24px', color: '#fca5a5', fontSize: '13px' }}>
                <VideoOff size={32} style={{ marginBottom: '8px' }} />
                <div>{cameraError}</div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: 'scaleX(-1)',
                  }}
                />
                <canvas
                  ref={canvasRef}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    pointerEvents: 'none',
                  }}
                />
              </>
            )}

            {recording && (
              <div
                style={{
                  position: 'absolute',
                  bottom: '12px',
                  left: '12px',
                  right: '12px',
                  background: 'rgba(4, 18, 20, 0.88)',
                  borderRadius: '10px',
                  padding: '8px 12px',
                  border: '1px solid rgba(52, 211, 153, 0.5)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', fontWeight: '700', color: '#a7f3d0', marginBottom: '5px' }}>
                  <span>Recording "{selectedItem.display_name}"... Perform gesture now</span>
                  <span>{recordProgress}%</span>
                </div>
                <div style={{ height: '5px', background: 'rgba(255,255,255,0.12)', borderRadius: '999px', overflow: 'hidden' }}>
                  <div style={{ width: `${recordProgress}%`, height: '100%', background: '#34d399', transition: 'width 0.08s linear' }} />
                </div>
              </div>
            )}
          </div>

          {/* Built-In How-To-Sign Gesture Coach Card */}
          <div
            style={{
              padding: '11px 14px',
              borderRadius: '12px',
              background: 'rgba(14, 46, 50, 0.72)',
              border: '1px solid rgba(136, 184, 186, 0.3)',
              fontSize: '12.5px',
              lineHeight: '1.45',
              color: '#e2f4f4',
            }}
          >
            <div style={{ fontSize: '10.5px', fontWeight: '800', color: '#9ccfd0', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
              How to Perform This Sign
            </div>
            <div>
              {selectedItem.gesture_guide || 'Perform a clear, repeatable 2-second hand gesture in front of your chest.'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleStartRecord}
              disabled={!cameraReady || !mpReady || recording}
              className="glass-btn glass-btn-primary"
              style={{ flex: 1, padding: '12px 16px', fontSize: '13px' }}
            >
              <Video size={16} />
              <span>{recording ? `Capturing (${recordProgress}%)...` : 'Record Gesture Clip (~2.5s)'}</span>
            </button>

            <button
              type="button"
              disabled={!catalogData?.model_loaded}
              onClick={() => {
                setLiveTestResult(null);
                testBufferRef.current = [];
                setLiveTesting((v) => !v);
              }}
              className={`glass-btn ${liveTesting ? 'glass-btn-primary' : ''}`}
              style={{
                padding: '12px 16px',
                fontSize: '13px',
                opacity: catalogData?.model_loaded ? 1 : 0.45,
              }}
            >
              {liveTesting ? <Square size={14} /> : <Play size={14} />}
              <span>{liveTesting ? 'Stop Live Test' : 'Test Trained Model'}</span>
            </button>
          </div>

          {liveTesting && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '12px',
                background: 'rgba(14, 46, 50, 0.72)',
                border: '1px solid rgba(136, 184, 186, 0.35)',
                fontSize: '13px',
              }}
            >
              {liveTestResult ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <span style={{ color: '#9ccfd0', fontSize: '11px', display: 'block' }}>Live Custom Model Prediction</span>
                    <strong style={{ color: '#ffffff', fontSize: '16px' }}>{liveTestResult.display_name}</strong>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: '800', color: liveTestResult.accepted ? '#34d399' : '#fbbf24' }}>
                      {(liveTestResult.confidence * 100).toFixed(1)}%
                    </div>
                    <div style={{ fontSize: '11px', color: '#88a9ab' }}>{liveTestResult.latency_ms}ms</div>
                  </div>
                </div>
              ) : (
                <span style={{ color: '#c5e2e3' }}>Perform one of your trained signs in front of the camera to verify live recognition...</span>
              )}
            </div>
          )}

          {catalogData?.model_loaded && catalogData.train_metrics?.accuracy !== undefined && (
            <div style={{ fontSize: '12px', color: '#9ccfd0', display: 'flex', justifyContent: 'space-between', paddingTop: '4px' }}>
              <span>Active Custom Model: <strong>{catalogData.trained_classes.length} signs</strong></span>
              <span>Fit Accuracy: <strong>{(catalogData.train_metrics.accuracy * 100).toFixed(1)}%</strong> ({catalogData.train_metrics.train_time_ms}ms)</span>
            </div>
          )}
        </div>

        {/* RIGHT: Formal & Technical Vocabulary Catalog */}
        <div
          className="glass-panel"
          style={{
            padding: '20px',
            background: 'rgba(5, 21, 24, 0.85)',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {/* Add Any Custom Technical / Job Sign */}
          <form onSubmit={handleAddCustomSign} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={customLabelInput}
              onChange={(e) => setCustomLabelInput(e.target.value)}
              placeholder="Add custom term (e.g. React, Docker, Microservices)"
              className="glass-input"
              style={{ flex: 1, minWidth: '180px', padding: '9px 12px', borderRadius: '10px', fontSize: '12.5px' }}
            />
            <select
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              className="glass-input"
              style={{ padding: '9px 10px', borderRadius: '10px', fontSize: '12px' }}
            >
              <option value="etiquette">Etiquette</option>
              <option value="professional">Professional</option>
              <option value="technical">Technical</option>
            </select>
            <button type="submit" className="glass-btn" style={{ padding: '9px 12px', fontSize: '12px' }}>
              <Plus size={14} />
              <span>Add</span>
            </button>
          </form>

          {/* Category Filters */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {['all', 'etiquette', 'professional', 'technical'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`glass-btn ${categoryFilter === cat ? 'glass-btn-primary' : ''}`}
                style={{ padding: '6px 12px', fontSize: '11.5px', borderRadius: '999px', textTransform: 'capitalize' }}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Vocabulary Grid */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '460px', overflowY: 'auto', paddingRight: '4px' }}>
            {filteredCatalog.map((item) => {
              const isSelected = item.slug === selectedSlug;
              const hasEnough = item.sample_count >= 2;
              return (
                <div
                  key={item.slug}
                  onClick={() => setSelectedSlug(item.slug)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '12px',
                    background: isSelected ? 'rgba(29, 86, 91, 0.72)' : 'rgba(4, 17, 19, 0.72)',
                    border: isSelected ? '1.5px solid rgba(197, 226, 227, 0.8)' : '1px solid rgba(136, 184, 186, 0.22)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    cursor: 'pointer',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: '800', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>{item.display_name}</span>
                      {item.in_trained_model && <Check size={13} color="#34d399" />}
                    </div>
                    <div style={{ fontSize: '11px', color: '#88a9ab', textTransform: 'capitalize' }}>
                      {item.category} • {item.slug}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      className="glass-pill pill-dark"
                      style={{
                        fontSize: '10.5px',
                        color: hasEnough ? '#a7f3d0' : '#c5e2e3',
                        borderColor: hasEnough ? 'rgba(52, 211, 153, 0.4)' : undefined,
                      }}
                    >
                      {item.sample_count} clips
                    </span>
                    {item.sample_count > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearSamples(item.slug);
                        }}
                        title="Clear recorded samples"
                        className="glass-btn"
                        style={{ padding: '5px 7px', borderRadius: '8px' }}
                      >
                        <Trash2 size={13} color="#fca5a5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Train Bar inside Vocabulary Column */}
          <div style={{
            paddingTop: '10px',
            borderTop: '1px solid rgba(136, 184, 186, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}>
            <span style={{ fontSize: '11.5px', color: '#9ccfd0' }}>
              {(catalogData?.ready_classes_count || 0) >= 2
                ? `${catalogData.ready_classes_count} signs ready (${catalogData.total_samples} clips)`
                : `Record 2+ clips for at least 2 signs (${catalogData?.ready_classes_count || 0}/2 ready)`}
            </span>
            <button
              type="button"
              onClick={handleTrainModel}
              disabled={training}
              className="glass-btn glass-btn-primary"
              style={{ padding: '10px 16px', fontSize: '12.5px' }}
            >
              <Sparkles size={14} />
              <span>{training ? 'Training...' : 'Train Model Now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
