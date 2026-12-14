"""
Phase 7 Real-Time ISL AI Inference API Endpoints.
"""

import json
from datetime import datetime, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.ai.custom_trainer import get_custom_isl_service
from backend.app.ai.service import format_display_sign, get_isl_service, normalize_slug
from backend.app.database import get_db
from backend.app.models.interview import Interview
from backend.app.models.model_version import ModelVersion
from backend.app.models.prediction import Prediction
from backend.app.models.sign_class import SignClass
from backend.app.models.transcript import Transcript

router = APIRouter(prefix="/ai", tags=["AI ISL Recognition (Phase 7)"])


class PredictISLRequest(BaseModel):
    interview_id: str
    speaker_id: Optional[str] = None
    landmarks: List[List[float]] = Field(..., min_length=1)
    frames_b64: Optional[List[str]] = None
    confidence_threshold: float = Field(default=0.85, ge=0.0, le=1.0)
    motion_threshold: float = Field(default=0.0025, ge=0.0, le=1.0)
    bypass_motion_gate: bool = False
    auto_create_transcript: bool = True
    mode: Literal["hybrid", "custom", "pretrained"] = "hybrid"


class CustomSampleRequest(BaseModel):
    label: str = Field(..., min_length=1, max_length=60)
    display_name: Optional[str] = Field(default=None, max_length=100)
    category: str = Field(default="interview", max_length=50)
    landmarks: List[List[float]] = Field(..., min_length=8)


class CustomTestRequest(BaseModel):
    landmarks: List[List[float]] = Field(..., min_length=1)
    confidence_threshold: float = Field(default=0.80, ge=0.0, le=1.0)
    motion_threshold: float = Field(default=0.0025, ge=0.0, le=1.0)
    bypass_motion_gate: bool = False


def ensure_isl_vocabulary_synced(db: Session) -> ModelVersion:
    """
    Ensure DB sign_classes and active model_versions include the loaded Abs6187/isl-models catalog.
    Preserves existing seeded classes without breaking prior tests.
    """
    service = get_isl_service()
    mv = (
        db.query(ModelVersion)
        .filter(ModelVersion.version_tag == service.MODEL_VERSION_TAG)
        .first()
    )
    if not mv:
        mv = ModelVersion(
            version_tag=service.MODEL_VERSION_TAG,
            model_type="hierarchical_two_stream_transformer",
            weights_path_or_url="https://huggingface.co/Abs6187/isl-models",
            accuracy_metrics=json.dumps(
                {
                    "gating_val_acc": 0.8601,
                    "group_0_val_acc": 0.8613,
                    "group_1_val_acc": 0.9822,
                    "group_2_val_acc": 0.9489,
                    "classes_count": 28,
                }
            ),
            is_active=True,
        )
        db.add(mv)

    for item in service.get_all_classes():
        slug = item["slug"]
        existing = db.query(SignClass).filter(SignClass.label == slug).first()
        if not existing:
            db.add(
                SignClass(
                    label=slug,
                    display_name=item["display_name"],
                    category=item["group"],
                    description=f"Abs6187/isl-models ({item['group']}) ISL sign",
                    is_active=True,
                )
            )
    db.commit()
    db.refresh(mv)
    return mv


@router.get("/status")
def get_ai_status():
    """Return status, vocabulary, and loaded state of the pretrained + custom ISL models."""
    pretrained = get_isl_service().get_status()
    custom_info = get_custom_isl_service().list_catalog()
    return {
        **pretrained,
        "custom_model": {
            "version_tag": custom_info["version_tag"],
            "model_loaded": custom_info["model_loaded"],
            "trained_classes": custom_info["trained_classes"],
            "train_metrics": custom_info["train_metrics"],
        },
    }


@router.get("/custom/catalog")
def get_custom_sign_catalog():
    """Return recommended formal/technical interview signs + recorded sample counts."""
    return get_custom_isl_service().list_catalog()


@router.post("/custom/sample")
def record_custom_sign_sample(payload: CustomSampleRequest):
    """Save a webcam-recorded landmark clip for a formal or technical interview sign."""
    try:
        return get_custom_isl_service().save_sample(
            label=payload.label,
            landmarks=payload.landmarks,
            display_name=payload.display_name,
            category=payload.category,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@router.delete("/custom/sample/{label}")
def clear_custom_sign_samples(label: str):
    """Delete recorded clips for a custom sign so it can be re-recorded cleanly."""
    return get_custom_isl_service().delete_samples(label)


@router.post("/custom/train")
def train_custom_interview_model(db: Session = Depends(get_db)):
    """
    Train the lightweight CPU landmark MLP over all collected interview signs (<2s),
    sync SignClass + ModelVersion rows into SQLite, and hot-reload for live calls.
    """
    custom_service = get_custom_isl_service()
    try:
        result = custom_service.train()
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    # Sync custom sign classes into SQLite
    catalog_info = custom_service.list_catalog()["catalog"]
    catalog_by_slug = {item["slug"]: item for item in catalog_info}
    for slug in result["classes"]:
        item = catalog_by_slug.get(slug, {})
        existing = db.query(SignClass).filter(SignClass.label == slug).first()
        display = result["display_map"].get(slug, item.get("display_name", slug))
        category = item.get("category", "interview")
        if not existing:
            db.add(
                SignClass(
                    label=slug,
                    display_name=display,
                    category=category,
                    description=f"Custom Interview Sign ({category})",
                    is_active=True,
                )
            )
        else:
            existing.display_name = display
            existing.is_active = True

    # Register/update custom model version row
    mv = (
        db.query(ModelVersion)
        .filter(ModelVersion.version_tag == custom_service.MODEL_VERSION_TAG)
        .first()
    )
    metrics_json = json.dumps(
        {
            "accuracy": result["accuracy"],
            "classes_count": result["classes_count"],
            "train_time_ms": result["train_time_ms"],
        }
    )
    if not mv:
        mv = ModelVersion(
            version_tag=custom_service.MODEL_VERSION_TAG,
            model_type="custom_interview_landmark_mlp",
            weights_path_or_url=str(custom_service.weights_path),
            accuracy_metrics=metrics_json,
            is_active=True,
        )
        db.add(mv)
    else:
        mv.accuracy_metrics = metrics_json
        mv.is_active = True

    db.commit()
    return result


@router.post("/custom/test")
def test_custom_interview_model(payload: CustomTestRequest):
    """Run live inference against the custom interview model inside Sign Studio without DB logging."""
    try:
        return get_custom_isl_service().predict(
            landmarks=payload.landmarks,
            confidence_threshold=payload.confidence_threshold,
            motion_threshold=payload.motion_threshold,
            bypass_motion_gate=payload.bypass_motion_gate,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))


@router.post("/warmup")
def warmup_ai_model(db: Session = Depends(get_db)):
    """Eagerly load pretrained checkpoints into memory and sync vocabulary into DB."""
    service = get_isl_service()
    loaded = service.ensure_loaded()
    mv = ensure_isl_vocabulary_synced(db)
    status_info = service.get_status()
    return {
        "warmed_up": loaded,
        "model_version": mv.version_tag,
        **status_info,
    }


@router.post("/predict")
def predict_isl_sign(payload: PredictISLRequest, db: Session = Depends(get_db)):
    """
    Run Phase 7 hierarchical ISL inference on a rolling MediaPipe landmark + frame window.
    Persists prediction telemetry (and transcript entry when confidence passes threshold).
    """
    interview = db.query(Interview).filter(Interview.id == payload.interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview '{payload.interview_id}' not found",
        )

    pretrained_service = get_isl_service()
    custom_service = get_custom_isl_service()
    result = None

    try:
        if payload.mode == "custom":
            result = custom_service.predict(
                landmarks=payload.landmarks,
                confidence_threshold=payload.confidence_threshold,
                motion_threshold=payload.motion_threshold,
                bypass_motion_gate=payload.bypass_motion_gate,
            )
        elif payload.mode == "pretrained":
            result = pretrained_service.predict(
                landmarks=payload.landmarks,
                frames_b64=payload.frames_b64,
                confidence_threshold=payload.confidence_threshold,
                motion_threshold=payload.motion_threshold,
                bypass_motion_gate=payload.bypass_motion_gate,
            )
        else:
            # Hybrid mode: prioritize fast trained Custom Interview Signs when ready
            custom_res = None
            if custom_service._loaded:
                custom_res = custom_service.predict(
                    landmarks=payload.landmarks,
                    confidence_threshold=payload.confidence_threshold,
                    motion_threshold=payload.motion_threshold,
                    bypass_motion_gate=payload.bypass_motion_gate,
                )
                if custom_res["reason"] == "idle_no_motion" or custom_res["accepted"]:
                    result = custom_res

            if result is None:
                if pretrained_service.checkpoints_available():
                    pre_res = pretrained_service.predict(
                        landmarks=payload.landmarks,
                        frames_b64=payload.frames_b64,
                        confidence_threshold=payload.confidence_threshold,
                        motion_threshold=payload.motion_threshold,
                        bypass_motion_gate=payload.bypass_motion_gate,
                    )
                    if custom_res and custom_res.get("confidence", 0) > pre_res.get("confidence", 0):
                        result = custom_res
                    else:
                        result = pre_res
                elif custom_res is not None:
                    result = custom_res
                else:
                    raise RuntimeError("No ISL models available")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    # Idle hands (no gesture motion): return cleanly without polluting DB predictions/transcripts
    if result["reason"] == "idle_no_motion":
        return {
            **result,
            "prediction_id": None,
            "transcript": None,
        }

    # Resolve matching SignClass row if available
    slug = result["slug"] or ""
    sign_class = db.query(SignClass).filter(SignClass.label == slug).first()
    if not sign_class and result["predicted_sign"]:
        sign_class = SignClass(
            label=normalize_slug(result["predicted_sign"]),
            display_name=result["display_name"] or format_display_sign(result["predicted_sign"]),
            category=result.get("group") or "isl_model",
            description="Auto-registered from Abs6187/isl-models",
            is_active=True,
        )
        db.add(sign_class)
        db.commit()
        db.refresh(sign_class)

    transcript_row = None
    transcript_dict = None
    if result["accepted"] and payload.auto_create_transcript:
        transcript_row = Transcript(
            interview_id=interview.id,
            speaker_role="candidate",
            speaker_id=payload.speaker_id,
            message_type="sign_prediction",
            content=result["display_name"] or result["predicted_sign"],
            confidence_score=result["confidence"],
            timestamp=datetime.now(timezone.utc),
        )
        db.add(transcript_row)
        db.commit()
        db.refresh(transcript_row)
        transcript_dict = {
            "id": transcript_row.id,
            "interview_id": transcript_row.interview_id,
            "speaker_role": transcript_row.speaker_role,
            "speaker_id": transcript_row.speaker_id,
            "message_type": transcript_row.message_type,
            "content": transcript_row.content,
            "confidence_score": transcript_row.confidence_score,
            "timestamp": transcript_row.timestamp.isoformat(),
        }

    pred_row = Prediction(
        interview_id=interview.id,
        transcript_id=transcript_row.id if transcript_row else None,
        sign_class_id=sign_class.id if sign_class else None,
        predicted_sign=result["display_name"] or result["predicted_sign"] or "unknown",
        confidence_score=result["confidence"],
        is_low_confidence=not result["accepted"],
        latency_ms=result["latency_ms"],
        raw_landmark_summary=json.dumps(
            {
                "frames": len(payload.landmarks),
                "group": result["group"],
                "group_confidence": result["group_confidence"],
                "motion_energy": result["motion_energy"],
                "used_visual_stream": result["used_visual_stream"],
            }
        ),
    )
    db.add(pred_row)
    db.commit()
    db.refresh(pred_row)

    return {
        **result,
        "prediction_id": pred_row.id,
        "transcript": transcript_dict,
    }
