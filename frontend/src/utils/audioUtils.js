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

/**
 * Continuous live Speech-To-Text recognizer separating interim live captions
 * from finalized committed sentences (Phase 8 Bidirectional Communication).
 */
export function createContinuousSpeechRecognizer({
  onInterim,
  onFinal,
  onError,
  onEnd,
  lang = 'en-US',
}) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const recognition = new SpeechRec();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = lang;

  recognition.onresult = (event) => {
    let interimText = '';
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const segment = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) {
        finalText += segment;
      } else {
        interimText += segment;
      }
    }

    if (interimText.trim() && onInterim) {
      onInterim(interimText.trim());
    }
    if (finalText.trim() && onFinal) {
      onFinal(finalText.trim());
    }
  };

  recognition.onerror = (event) => {
    if (event.error !== 'no-speech' && event.error !== 'aborted') {
      console.warn('Continuous SpeechRecognition error:', event.error);
    }
    if (onError) onError(event.error);
  };

  recognition.onend = () => {
    if (onEnd) onEnd();
  };

  return recognition;
}

/**
 * Check if browser Text-To-Speech (SpeechSynthesis) is available
 */
export function isSpeechSynthesisSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Speak translated Candidate ISL text aloud cleanly on the Interviewer's speaker.
 */
export function speakText(
  text,
  { rate = 1.02, pitch = 1.0, onStart, onEnd } = {}
) {
  if (!isSpeechSynthesisSupported() || !text || !text.trim()) {
    if (onEnd) onEnd();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.lang = 'en-US';

    const voices = synth.getVoices?.() || [];
    const preferredVoice =
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en-in')) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en-')) ||
      null;
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onstart = () => {
      if (onStart) onStart();
    };
    utterance.onend = () => {
      if (onEnd) onEnd();
    };
    utterance.onerror = () => {
      if (onEnd) onEnd();
    };

    // Prevent stale speech backlog if queue gets long
    if (synth.pending && synth.speaking) {
      synth.cancel();
    }
    synth.speak(utterance);
    return true;
  } catch (err) {
    console.warn('SpeechSynthesis playback error:', err);
    if (onEnd) onEnd();
    return false;
  }
}

export function stopSpeechSynthesis() {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {}
  }
}

