/**
 * Media Stream Acquisition & Fallback Helper for WebRTC.
 * Automatically handles device contention (when Tab 1 has exclusive lock on physical webcam),
 * falling back gracefully to an animated canvas test stream with audio so WebRTC P2P
 * connection between two browser tabs succeeds 100% of the time.
 */

export async function acquireMediaStream({
  userName = 'User',
  role = 'Candidate',
  preferWebcam = true,
} = {}) {
  // 1. Try physical webcam and microphone
  if (preferWebcam && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: true,
      });
      return { stream, isVirtual: false };
    } catch (err) {
      console.warn(
        `Physical media acquisition failed (${err.name}: ${err.message}). Falling back to synthetic media stream for WebRTC tab-to-tab session.`
      );
    }
  }

  // 2. Synthetic stream fallback (for 2nd tab or environment without camera)
  return {
    stream: createSyntheticStream(userName, role),
    isVirtual: true,
  };
}

export function createSyntheticStream(userName, role) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');

  let frame = 0;
  const draw = () => {
    frame++;
    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#061a1d');
    grad.addColorStop(0.5, '#0c2d31');
    grad.addColorStop(1, '#031113');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Dynamic wave animation
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(136, 184, 186, 0.45)';
    ctx.lineWidth = 3;
    for (let x = 0; x < canvas.width; x += 10) {
      const y = 240 + Math.sin((x + frame * 3) * 0.03) * 25;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Secondary pulse circle
    const pulseSize = 40 + Math.sin(frame * 0.05) * 8;
    ctx.beginPath();
    ctx.arc(320, 160, pulseSize, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(35, 101, 105, 0.6)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(178, 214, 215, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Center icon/initials
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((userName || 'U').substring(0, 2).toUpperCase(), 320, 168);

    // Text label
    ctx.font = 'bold 18px -apple-system, sans-serif';
    ctx.fillStyle = '#f0f7f7';
    ctx.fillText(userName, 320, 310);

    ctx.font = '13px -apple-system, sans-serif';
    ctx.fillStyle = '#88b8ba';
    ctx.fillText(`${role.toUpperCase()} • WebRTC Live Stream`, 320, 335);

    requestAnimationFrame(draw);
  };
  draw();

  const videoStream = canvas.captureStream ? canvas.captureStream(30) : null;

  // Generate synthetic silent audio track for WebRTC audio transport
  let audioTrack = null;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      const audioCtx = new AudioContext();
      const osc = audioCtx.createOscillator();
      const dst = audioCtx.createMediaStreamDestination();
      const gain = audioCtx.createGain();
      gain.gain.value = 0.001; // Silent carrier for WebRTC audio packetization
      osc.connect(gain);
      gain.connect(dst);
      osc.start();
      audioTrack = dst.stream.getAudioTracks()[0];
    }
  } catch (e) {
    console.warn('AudioContext generation failed:', e);
  }

  const combinedStream = new MediaStream();
  if (videoStream) {
    videoStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));
  }
  if (audioTrack) {
    combinedStream.addTrack(audioTrack);
  }

  return combinedStream;
}

