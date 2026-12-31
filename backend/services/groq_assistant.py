"""Groq chat completion, diagnostics, and provider failure handling."""

import logging
import re
from time import perf_counter
from unicodedata import name, normalize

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

COMPLETION_TOKEN_LIMIT = 1200
GPT_OSS_MODELS = {"openai/gpt-oss-20b", "openai/gpt-oss-120b"}
TRUNCATION_NOTICES = {
    "English": "The reply reached its length limit and may be incomplete. Ask for one part at a time before acting on this advice.",
    "Telugu": "జవాబు పొడవు పరిమితికి చేరింది. కొన్ని వివరాలు మిగిలి ఉండవచ్చు. ఈ సలహాను పాటించే ముందు ఒక్కో అంశం గురించి విడిగా అడగండి.",
    "Hindi": "जवाब लंबाई की सीमा तक पहुँच गया है और अधूरा हो सकता है। सलाह पर अमल करने से पहले एक बार में एक विषय पूछें।",
}
SAFE_FIELD_REPLIES = {
    "English": (
        "I can’t give a reliable field-specific recommendation from the information available.\n\n"
        "- Check the soil and affected plants, and note recent rain or watering before making changes.\n"
        "- What crop and growth stage are you working with? What have you observed in the soil or on the plants?\n\n"
        "For fertilizer or pesticide decisions, use your soil test, the applicable product label, or local agricultural advice."
    ),
    "Telugu": (
        "ఇప్పుడున్న వివరాలతో మీ పొలానికి సరైన సిఫార్సు చెప్పలేను.\n\n"
        "- మార్పులు చేసే ముందు నేలను, ప్రభావిత మొక్కలను పరిశీలించండి. ఇటీవల వర్షం పడిందా లేదా నీరు పెట్టారా అనేది గుర్తుంచుకోండి.\n"
        "- మీ పంట ఏమిటి? అది ఏ దశలో ఉంది? నేలలో లేదా మొక్కలపై ఏమి గమనించారు?\n\n"
        "ఎరువులు లేదా పురుగుమందుల గురించి నిర్ణయం తీసుకునే ముందు నేల పరీక్ష ఫలితాలు, ఉత్పత్తి లేబుల్ లేదా స్థానిక వ్యవసాయ సలహాను చూడండి."
    ),
    "Hindi": (
        "अभी मिली जानकारी से आपके खेत के लिए भरोसेमंद सिफारिश देना संभव नहीं है।\n\n"
        "- कोई बदलाव करने से पहले मिट्टी और प्रभावित पौधों को देखें। हाल की बारिश और सिंचाई को ध्यान में रखें।\n"
        "- आपकी फसल कौन-सी है और किस अवस्था में है? मिट्टी या पौधों में आपने क्या देखा?\n\n"
        "उर्वरक या कीटनाशक का फैसला मिट्टी की जाँच, लागू उत्पाद लेबल या स्थानीय कृषि सलाह के आधार पर लें।"
    ),
}
PRESCRIPTIVE_MEASUREMENT = re.compile(
    r"(?<!\d)\d[\d \t.,–—\-⁄/]*"
    r"(?:%|(?:mg|g|kg|ml|l|mm|cm|ft|oz|gram|grams|kilo|kilogram|kilograms|"
    r"inch|inches|litre|litres|liter|liters|cups?|buckets?|tonnes?|minutes?|hours?|days?|weeks?)\b"
    r"|किलो|ग्राम|लीटर|मिलीलीटर|सेमी|सेंटीमीटर|इंच|मिनट|घंट|दिन|सप्ताह|प्रतिशत"
    r"|కిలో|గ్రాము?|లీట|సెం|అంగుళ|నిమిష|గంట|రోజు|వారం|శాతం)", re.IGNORECASE,
)
LANGUAGE_SCRIPT = {"English": "LATIN", "Telugu": "TELUGU", "Hindi": "DEVANAGARI"}


def has_mixed_script(answer, language):
    if not language:
        return False
    native = LANGUAGE_SCRIPT[language]
    letter_scripts = [name(char, "UNKNOWN").split()[0] for char in answer if char.isalpha()]
    return bool(letter_scripts) and (
        any(script not in {native, "LATIN"} for script in letter_scripts)
        or letter_scripts.count(native) / len(letter_scripts) < 0.65
    )


def get_assistant_answer(question):
    api_key, model = get_groq_settings()
    if not api_key:
        raise HTTPException(status_code=503, detail="AI assistant is not configured. Set GROQ_API_KEY on the backend.")
    system_prompt = (
        "You are the AgriSmart AI Assistant. Focus on farming and use everyday words. "
        "Lead with the most useful recommendation or explanation. Unless asked for detail, use one short opening "
        "and at most two brief bullets, around 85 words in all. If the farmer asks for detail, use a few short sections "
        "and explain unfamiliar terms. Use paragraphs, short headings or lists instead of Markdown tables or HTML. "
        "Write the entire reply in the requested language. Use its usual script and avoid switching to another language. "
        "If the answer depends on missing information, offer a safe general check and ask one or two focused questions "
        "about the crop, soil, broad region or growth stage. Avoid requesting names or exact locations. "
        "Explain what is uncertain and what the farmer can observe next. Do not invent citations or claim to have "
        "verified guidance against documents. Never invent numeric application rates, pesticide doses, sampling depths, "
        "thresholds or watering intervals. If asked for a fertilizer or pesticide amount, explain how to get a "
        "soil-test or label-based recommendation and ask for the missing context. Do not provide an example amount. "
        "Treat symptoms and model predictions as clues rather than diagnoses. For chemical use, serious losses or "
        "uncertain diagnoses, point to applicable product labels and local agricultural extension. "
        "Include important precautions early, even in a short answer."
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
        reasoning_options = {"reasoning_effort": "low"} if model in GPT_OSS_MODELS else {}
        completion = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": question},
            ],
            max_completion_tokens=COMPLETION_TOKEN_LIMIT,
            **reasoning_options,
        )
        choice = completion.choices[0]
        answer = (choice.message.content or "").strip()
        if not answer:
            log_provider_result("empty_response")
            raise HTTPException(status_code=502, detail="The assistant returned an empty response. Try again later.")
        requested = re.match(r"Please answer in (English|Telugu|Hindi)\.\n\n", question)
        language = requested.group(1) if requested else None
        normalized = re.sub(r"https?://\S+", "", normalize("NFKC", answer), flags=re.IGNORECASE)
        category = "success"
        if PRESCRIPTIVE_MEASUREMENT.search(normalized) or has_mixed_script(normalized, language):
            answer = SAFE_FIELD_REPLIES[language or "English"]
            category = "guarded_response"
        if choice.finish_reason == "length":
            answer = f"{answer}\n\n{TRUNCATION_NOTICES[language or 'English']}"
            category = "guarded_completion_length" if category == "guarded_response" else "completion_length"
        log_provider_result(category, status_code=200, level="info" if category == "success" else "warning")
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
