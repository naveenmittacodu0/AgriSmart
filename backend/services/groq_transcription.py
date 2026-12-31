"""Speech recognition through Groq with safe public errors."""

import asyncio
from email.utils import parsedate_to_datetime
import logging
import re

from fastapi import HTTPException
from openai import APIConnectionError, APIError, APIStatusError, APITimeoutError, AsyncOpenAI

from config import get_groq_settings, get_groq_transcription_model

logger = logging.getLogger(__name__)
PROVIDER_TIMEOUT_SECONDS = 20


def retry_after_header(value):
    if not value or len(value) > 64 or not value.isascii() or not value.isprintable():
        return None
    if re.fullmatch(r"[0-9]{1,10}", value):
        return value
    try:
        if parsedate_to_datetime(value).tzinfo is not None:
            return value
    except (TypeError, ValueError, OverflowError):
        pass
    return None


async def recognize_question(wav, language):
    key, _ = get_groq_settings()
    if not key:
        raise HTTPException(503, "Transcription is unavailable. Check the server setup.")
    model = get_groq_transcription_model()
    try:
        async with asyncio.timeout(PROVIDER_TIMEOUT_SECONDS):
            async with AsyncOpenAI(
                api_key=key, base_url="https://api.groq.com/openai/v1",
                timeout=PROVIDER_TIMEOUT_SECONDS, max_retries=0,
            ) as client:
                result = await client.audio.transcriptions.create(
                    file=("recording.wav", wav, "audio/wav"),
                    model=model, language=language, response_format="verbose_json", temperature=0,
                )
    except (TimeoutError, APITimeoutError):
        logger.warning("transcription provider=Groq category=timeout")
        raise HTTPException(504, "Speech recognition timed out. Try again.") from None
    except APIStatusError as error:
        status = error.status_code
        logger.warning("transcription provider=Groq status=%s", status)
        if status == 429:
            delay = retry_after_header(error.response.headers.get("Retry-After"))
            raise HTTPException(
                429, "Speech recognition quota is temporarily unavailable.",
                headers={"Retry-After": delay} if delay else None,
            ) from None
        if status in (401, 403, 404):
            raise HTTPException(503, "Transcription is unavailable. Check the server setup.") from None
        raise HTTPException(502, "Speech recognition provider could not process the request.") from None
    except (APIConnectionError, APIError):
        logger.warning("transcription provider=Groq category=unavailable")
        raise HTTPException(502, "Speech recognition provider is unavailable.") from None

    text = getattr(result, "text", None)
    if not isinstance(text, str):
        raise HTTPException(502, "Speech recognition returned an invalid response.")
    text = text.strip()
    segments = getattr(result, "segments", None)
    no_speech = segments and all(
        isinstance(getattr(segment, "no_speech_prob", None), (int, float)) and segment.no_speech_prob >= 0.8
        for segment in segments
    )
    if no_speech or not any(char.isalpha() or char.isdigit() for char in text):
        raise HTTPException(422, "No clear speech recognized. Try a quieter place or type your question.")
    if len(text) > 2000:
        raise HTTPException(422, "Recognized question is too long. Record a shorter question.")
    return {"success": True, "text": text, "language": language, "model": model, "provider": "Groq"}
