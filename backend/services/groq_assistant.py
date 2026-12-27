"""Groq chat completion, diagnostics, and provider failure handling."""

import logging
import re
from time import perf_counter

from fastapi import HTTPException
from openai import (
    APIConnectionError,
    APIError,
    APIStatusError,
    APITimeoutError,
    OpenAI,
    RateLimitError,
)

from config import get_groq_settings

logger = logging.getLogger(__name__)


def get_assistant_answer(question):
    api_key, model = get_groq_settings()
    if not api_key:
        raise HTTPException(status_code=503, detail="AI assistant is not configured. Set GROQ_API_KEY on the backend.")
    system_prompt = (
        "You are AgriSmart's agriculture information assistant. Answer in plain, concise language. "
        "Ask for missing context such as location, crop, growth stage, and soil test when necessary. "
        "Do not invent pesticide doses, fertilizer rates, diagnoses, or guarantee crop yields. "
        "For chemical use, severe crop loss, or high-risk decisions, direct farmers to product labels "
        "and local agricultural extension officers. Distinguish general information from location-specific advice."
    )
    started = perf_counter()
    client = None

    def log_provider_result(category, status_code="none", request_id=None, level="warning"):
        duration_ms = round((perf_counter() - started) * 1000)
        safe_request_id = request_id if isinstance(request_id, str) and re.fullmatch(r"[A-Za-z0-9._:-]{1,100}", request_id) else None
        log = getattr(logger, level)
        if safe_request_id:
            log("provider_request provider=Groq model=%s category=%s status_code=%s duration_ms=%s request_id=%s", model, category, status_code, duration_ms, safe_request_id)
        else:
            log("provider_request provider=Groq model=%s category=%s status_code=%s duration_ms=%s", model, category, status_code, duration_ms)

    try:
        client = OpenAI(api_key=api_key, base_url="https://api.groq.com/openai/v1", timeout=25.0, max_retries=0)
        completion = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": question},
            ],
            max_completion_tokens=500,
        )
        answer = (completion.choices[0].message.content or "").strip()
        if not answer:
            log_provider_result("empty_response")
            raise HTTPException(status_code=502, detail="The assistant returned an empty response. Try again later.")
        log_provider_result("success", status_code=200, level="info")
        return {"success": True, "answer": answer, "model": model, "provider": "Groq"}
    except HTTPException:
        raise
    except RateLimitError as error:
        log_provider_result("rate_limit", status_code=429, request_id=getattr(error, "request_id", None))
        raise HTTPException(status_code=503, detail="The assistant is temporarily rate-limited. Try again later.")
    except APITimeoutError:
        log_provider_result("timeout")
        raise HTTPException(status_code=502, detail="The assistant provider timed out. Try again later.")
    except APIConnectionError:
        log_provider_result("connection")
        raise HTTPException(status_code=502, detail="The assistant provider is unavailable. Try again later.")
    except APIStatusError as error:
        log_provider_result("provider_http_error", status_code=error.status_code, request_id=getattr(error, "request_id", None))
        raise HTTPException(status_code=502, detail="The assistant provider rejected the request. Check model configuration and try again.")
    except APIError as error:
        log_provider_result("provider_api_error", level="error")
        raise HTTPException(status_code=502, detail="The assistant could not get a response. Try again later.")
    except Exception as error:
        log_provider_result("unexpected", level="error")
        raise HTTPException(status_code=502, detail="The assistant could not get a response. Try again later.")
    finally:
        if client is not None:
            client.close()
