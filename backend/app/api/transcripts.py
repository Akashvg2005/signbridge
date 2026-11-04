from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.interview import Interview
from backend.app.models.transcript import Transcript
from backend.app.models.user import User
from backend.app.schemas.transcript import (
    TranscriptCreate,
    TranscriptUpdate,
    TranscriptResponse,
)

router = APIRouter(tags=["Transcripts"])


@router.post("/transcripts", response_model=TranscriptResponse, status_code=status.HTTP_201_CREATED)
def create_transcript_entry(transcript_in: TranscriptCreate, db: Session = Depends(get_db)):
    """
    FR-09 & FR-10: Record a real-time transcript entry.
    Supports speech caption from interviewer or ISL translation from candidate.
    """
    interview = db.query(Interview).filter(Interview.id == transcript_in.interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{transcript_in.interview_id}' not found",
        )

    if transcript_in.speaker_id:
        user = db.query(User).filter(User.id == transcript_in.speaker_id).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"User with ID '{transcript_in.speaker_id}' not found",
            )

    entry = Transcript(
        interview_id=transcript_in.interview_id,
        speaker_role=transcript_in.speaker_role,
        speaker_id=transcript_in.speaker_id,
        message_type=transcript_in.message_type,
        content=transcript_in.content,
        confidence_score=transcript_in.confidence_score,
        timestamp=transcript_in.timestamp or datetime.now(timezone.utc),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@router.get("/interviews/{interview_id}/transcripts", response_model=List[TranscriptResponse])
def get_interview_transcripts(
    interview_id: str,
    speaker_role: Optional[str] = None,
    message_type: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    FR-09: Retrieve full timestamped chronological transcript log of an interview session.
    """
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{interview_id}' not found",
        )

    query = db.query(Transcript).filter(Transcript.interview_id == interview_id)
    if speaker_role:
        query = query.filter(Transcript.speaker_role == speaker_role)
    if message_type:
        query = query.filter(Transcript.message_type == message_type)

    return query.order_by(Transcript.timestamp.asc()).all()


@router.get("/transcripts/{transcript_id}", response_model=TranscriptResponse)
def get_transcript_by_id(transcript_id: str, db: Session = Depends(get_db)):
    """Retrieve a single transcript record by ID."""
    entry = db.query(Transcript).filter(Transcript.id == transcript_id).first()
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Transcript entry '{transcript_id}' not found",
        )
    return entry


@router.put("/transcripts/{transcript_id}", response_model=TranscriptResponse)
def update_transcript_entry(
    transcript_id: str,
    update_in: TranscriptUpdate,
    db: Session = Depends(get_db),
):
    """Update or correct a transcript entry content/confidence."""
    entry = db.query(Transcript).filter(Transcript.id == transcript_id).first()
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Transcript entry '{transcript_id}' not found",
        )

    for field, val in update_in.model_dump(exclude_unset=True).items():
        setattr(entry, field, val)

    db.commit()
    db.refresh(entry)
    return entry


@router.delete("/transcripts/{transcript_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transcript_entry(transcript_id: str, db: Session = Depends(get_db)):
    """Delete a specific transcript record."""
    entry = db.query(Transcript).filter(Transcript.id == transcript_id).first()
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Transcript entry '{transcript_id}' not found",
        )
    db.delete(entry)
    db.commit()
    return None

