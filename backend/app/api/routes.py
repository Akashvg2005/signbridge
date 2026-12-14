from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import text

from backend.app.database import get_db
from backend.app.config import get_settings
from backend.app.models.sign_class import SignClass
from backend.app.models.model_version import ModelVersion
from backend.app.schemas.sign_class import SignClassResponse
from backend.app.seeds.seed_data import seed_database

# Sub-routers for Phase 3 CRUD & Phase 6 WebRTC Signaling
from backend.app.api.auth import router as auth_router
from backend.app.api.users import router as users_router, list_users
from backend.app.api.interviews import router as interviews_router, list_interviews
from backend.app.api.transcripts import router as transcripts_router
from backend.app.api.questions import router as questions_router
from backend.app.api.signaling import router as signaling_router
from backend.app.api.ai import router as ai_router

router = APIRouter()
settings = get_settings()

# Mount Phase 3 CRUD, Phase 6 WebRTC & Phase 7 AI sub-routers
router.include_router(auth_router)
router.include_router(users_router)
router.include_router(interviews_router)
router.include_router(transcripts_router)
router.include_router(questions_router)
router.include_router(signaling_router)
router.include_router(ai_router)


# --- System & Phase 1/2 Compatibility Endpoints ---

@router.get("/health", tags=["System"])
def get_health(db: Session = Depends(get_db)):
    """Health check endpoint verifying backend and database connectivity."""
    db_connected = False
    dialect_name = "unknown"
    try:
        result = db.execute(text("SELECT 1")).scalar()
        db_connected = (result == 1)
        dialect_name = db.bind.dialect.name
    except Exception:
        db_connected = False

    now_utc = datetime.now(timezone.utc)
    return {
        "status": "healthy" if db_connected else "degraded",
        "app_name": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "server_time": now_utc.isoformat(),
        "epoch_ms": int(now_utc.timestamp() * 1000),
        "database": {
            "connected": db_connected,
            "dialect": dialect_name,
        },
        "phase": "Phase 1-8 Complete (Setup, DB, CRUD, UI, Integration, WebRTC, ISL AI, Bidirectional Comms)",
        "message": "SignBridge Backend API is operational.",
    }


@router.get("/time", tags=["System"])
def get_server_time():
    """Return authoritative UTC server timestamp for synchronizing real-time interview clocks across devices."""
    now_utc = datetime.now(timezone.utc)
    return {
        "server_time": now_utc.isoformat(),
        "epoch_ms": int(now_utc.timestamp() * 1000),
    }


@router.get("/db/status", tags=["Database"])
def get_database_status(db: Session = Depends(get_db)):
    """Detailed database status returning record counts across all 11 MVP tables."""
    try:
        models_map = {
            "users": "SELECT count(*) FROM users",
            "candidates": "SELECT count(*) FROM candidates",
            "interviewers": "SELECT count(*) FROM interviewers",
            "interviews": "SELECT count(*) FROM interviews",
            "questions": "SELECT count(*) FROM questions",
            "interview_questions": "SELECT count(*) FROM interview_questions",
            "responses": "SELECT count(*) FROM responses",
            "transcripts": "SELECT count(*) FROM transcripts",
            "predictions": "SELECT count(*) FROM predictions",
            "sign_classes": "SELECT count(*) FROM sign_classes",
            "model_versions": "SELECT count(*) FROM model_versions",
        }
        counts = {}
        for table, query in models_map.items():
            try:
                cnt = db.execute(text(query)).scalar()
                counts[table] = cnt
            except Exception:
                counts[table] = "table not found"

        return {
            "database_url_dialect": db.bind.dialect.name,
            "all_mvp_tables_present": all(isinstance(v, int) for v in counts.values()),
            "table_record_counts": counts,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database inspection failed: {str(e)}",
        )


@router.post("/db/seed", tags=["Database"])
def seed_db_endpoint(db: Session = Depends(get_db)):
    """Seeds the database with initial MVP data fixtures."""
    try:
        counts = seed_database(db)
        return {
            "status": "success",
            "message": "Database successfully seeded with MVP test fixtures.",
            "counts": counts,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to seed database: {str(e)}",
        )


@router.get("/sign-classes", response_model=List[SignClassResponse], tags=["Sign Vocabulary"])
def list_sign_classes(category: Optional[str] = None, db: Session = Depends(get_db)):
    """List supported ISL sign classes."""
    query = db.query(SignClass).filter(SignClass.is_active == True)
    if category:
        query = query.filter(SignClass.category == category)
    return query.all()


@router.get("/model-versions", tags=["AI & Models"])
def list_model_versions(db: Session = Depends(get_db)):
    """List registered AI/ML model versions."""
    models = db.query(ModelVersion).all()
    return [
        {
            "id": m.id,
            "version_tag": m.version_tag,
            "model_type": m.model_type,
            "weights_path_or_url": m.weights_path_or_url,
            "accuracy_metrics": m.accuracy_metrics,
            "is_active": m.is_active,
            "deployed_at": m.deployed_at,
        }
        for m in models
    ]

__all__ = [
    "router",
    "get_health",
    "get_database_status",
    "seed_db_endpoint",
    "list_users",
    "list_interviews",
    "list_sign_classes",
    "list_model_versions",
]
