"""Receive a user-confirmed recording for speech recognition."""

from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel

from config import MAX_AUDIO_BYTES
from request_limits import RATE_LIMIT_RESPONSE
from services.groq_transcription import recognize_question
from services.voice_audio import normalize_voice_audio

router = APIRouter()


class TranscriptionResponse(BaseModel):
    success: Literal[True]
    text: str
    language: Literal["en", "te", "hi"]
    model: str
    provider: Literal["Groq"]


@router.post(
    "/assistant/transcribe",
    form_limits={"max_files": 1, "max_fields": 1},
    response_model=TranscriptionResponse,
    responses={
        400: {"description": "Malformed multipart request or corrupt audio."},
        408: {"description": "Audio upload timed out."},
        413: {"description": "File or request exceeds the upload limit."},
        415: {"description": "Unsupported audio format."},
        429: RATE_LIMIT_RESPONSE,
        502: {"description": "Transcription provider failed."},
        503: {"description": "Transcription is busy or currently unavailable."},
        504: {"description": "Transcription provider timed out."},
    },
)
async def transcribe(request: Request, file: UploadFile = File(...), language: str = Form(...)):
    try:
        if language not in {"en", "te", "hi"}:
            raise HTTPException(422, "Choose English, Telugu, or Hindi.")
        data = await file.read(MAX_AUDIO_BYTES + 1)
    finally:
        await file.close()

    wav = await request.state.transcription_job.run(normalize_voice_audio, data)
    state = request.app.state
    retry = state.transcription_budget.retry_after("demo", state.security_settings.transcription_daily_budget)
    if retry is not None:
        raise HTTPException(429, "The demo transcription budget has been reached.", headers={"Retry-After": str(retry)})
    return await recognize_question(wav, language)
