"""
Phase 7 ISL Recognition Service wrapping Abs6187/isl-models
(Hierarchical Two-Stream Transformer: Gating Router + Group 0/1/2 Classifiers).
"""

from __future__ import annotations

import base64
import io
import logging
import os
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from backend.app.ai.isl_transformer import (
    HierarchicalTwoStreamTransformer,
    load_isl_checkpoint,
)

logger = logging.getLogger(__name__)

# Project root -> backend/models_cache/isl_models
DEFAULT_MODEL_ROOT = (
    Path(__file__).resolve().parents[2] / "models_cache" / "isl_models" / "checkpoints"
)

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(1, 3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(1, 3, 1, 1)

# Clean human-readable display mapping for raw checkpoint class names
DISPLAY_LABEL_MAP: Dict[str, str] = {
    "How_Are_You_": "How Are You?",
    "Thank You": "Thank You",
    "Doctor": "Doctor",
    "Hospital": "Hospital",
    "I": "I / Me",
    "you": "You",
    "He": "He",
    "she": "She",
    "Happy": "Happy",
    "Home": "Home",
    "School": "School",
    "City": "City",
    "Market": "Market",
    "Park": "Park",
    "Monday": "Monday",
    "Night": "Night",
    "Heavy": "Heavy",
    "Black": "Black",
    "Yellow": "Yellow",
    "Child": "Child",
    "Father": "Father",
    "Girl": "Girl",
    "Dog": "Dog",
    "Hat": "Hat",
    "Dress": "Dress",
    "Shirt": "Shirt",
    "Shoe": "Shoe",
    "Street": "Street",
}


def format_display_sign(raw_label: str) -> str:
    cleaned = raw_label.strip()
    if cleaned in DISPLAY_LABEL_MAP:
        return DISPLAY_LABEL_MAP[cleaned]
    return cleaned.replace("_", " ").strip().title()


def normalize_slug(raw_label: str) -> str:
    return (
        raw_label.strip()
        .lower()
        .replace(" ", "_")
        .strip("_")
    )


class ISLRecognizerService:
    """Thread-safe lazy singleton hosting the 4 HierarchicalTwoStreamTransformer checkpoints."""

    MODEL_VERSION_TAG = "v2.0.0-abs6187-hierarchical"
    TARGET_FRAMES = 30
    IMAGE_SIZE = 128
    LANDMARK_DIMS = 154

    def __init__(self, checkpoints_dir: Optional[Path] = None):
        env_dir = os.environ.get("SIGNBRIDGE_ISL_MODEL_DIR")
        self.checkpoints_dir = Path(env_dir) if env_dir else (checkpoints_dir or DEFAULT_MODEL_ROOT)
        self._lock = threading.Lock()
        self._loaded = False
        self._load_error: Optional[str] = None
        self._device = "cpu"

        self.gating_model: Optional[HierarchicalTwoStreamTransformer] = None
        self.group_names: List[str] = []
        self.group_models: Dict[str, HierarchicalTwoStreamTransformer] = {}
        self.group_classes: Dict[str, List[str]] = {}
        self.group_metrics: Dict[str, Dict[str, Any]] = {}

    def checkpoints_available(self) -> bool:
        required = [
            self.checkpoints_dir / "gating_model" / "best_model.pth",
            self.checkpoints_dir / "group_0" / "best_model.pth",
            self.checkpoints_dir / "group_1" / "best_model.pth",
            self.checkpoints_dir / "group_2" / "best_model.pth",
        ]
        return all(p.is_file() for p in required)

    def ensure_loaded(self) -> bool:
        if self._loaded:
            return True
        with self._lock:
            if self._loaded:
                return True
            if not self.checkpoints_available():
                self._load_error = (
                    f"Pretrained checkpoints not found in '{self.checkpoints_dir}'."
                )
                return False

            try:
                t0 = time.perf_counter()
                gate_model, gate_classes, gate_meta = load_isl_checkpoint(
                    str(self.checkpoints_dir / "gating_model" / "best_model.pth"),
                    device=self._device,
                )
                self.gating_model = gate_model
                self.group_names = gate_classes
                self.group_metrics["gating_model"] = gate_meta

                for grp_name in ["group_0", "group_1", "group_2"]:
                    m, cls_names, meta = load_isl_checkpoint(
                        str(self.checkpoints_dir / grp_name / "best_model.pth"),
                        device=self._device,
                    )
                    # Store keyed case-insensitively / canonically matching Group_0 etc.
                    canonical = grp_name.lower()
                    self.group_models[canonical] = m
                    self.group_classes[canonical] = cls_names
                    self.group_metrics[canonical] = meta

                self._loaded = True
                self._load_error = None
                logger.info(
                    "Loaded Abs6187/isl-models (4 hierarchical checkpoints, %d classes) in %.1fms",
                    sum(len(v) for v in self.group_classes.values()),
                    (time.perf_counter() - t0) * 1000,
                )
                return True
            except Exception as exc:
                self._load_error = str(exc)
                logger.exception("Failed loading ISL checkpoints: %s", exc)
                return False

    def get_all_classes(self) -> List[Dict[str, str]]:
        if self._loaded:
            items = []
            for grp, names in self.group_classes.items():
                for raw in names:
                    items.append(
                        {
                            "raw_label": raw,
                            "slug": normalize_slug(raw),
                            "display_name": format_display_sign(raw),
                            "group": grp,
                        }
                    )
            return items

        # Static manifest from verified Abs6187 checkpoints before cold load
        static_groups = {
            "group_0": ["City", "Dog", "Hat", "He", "I", "Market", "Park", "School", "Shirt", "she"],
            "group_1": ["Black", "Child", "Doctor", "Dress", "Father", "Girl", "Happy", "Heavy", "Home", "you"],
            "group_2": ["Hospital", "How_Are_You_", "Monday", "Night", "Shoe", "Street", "Thank You", "Yellow"],
        }
        items = []
        for grp, names in static_groups.items():
            for raw in names:
                items.append(
                    {
                        "raw_label": raw,
                        "slug": normalize_slug(raw),
                        "display_name": format_display_sign(raw),
                        "group": grp,
                    }
                )
        return items

    def get_status(self) -> Dict[str, Any]:
        classes = self.get_all_classes()
        return {
            "version_tag": self.MODEL_VERSION_TAG,
            "checkpoints_available": self.checkpoints_available(),
            "loaded": self._loaded,
            "load_error": self._load_error,
            "device": self._device,
            "num_classes": len(classes),
            "target_frames": self.TARGET_FRAMES,
            "landmark_dims": self.LANDMARK_DIMS,
            "groups": {
                grp: [c for c in classes if c["group"] == grp]
                for grp in ["group_0", "group_1", "group_2"]
            },
        }

    def _resample_sequence(self, seq: np.ndarray, target_len: int = 30) -> np.ndarray:
        """Uniformly resample sequence along axis 0 to target_len frames."""
        n = len(seq)
        if n == 0:
            raise ValueError("Empty sequence provided")
        if n == target_len:
            return seq
        indices = np.linspace(0, n - 1, num=target_len).round().astype(int)
        return seq[indices]

    def _prepare_pose_tensor(
        self, landmarks: List[List[float]]
    ) -> Tuple[torch.Tensor, float]:
        """
        Convert raw landmark frames (T, <=154 or 154) into normalized (1, 30, 154) tensor
        plus computed frame-to-frame motion energy.
        """
        arr = np.asarray(landmarks, dtype=np.float32)
        if arr.ndim != 2 or arr.shape[0] < 1:
            raise ValueError("landmarks must be a non-empty 2D sequence of [T, D]")

        # Pad or slice feature dim cleanly to exact 154
        if arr.shape[1] < self.LANDMARK_DIMS:
            pad_w = self.LANDMARK_DIMS - arr.shape[1]
            arr = np.pad(arr, ((0, 0), (0, pad_w)), mode="constant")
        elif arr.shape[1] > self.LANDMARK_DIMS:
            arr = arr[:, : self.LANDMARK_DIMS]

        arr = self._resample_sequence(arr, self.TARGET_FRAMES)

        # Compute temporal motion energy before standardization
        if len(arr) > 1:
            diffs = np.abs(np.diff(arr, axis=0))
            motion_energy = float(np.mean(diffs))
        else:
            motion_energy = 0.0

        # Sequence Z-score standardization matching training preprocessing
        mean = np.mean(arr, axis=0, keepdims=True)
        std = np.std(arr, axis=0, keepdims=True)
        std = np.where(std < 1e-6, 1.0, std)
        normed = np.clip((arr - mean) / std, -5.0, 5.0)

        tensor = torch.from_numpy(normed).unsqueeze(0).to(self._device)
        return tensor, motion_energy

    def _decode_frame_b64(self, b64_str: str) -> np.ndarray:
        if "," in b64_str:
            b64_str = b64_str.split(",", 1)[1]
        raw_bytes = base64.b64decode(b64_str)
        img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
        img = img.resize((self.IMAGE_SIZE, self.IMAGE_SIZE), Image.Resampling.BILINEAR)
        arr = np.asarray(img, dtype=np.float32) / 255.0
        return np.transpose(arr, (2, 0, 1))  # (3, H, W)

    def _prepare_visual_tensor(
        self, frames_b64: Optional[List[str]]
    ) -> Tuple[torch.Tensor, bool]:
        if not frames_b64:
            # Neutral ImageNet-zero tensor when landmarks-only payload is provided
            neutral = torch.zeros(
                (1, self.TARGET_FRAMES, 3, self.IMAGE_SIZE, self.IMAGE_SIZE),
                dtype=torch.float32,
                device=self._device,
            )
            return neutral, False

        decoded: List[np.ndarray] = []
        for item in frames_b64:
            try:
                decoded.append(self._decode_frame_b64(item))
            except Exception:
                continue

        if not decoded:
            neutral = torch.zeros(
                (1, self.TARGET_FRAMES, 3, self.IMAGE_SIZE, self.IMAGE_SIZE),
                dtype=torch.float32,
                device=self._device,
            )
            return neutral, False

        stacked = np.stack(decoded, axis=0)  # (N, 3, 128, 128)
        resampled = self._resample_sequence(stacked, self.TARGET_FRAMES)
        normed = (resampled - IMAGENET_MEAN) / IMAGENET_STD
        tensor = torch.from_numpy(normed).unsqueeze(0).to(self._device)
        return tensor, True

    def predict(
        self,
        landmarks: List[List[float]],
        frames_b64: Optional[List[str]] = None,
        confidence_threshold: float = 0.85,
        motion_threshold: float = 0.0025,
        bypass_motion_gate: bool = False,
    ) -> Dict[str, Any]:
        """
        Execute hierarchical two-stream ISL prediction with motion & confidence safeguards.
        """
        t0 = time.perf_counter()

        if not self.ensure_loaded():
            raise RuntimeError(self._load_error or "ISL model is not loaded")

        pose_t, motion_energy = self._prepare_pose_tensor(landmarks)

        # Idle / resting hands safeguard
        if not bypass_motion_gate and motion_energy < motion_threshold:
            latency_ms = (time.perf_counter() - t0) * 1000
            return {
                "accepted": False,
                "reason": "idle_no_motion",
                "predicted_sign": None,
                "slug": None,
                "display_name": None,
                "group": None,
                "confidence": 0.0,
                "group_confidence": 0.0,
                "motion_energy": round(motion_energy, 6),
                "used_visual_stream": False,
                "latency_ms": round(latency_ms, 2),
                "top_candidates": [],
                "model_version": self.MODEL_VERSION_TAG,
            }

        frames_t, used_visual = self._prepare_visual_tensor(frames_b64)

        with torch.no_grad():
            gate_logits = self.gating_model(frames_t, pose_t)
            gate_probs = F.softmax(gate_logits, dim=-1).squeeze(0)  # (3,)

            # Pick top-1 group (and evaluate top-2 if gating confidence < 0.70)
            sorted_grp_indices = torch.argsort(gate_probs, descending=True).tolist()
            primary_idx = sorted_grp_indices[0]
            primary_grp_raw = self.group_names[primary_idx]
            primary_grp_key = primary_grp_raw.lower()
            primary_grp_prob = float(gate_probs[primary_idx].item())

            candidate_groups = [primary_grp_key]
            if primary_grp_prob < 0.70 and len(sorted_grp_indices) > 1:
                secondary_grp = self.group_names[sorted_grp_indices[1]].lower()
                candidate_groups.append(secondary_grp)

            all_candidates: List[Dict[str, Any]] = []
            for grp_key in candidate_groups:
                grp_idx = next(
                    (i for i, n in enumerate(self.group_names) if n.lower() == grp_key),
                    0,
                )
                grp_weight = float(gate_probs[grp_idx].item())
                grp_model = self.group_models[grp_key]
                grp_classes = self.group_classes[grp_key]

                logits = grp_model(frames_t, pose_t)
                probs = F.softmax(logits, dim=-1).squeeze(0)

                for cls_idx, cls_name in enumerate(grp_classes):
                    raw_prob = float(probs[cls_idx].item())
                    # Use direct within-group confidence when gating is strong;
                    # blend when top-2 routing is active.
                    score = raw_prob if len(candidate_groups) == 1 else raw_prob * (0.4 + 0.6 * grp_weight)
                    all_candidates.append(
                        {
                            "raw_label": cls_name,
                            "slug": normalize_slug(cls_name),
                            "display_name": format_display_sign(cls_name),
                            "group": grp_key,
                            "confidence": round(raw_prob, 4),
                            "routed_score": round(score, 4),
                        }
                    )

        all_candidates.sort(key=lambda c: c["routed_score"], reverse=True)
        top = all_candidates[0]
        confidence = float(top["confidence"])
        accepted = confidence >= confidence_threshold
        latency_ms = (time.perf_counter() - t0) * 1000

        return {
            "accepted": accepted,
            "reason": "accepted" if accepted else "low_confidence",
            "predicted_sign": top["raw_label"],
            "slug": top["slug"],
            "display_name": top["display_name"],
            "group": top["group"],
            "confidence": round(confidence, 4),
            "group_confidence": round(primary_grp_prob, 4),
            "motion_energy": round(motion_energy, 6),
            "used_visual_stream": used_visual,
            "latency_ms": round(latency_ms, 2),
            "top_candidates": all_candidates[:3],
            "model_version": self.MODEL_VERSION_TAG,
        }


_isl_service_instance: Optional[ISLRecognizerService] = None


def get_isl_service() -> ISLRecognizerService:
    global _isl_service_instance
    if _isl_service_instance is None:
        _isl_service_instance = ISLRecognizerService()
    return _isl_service_instance
