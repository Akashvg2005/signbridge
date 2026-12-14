"""
Custom Formal & Technical Interview ISL Sign Collector & Fast CPU Trainer.

Trains a lightweight PyTorch MLP classifier over torso- and wrist-normalized
MediaPipe temporal landmark features so candidates/admins can record 5-15 clips
per professional/technical sign and achieve 90%+ live recognition accuracy
within seconds on a standard laptop CPU.
"""

from __future__ import annotations

import json
import os
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

DEFAULT_CUSTOM_DIR = (
    Path(__file__).resolve().parents[2] / "models_cache" / "custom_interview"
)

RECOMMENDED_INTERVIEW_SIGNS: List[Dict[str, str]] = [
    # Formal Etiquette & Responses
    {
        "slug": "hello",
        "display_name": "Hello / Greeting",
        "category": "etiquette",
        "gesture_guide": "Raise open flat palm near your forehead/temple and sweep smoothly outward in a polite wave.",
    },
    {
        "slug": "good_morning",
        "display_name": "Good Morning",
        "category": "etiquette",
        "gesture_guide": "Touch chin gently with flat fingertips moving forward (Good), then raise forearm upward like sunrise.",
    },
    {
        "slug": "thank_you",
        "display_name": "Thank You",
        "category": "etiquette",
        "gesture_guide": "Place flat fingertips lightly on your chin and extend the open hand forward toward the camera.",
    },
    {
        "slug": "yes",
        "display_name": "Yes / Agree",
        "category": "etiquette",
        "gesture_guide": "Make a closed fist at chest height and nod the fist cleanly downward twice.",
    },
    {
        "slug": "no",
        "display_name": "No / Disagree",
        "category": "etiquette",
        "gesture_guide": "Hold index and middle fingers extended above your thumb, then snap them closed onto the thumb twice.",
    },
    {
        "slug": "please_repeat",
        "display_name": "Please Repeat Question",
        "category": "etiquette",
        "gesture_guide": "Hold one flat palm face-up; curve your other hand and arc it forward onto the flat palm.",
    },
    {
        "slug": "understood",
        "display_name": "Understood",
        "category": "etiquette",
        "gesture_guide": "Place index finger near your forehead/temple and flick it upward cleanly as you nod slightly.",
    },
    {
        "slug": "one_moment",
        "display_name": "One Moment Please",
        "category": "etiquette",
        "gesture_guide": "Raise a single index finger vertically at shoulder height and hold steady for a second.",
    },
    {
        "slug": "done",
        "display_name": "Finished / Done",
        "category": "etiquette",
        "gesture_guide": "Hold both open palms facing yourself at chest level, then flip both wrists cleanly outward.",
    },
    # Professional & Career
    {
        "slug": "experience",
        "display_name": "Work Experience",
        "category": "professional",
        "gesture_guide": "Make two closed fists palms-down and tap your active wrist twice over the back of your other wrist.",
    },
    {
        "slug": "teamwork",
        "display_name": "Teamwork / Collaboration",
        "category": "professional",
        "gesture_guide": "Extend both index fingers pointing toward each other and circle them smoothly together in front of your chest.",
    },
    {
        "slug": "education",
        "display_name": "Education / Degree",
        "category": "professional",
        "gesture_guide": "Hold open palms together like an opening book in front of your chest, opening both hands outward.",
    },
    {
        "slug": "problem_solving",
        "display_name": "Problem Solving",
        "category": "professional",
        "gesture_guide": "Interlock crooked index fingers briefly, pull apart smoothly, and open both palms upward.",
    },
    {
        "slug": "ready",
        "display_name": "Ready to Start",
        "category": "professional",
        "gesture_guide": "Hold both open palms facing forward at chest height and sweep both smoothly forward once.",
    },
    # Technical / Engineering
    {
        "slug": "project",
        "display_name": "Project / Build",
        "category": "technical",
        "gesture_guide": "Stack one flat palm horizontally on top of the other alternately twice, as if building layers.",
    },
    {
        "slug": "python",
        "display_name": "Python Programming",
        "category": "technical",
        "gesture_guide": "Curve two fingers (index + middle) and glide your hand forward in a smooth S-wave motion.",
    },
    {
        "slug": "database",
        "display_name": "Database / SQL",
        "category": "technical",
        "gesture_guide": "Hold left C-hand steady like a cylinder and stack right flat hand gently down over top of it.",
    },
    {
        "slug": "backend_api",
        "display_name": "Backend / API",
        "category": "technical",
        "gesture_guide": "Hold left flat hand steady and link right thumb-index ring cleanly behind/through left hand.",
    },
]


def _slugify(label: str) -> str:
    cleaned = "".join(
        ch if ch.isalnum() or ch in (" ", "_", "-") else " "
        for ch in label.strip().lower()
    )
    return "_".join(cleaned.replace("-", " ").split())


def _resample_frames(arr: np.ndarray, target_len: int = 30) -> np.ndarray:
    n = len(arr)
    if n == 0:
        raise ValueError("Empty landmark sequence")
    if n == target_len:
        return arr
    idx = np.linspace(0, n - 1, num=target_len).round().astype(int)
    return arr[idx]


def normalize_torso_and_hands(seq: np.ndarray) -> np.ndarray:
    """
    Make 154-dim MediaPipe landmarks invariant to camera distance and seat position:
    - [0..62]   Left hand: centered at left wrist (idx 0), scaled by wrist->middle_mcp span
    - [63..125] Right hand: centered at right wrist (idx 0), scaled by wrist->middle_mcp span
    - [126..153] Upper pose (7*4): x,y centered at shoulder midpoint & scaled by shoulder width
    """
    arr = np.array(seq, dtype=np.float32, copy=True)
    for t in range(arr.shape[0]):
        frame = arr[t]

        # Extract raw wrists before wrist-centering so torso-relative hand trajectory is preserved
        lh_raw = frame[0:63].reshape(21, 3)
        rh_raw = frame[63:126].reshape(21, 3)
        lh_wrist = lh_raw[0].copy() if np.any(np.abs(lh_raw) > 1e-6) else None
        rh_wrist = rh_raw[0].copy() if np.any(np.abs(rh_raw) > 1e-6) else None

        # Left hand [0..62]
        if lh_wrist is not None:
            rel = lh_raw - lh_wrist
            span = float(np.linalg.norm(rel[9, :2]))
            scale = span if span > 0.02 else 0.12
            frame[0:63] = (rel / scale).reshape(-1)

        # Right hand [63..125]
        if rh_wrist is not None:
            rel = rh_raw - rh_wrist
            span = float(np.linalg.norm(rel[9, :2]))
            scale = span if span > 0.02 else 0.12
            frame[63:126] = (rel / scale).reshape(-1)

        # Upper pose [126..153] -> 7 landmarks x (x, y, z, vis)
        # Slot 0: Nose(0), 1: L_Shoulder(11), 2: R_Shoulder(12), 5: L_Wrist(15), 6: R_Wrist(16)
        pose = frame[126:154].reshape(7, 4)
        if lh_wrist is not None:
            pose[5, :3] = lh_wrist
            pose[5, 3] = 1.0
        if rh_wrist is not None:
            pose[6, :3] = rh_wrist
            pose[6, 3] = 1.0

        l_sh = pose[1, :2]
        r_sh = pose[2, :2]
        if np.any(np.abs(l_sh) > 1e-6) and np.any(np.abs(r_sh) > 1e-6):
            mid = (l_sh + r_sh) * 0.5
            sh_w = float(np.linalg.norm(l_sh - r_sh))
            sh_scale = sh_w if sh_w > 0.04 else 0.25
            pose[:, 0] = (pose[:, 0] - mid[0]) / sh_scale
            pose[:, 1] = (pose[:, 1] - mid[1]) / sh_scale
            pose[:, 2] = pose[:, 2] / sh_scale
            frame[126:154] = pose.reshape(-1)

    return np.clip(arr, -6.0, 6.0)


def extract_temporal_feature_vector(landmarks: List[List[float]]) -> Tuple[np.ndarray, float]:
    """
    Convert variable-length [T, <=154] raw landmarks into a 926-dim temporal descriptor
    plus raw frame-to-frame hand motion energy.
    """
    arr = np.asarray(landmarks, dtype=np.float32)
    if arr.ndim != 2 or arr.shape[0] < 1:
        raise ValueError("landmarks must be a non-empty 2D sequence")

    if arr.shape[1] < 154:
        arr = np.pad(arr, ((0, 0), (0, 154 - arr.shape[1])), mode="constant")
    elif arr.shape[1] > 154:
        arr = arr[:, :154]

    resampled_raw = _resample_frames(arr, 30)
    if len(resampled_raw) > 1:
        motion_energy = float(np.mean(np.abs(np.diff(resampled_raw[:, :126], axis=0))))
    else:
        motion_energy = 0.0

    norm_seq = normalize_torso_and_hands(resampled_raw)

    # 3 temporal segments (10 frames each) capture start -> apex -> release trajectory
    seg1 = norm_seq[0:10].mean(axis=0)     # 154
    seg2 = norm_seq[10:20].mean(axis=0)    # 154
    seg3 = norm_seq[20:30].mean(axis=0)    # 154
    std_all = norm_seq.std(axis=0)         # 154
    net_delta = seg3 - seg1                # 154
    vel_abs = np.abs(np.diff(norm_seq, axis=0)).mean(axis=0)  # 154
    left_active = float(np.mean(np.any(np.abs(resampled_raw[:, 0:63]) > 1e-5, axis=1)))
    right_active = float(np.mean(np.any(np.abs(resampled_raw[:, 63:126]) > 1e-5, axis=1)))

    feat = np.concatenate(
        [
            seg1,
            seg2,
            seg3,
            std_all,
            net_delta,
            vel_abs,
            np.array([left_active, right_active], dtype=np.float32),
        ],
        axis=0,
    ).astype(np.float32)  # 926 dims

    return feat, motion_energy


class CustomLandmarkMLP(nn.Module):
    def __init__(self, input_dim: int = 926, num_classes: int = 2):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 256),
            nn.LayerNorm(256),
            nn.GELU(),
            nn.Dropout(0.25),
            nn.Linear(256, 128),
            nn.LayerNorm(128),
            nn.GELU(),
            nn.Dropout(0.15),
            nn.Linear(128, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class CustomInterviewSignService:
    """Manages sample storage, fast CPU training, and inference for custom interview signs."""

    MODEL_VERSION_TAG = "v3.0.0-custom-interview-isl"

    def __init__(self, base_dir: Optional[Path] = None):
        env_dir = os.environ.get("SIGNBRIDGE_CUSTOM_MODEL_DIR")
        self.base_dir = Path(env_dir) if env_dir else (base_dir or DEFAULT_CUSTOM_DIR)
        self.samples_dir = self.base_dir / "samples"
        self.weights_path = self.base_dir / "custom_classifier.pt"
        self.meta_path = self.base_dir / "custom_metadata.json"

        self._lock = threading.Lock()
        self._model: Optional[CustomLandmarkMLP] = None
        self._classes: List[str] = []
        self._display_map: Dict[str, str] = {}
        self._feat_mean: Optional[np.ndarray] = None
        self._feat_std: Optional[np.ndarray] = None
        self._train_metrics: Dict[str, Any] = {}
        self._loaded = False

        self._try_load_weights()

    def _try_load_weights(self) -> bool:
        if not self.weights_path.is_file() or not self.meta_path.is_file():
            self._loaded = False
            return False
        try:
            meta = json.loads(self.meta_path.read_text(encoding="utf-8"))
            classes = meta.get("classes", [])
            if len(classes) < 2:
                self._loaded = False
                return False

            ckpt = torch.load(str(self.weights_path), map_location="cpu", weights_only=True)
            model = CustomLandmarkMLP(
                input_dim=int(meta.get("input_dim", 926)),
                num_classes=len(classes),
            )
            model.load_state_dict(ckpt["model_state_dict"], strict=True)
            model.eval()

            self._model = model
            self._classes = classes
            self._display_map = meta.get("display_map", {})
            self._feat_mean = np.asarray(meta["feat_mean"], dtype=np.float32)
            self._feat_std = np.asarray(meta["feat_std"], dtype=np.float32)
            self._train_metrics = meta.get("metrics", {})
            self._loaded = True
            return True
        except Exception:
            self._loaded = False
            return False

    def save_sample(
        self,
        label: str,
        landmarks: List[List[float]],
        display_name: Optional[str] = None,
        category: str = "interview",
    ) -> Dict[str, Any]:
        slug = _slugify(label)
        if not slug:
            raise ValueError("Invalid sign label")
        if len(landmarks) < 8:
            raise ValueError("Sample clip must contain at least 8 frames")

        # Validate extraction right away
        _, motion_energy = extract_temporal_feature_vector(landmarks)

        self.samples_dir.mkdir(parents=True, exist_ok=True)
        sample_file = self.samples_dir / f"{slug}.json"
        if sample_file.is_file():
            data = json.loads(sample_file.read_text(encoding="utf-8"))
        else:
            default_rec = next((r for r in RECOMMENDED_INTERVIEW_SIGNS if r["slug"] == slug), None)
            data = {
                "slug": slug,
                "display_name": display_name or (default_rec["display_name"] if default_rec else label.strip()),
                "category": category or (default_rec["category"] if default_rec else "interview"),
                "clips": [],
            }

        if display_name:
            data["display_name"] = display_name.strip()

        # Store resampled 30x154 float sequences compactly rounded to 5 decimals
        arr = np.asarray(landmarks, dtype=np.float32)
        if arr.shape[1] < 154:
            arr = np.pad(arr, ((0, 0), (0, 154 - arr.shape[1])), mode="constant")
        elif arr.shape[1] > 154:
            arr = arr[:, :154]
        resampled = _resample_frames(arr, 30)
        clip_list = np.round(resampled, 5).tolist()

        data["clips"].append(
            {
                "recorded_at": datetime.now(timezone.utc).isoformat(),
                "frames": len(landmarks),
                "motion_energy": round(motion_energy, 6),
                "landmarks": clip_list,
            }
        )
        sample_file.write_text(json.dumps(data), encoding="utf-8")

        return {
            "slug": slug,
            "display_name": data["display_name"],
            "sample_count": len(data["clips"]),
            "motion_energy": round(motion_energy, 6),
        }

    def delete_samples(self, label: str) -> Dict[str, Any]:
        slug = _slugify(label)
        sample_file = self.samples_dir / f"{slug}.json"
        removed = False
        if sample_file.is_file():
            sample_file.unlink()
            removed = True
        return {"slug": slug, "removed": removed}

    def list_catalog(self) -> Dict[str, Any]:
        self.samples_dir.mkdir(parents=True, exist_ok=True)
        disk_samples: Dict[str, Dict[str, Any]] = {}
        for p in sorted(self.samples_dir.glob("*.json")):
            try:
                content = json.loads(p.read_text(encoding="utf-8"))
                slug = content.get("slug") or p.stem
                disk_samples[slug] = content
            except Exception:
                continue

        items: List[Dict[str, Any]] = []
        seen = set()

        for rec in RECOMMENDED_INTERVIEW_SIGNS:
            slug = rec["slug"]
            seen.add(slug)
            saved = disk_samples.get(slug)
            clips = saved.get("clips", []) if saved else []
            items.append(
                {
                    "slug": slug,
                    "display_name": (saved.get("display_name") if saved else None) or rec["display_name"],
                    "category": (saved.get("category") if saved else None) or rec["category"],
                    "gesture_guide": rec.get("gesture_guide", ""),
                    "sample_count": len(clips),
                    "in_trained_model": slug in self._classes,
                    "recommended": True,
                }
            )

        for slug, saved in disk_samples.items():
            if slug in seen:
                continue
            items.append(
                {
                    "slug": slug,
                    "display_name": saved.get("display_name") or slug.replace("_", " ").title(),
                    "category": saved.get("category") or "custom",
                    "sample_count": len(saved.get("clips", [])),
                    "in_trained_model": slug in self._classes,
                    "recommended": False,
                }
            )

        ready_to_train_classes = [i for i in items if i["sample_count"] >= 2]
        return {
            "version_tag": self.MODEL_VERSION_TAG,
            "model_loaded": self._loaded,
            "trained_classes": self._classes,
            "train_metrics": self._train_metrics,
            "ready_classes_count": len(ready_to_train_classes),
            "total_samples": sum(i["sample_count"] for i in items),
            "catalog": items,
        }

    def train(self, epochs: int = 130) -> Dict[str, Any]:
        """
        Train CustomLandmarkMLP on all custom interview signs having >= 2 recorded clips.
        Applies temporal shift & small Gaussian jitter augmentation for strong CPU generalization.
        """
        t0 = time.perf_counter()
        self.samples_dir.mkdir(parents=True, exist_ok=True)

        class_slugs: List[str] = []
        display_map: Dict[str, str] = {}
        X_list: List[np.ndarray] = []
        y_list: List[int] = []

        rng = np.random.default_rng(42)

        for p in sorted(self.samples_dir.glob("*.json")):
            data = json.loads(p.read_text(encoding="utf-8"))
            clips = data.get("clips", [])
            if len(clips) < 2:
                continue
            slug = data.get("slug") or p.stem
            cls_idx = len(class_slugs)
            class_slugs.append(slug)
            display_map[slug] = data.get("display_name") or slug.replace("_", " ").title()

            for clip in clips:
                raw_lms = np.asarray(clip["landmarks"], dtype=np.float32)
                feat, _ = extract_temporal_feature_vector(raw_lms)
                X_list.append(feat)
                y_list.append(cls_idx)

                # Augment 5x cleanly (jitter + slight temporal crop/stretch)
                for _ in range(5):
                    noise = rng.normal(0.0, 0.008, size=raw_lms.shape).astype(np.float32)
                    # Zero mask stays zero for absent hands
                    mask = (np.abs(raw_lms) > 1e-5).astype(np.float32)
                    aug_seq = raw_lms + noise * mask
                    shift = int(rng.integers(-2, 3))
                    if shift > 0 and len(aug_seq) > 6:
                        aug_seq = aug_seq[shift:]
                    elif shift < 0 and len(aug_seq) > 6:
                        aug_seq = aug_seq[:shift]
                    aug_feat, _ = extract_temporal_feature_vector(aug_seq)
                    X_list.append(aug_feat)
                    y_list.append(cls_idx)

        if len(class_slugs) < 2:
            raise ValueError(
                "Record at least 2 clips for at least 2 different signs before training."
            )

        X_arr = np.stack(X_list, axis=0)
        y_arr = np.asarray(y_list, dtype=np.int64)

        feat_mean = X_arr.mean(axis=0)
        feat_std = np.where(X_arr.std(axis=0) < 1e-5, 1.0, X_arr.std(axis=0))
        X_norm = np.clip((X_arr - feat_mean) / feat_std, -6.0, 6.0).astype(np.float32)

        X_tensor = torch.from_numpy(X_norm)
        y_tensor = torch.from_numpy(y_arr)

        model = CustomLandmarkMLP(input_dim=X_norm.shape[1], num_classes=len(class_slugs))
        optimizer = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-2)
        criterion = nn.CrossEntropyLoss()

        model.train()
        for _ in range(epochs):
            perm = torch.randperm(len(X_tensor))
            optimizer.zero_grad()
            logits = model(X_tensor[perm])
            loss = criterion(logits, y_tensor[perm])
            loss.backward()
            optimizer.step()

        model.eval()
        with torch.no_grad():
            preds = model(X_tensor).argmax(dim=-1)
            accuracy = float((preds == y_tensor).float().mean().item())

        self.base_dir.mkdir(parents=True, exist_ok=True)
        torch.save({"model_state_dict": model.state_dict()}, str(self.weights_path))

        train_time_ms = round((time.perf_counter() - t0) * 1000, 2)
        metrics = {
            "accuracy": round(accuracy, 4),
            "classes_count": len(class_slugs),
            "augmented_samples": len(X_norm),
            "train_time_ms": train_time_ms,
            "trained_at": datetime.now(timezone.utc).isoformat(),
        }

        meta = {
            "version_tag": self.MODEL_VERSION_TAG,
            "input_dim": int(X_norm.shape[1]),
            "classes": class_slugs,
            "display_map": display_map,
            "feat_mean": feat_mean.tolist(),
            "feat_std": feat_std.tolist(),
            "metrics": metrics,
        }
        self.meta_path.write_text(json.dumps(meta), encoding="utf-8")

        with self._lock:
            self._model = model
            self._classes = class_slugs
            self._display_map = display_map
            self._feat_mean = feat_mean
            self._feat_std = feat_std
            self._train_metrics = metrics
            self._loaded = True

        return {
            "trained": True,
            "version_tag": self.MODEL_VERSION_TAG,
            "classes": class_slugs,
            "display_map": display_map,
            **metrics,
        }

    def predict(
        self,
        landmarks: List[List[float]],
        confidence_threshold: float = 0.85,
        motion_threshold: float = 0.0025,
        bypass_motion_gate: bool = False,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        if not self._loaded or self._model is None:
            raise RuntimeError("Custom interview sign model is not trained yet.")

        feat, motion_energy = extract_temporal_feature_vector(landmarks)
        if not bypass_motion_gate and motion_energy < motion_threshold:
            return {
                "accepted": False,
                "reason": "idle_no_motion",
                "predicted_sign": None,
                "slug": None,
                "display_name": None,
                "group": "custom_interview",
                "confidence": 0.0,
                "group_confidence": 1.0,
                "motion_energy": round(motion_energy, 6),
                "used_visual_stream": False,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                "top_candidates": [],
                "model_version": self.MODEL_VERSION_TAG,
            }

        normed = np.clip((feat - self._feat_mean) / self._feat_std, -6.0, 6.0).astype(np.float32)
        with self._lock:
            x = torch.from_numpy(normed).unsqueeze(0)
            with torch.no_grad():
                logits = self._model(x)
                probs = F.softmax(logits, dim=-1).squeeze(0)

        candidates = []
        for idx, slug in enumerate(self._classes):
            prob = float(probs[idx].item())
            candidates.append(
                {
                    "raw_label": slug,
                    "slug": slug,
                    "display_name": self._display_map.get(slug, slug.replace("_", " ").title()),
                    "group": "custom_interview",
                    "confidence": round(prob, 4),
                    "routed_score": round(prob, 4),
                }
            )
        candidates.sort(key=lambda c: c["confidence"], reverse=True)
        top = candidates[0]
        conf = float(top["confidence"])
        accepted = conf >= confidence_threshold

        return {
            "accepted": accepted,
            "reason": "accepted" if accepted else "low_confidence",
            "predicted_sign": top["raw_label"],
            "slug": top["slug"],
            "display_name": top["display_name"],
            "group": "custom_interview",
            "confidence": round(conf, 4),
            "group_confidence": 1.0,
            "motion_energy": round(motion_energy, 6),
            "used_visual_stream": False,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            "top_candidates": candidates[:3],
            "model_version": self.MODEL_VERSION_TAG,
        }


_custom_service_instance: Optional[CustomInterviewSignService] = None


def get_custom_isl_service() -> CustomInterviewSignService:
    global _custom_service_instance
    if _custom_service_instance is None:
        _custom_service_instance = CustomInterviewSignService()
    return _custom_service_instance
