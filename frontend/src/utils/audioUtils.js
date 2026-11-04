/**
 * Audio Utilities for SignBridge:
 * - Speaker testing chime via Web Audio API (ensures user speaker/headphone hardware works)
 * - Real-time Microphone VU activity meter (AnalyserNode volume 0-100%)
 * - Web Speech API recognition helper for Speech-To-Text live captioning
 */

/**
 * Plays a pleasant 2-tone melodic chime (C5 523.25Hz -> G5 783.99Hz)
 * through the default speaker output device to verify speaker functionality.
 */
export function playSpeakerTestChime() {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        console.warn('AudioContext not supported in this browser.');
        resolve(false);
        return;
      }

      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // Tone 1: C5 (523.25 Hz)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now);
      gain1.gain.setValueAtTime(0.18, now);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.28);

      // Tone 2: G5 (783.99 Hz)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(783.99, now + 0.2);
      gain2.gain.setValueAtTime(0.22, now + 0.2);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.2);
      osc2.stop(now + 0.6);

      setTimeout(() => {
        if (ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
        resolve(true);
      }, 700);
    } catch (err) {
      console.error('Failed to play speaker test chime:', err);
      resolve(false);
    }
  });
}

/**
 * Attaches a Web Audio AnalyserNode to monitor stream volume levels (0 - 100%).
 * Calls onVolumeChange(volumePercent) on every animation frame.
 * Returns an unbind / cleanup function.
 */
export function createAudioLevelMeter(stream, onVolumeChange) {
  if (!stream) return () => {};

  const audioTracks = stream.getAudioTracks();
  if (audioTracks.length === 0) return () => {};

  let animationFrameId = null;
  let audioContext = null;

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return () => {};

    audioContext = new AudioCtx();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.4;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const poll = () => {
      // Check if track is muted or disabled
      const isEnabled = audioTracks.some((t) => t.enabled);
      if (!isEnabled) {
        onVolumeChange(0);
      } else {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        // Normalize 0-128 average into 0-100 percentage
        const level = Math.min(100, Math.round((avg / 96) * 100));
        onVolumeChange(level);
      }
      animationFrameId = requestAnimationFrame(poll);
    };

    poll();
  } catch (err) {
    console.warn('AudioLevelMeter setup failed:', err);
  }

  return () => {
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    if (audioContext && audioContext.state !== 'closed') {
      audioContext.close().catch(() => {});
    }
    onVolumeChange(0);
  };
}

/**
 * Check if the browser supports Speech Recognition
 */
export function isSpeechRecognitionSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Initialize Speech-To-Text Recognition
 */
export function createSpeechRecognizer({ onResult, onError, onEnd }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const recognition = new SpeechRec();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';

  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    if (transcript.trim()) {
      onResult(transcript.trim());
    }
  };

  recognition.onerror = (event) => {
    if (event.error !== 'no-speech') {
      console.warn('SpeechRecognition error:', event.error);
    }
    if (onError) onError(event.error);
  };

  recognition.onend = () => {
    if (onEnd) onEnd();
  };

  return recognition;
}
