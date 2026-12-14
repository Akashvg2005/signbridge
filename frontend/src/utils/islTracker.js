/**
 * Browser-side MediaPipe Hand & Upper-Body Pose Extractor for Phase 7 ISL Recognition.
 * - Uses @mediapipe/tasks-vision running locally via /mediapipe/wasm + /mediapipe/models/*.task
 * - Produces 154-dim landmark vectors (Left Hand 63 + Right Hand 63 + Upper Pose 28)
 * - Captures paired 128x128 JPEG thumbnails for the two-stream transformer visual branch
 * - Applies local hand presence + motion energy gating to avoid idle false positives
 */

import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';

const UPPER_POSE_INDICES = [0, 11, 12, 13, 14, 15, 16]; // Nose, L/R Shoulders, Elbows, Wrists -> 7 * 4 = 28

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

let cachedVision = null;
let cachedHandLandmarker = null;
let cachedPoseLandmarker = null;
let initPromise = null;

export async function ensureMediaPipeLandmarkers() {
  if (cachedHandLandmarker) {
    return { handLandmarker: cachedHandLandmarker, poseLandmarker: cachedPoseLandmarker };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      cachedVision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      cachedHandLandmarker = await HandLandmarker.createFromOptions(cachedVision, {
        baseOptions: {
          modelAssetPath: '/mediapipe/models/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      }).catch(async () => {
        // Fallback to CPU delegate if WebGL delegate isn't available
        return HandLandmarker.createFromOptions(cachedVision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/hand_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      });

      cachedPoseLandmarker = await PoseLandmarker.createFromOptions(cachedVision, {
        baseOptions: {
          modelAssetPath: '/mediapipe/models/pose_landmarker_lite.task',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
      }).catch(() => null);

      return { handLandmarker: cachedHandLandmarker, poseLandmarker: cachedPoseLandmarker };
    } catch (err) {
      initPromise = null;
      throw err;
    }
  })();

  return initPromise;
}

/**
 * Flatten MediaPipe HandLandmarker + PoseLandmarker outputs into exact 154-dim vector:
 * [LeftHand 63 | RightHand 63 | UpperPose 28]
 */
export function buildLandmarkVector154(handResult, poseResult) {
  const vec = new Array(154).fill(0);

  if (handResult?.landmarks?.length) {
    handResult.landmarks.forEach((lmList, idx) => {
      const handednessLabel = handResult.handednesses?.[idx]?.[0]?.categoryName?.toLowerCase();
      // Left hand slots [0..62], Right hand slots [63..125]
      const offset = handednessLabel === 'right' ? 63 : (handednessLabel === 'left' ? 0 : (idx === 0 ? 0 : 63));
      for (let i = 0; i < Math.min(21, lmList.length); i += 1) {
        vec[offset + i * 3] = Number(lmList[i].x || 0);
        vec[offset + i * 3 + 1] = Number(lmList[i].y || 0);
        vec[offset + i * 3 + 2] = Number(lmList[i].z || 0);
      }
    });
  }

  if (poseResult?.landmarks?.[0]?.length) {
    const poseLms = poseResult.landmarks[0];
    UPPER_POSE_INDICES.forEach((poseIdx, slot) => {
      const lm = poseLms[poseIdx];
      if (!lm) return;
      const base = 126 + slot * 4;
      vec[base] = Number(lm.x || 0);
      vec[base + 1] = Number(lm.y || 0);
      vec[base + 2] = Number(lm.z || 0);
      vec[base + 3] = Number(lm.visibility ?? 1.0);
    });
  }

  return vec;
}

/**
 * Render subtle semi-transparent hand skeleton overlay on canvas (mirrored horizontally to match self preview).
 */
export function drawHandSkeletonOverlay(canvas, handResult) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!handResult?.landmarks?.length) return;

  ctx.save();
  // Mirror horizontally to align with CSS scaleX(-1) local preview video
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);

  handResult.landmarks.forEach((lmList) => {
    ctx.strokeStyle = 'rgba(156, 207, 208, 0.72)';
    ctx.lineWidth = 2;
    HAND_CONNECTIONS.forEach(([a, b]) => {
      const p1 = lmList[a];
      const p2 = lmList[b];
      if (!p1 || !p2) return;
      ctx.beginPath();
      ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
      ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
      ctx.stroke();
    });

    ctx.fillStyle = '#c5e2e3';
    lmList.forEach((pt) => {
      ctx.beginPath();
      ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 2.8, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  ctx.restore();
}

/**
 * Compute mean absolute frame-to-frame hand velocity over the last N vectors.
 */
export function computeHandMotionEnergy(buffer) {
  if (buffer.length < 4) return 0;
  let total = 0;
  let count = 0;
  const recent = buffer.slice(-16);
  for (let i = 1; i < recent.length; i += 1) {
    const prev = recent[i - 1];
    const curr = recent[i];
    // Compare first 126 hand dims
    for (let d = 0; d < 126; d += 1) {
      total += Math.abs(curr[d] - prev[d]);
      count += 1;
    }
  }
  return count > 0 ? total / count : 0;
}
