"""Fertilizer, irrigation, yield reference, and assistant endpoints."""

import logging

from fastapi import APIRouter, HTTPException

from request_limits import RATE_LIMIT_RESPONSE
from schemas import AssistantInput, FertilizerInput, IrrigationInput
from services import yield_reference
from services.fertilizer_advisor import get_fertilizer_advice
from services.groq_assistant import get_assistant_answer
from services.irrigation_advisor import get_irrigation_advice

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/yield-crops")
def get_yield_crops():
    return yield_reference.get_yield_crops()


@router.get("/yield-reference")
def get_yield_reference(crop: str):
    return yield_reference.get_yield_reference(crop)


@router.post("/fertilizer-advice")
def fertilizer_advice(data: FertilizerInput):
    try:
        return get_fertilizer_advice(
            crop=data.crop,
            nitrogen=data.nitrogen,
            phosphorus=data.phosphorus,
            potassium=data.potassium,
            ph=data.ph
        )

    except Exception:
        logger.exception("Fertilizer advisory failed")
        raise HTTPException(status_code=500, detail="Fertilizer advisory failed.")


@router.post("/irrigation-advice")
def irrigation_advice(data: IrrigationInput):
    """Provide a preliminary screening based on user-entered conditions."""
    return get_irrigation_advice(
        crop=data.crop,
        temperature=data.temperature,
        humidity=data.humidity,
        rainfall_mm_7d=data.rainfall_mm_7d,
        soil_moisture=data.soil_moisture,
    )


@router.post("/assistant", responses={429: RATE_LIMIT_RESPONSE})
def assistant(data: AssistantInput):
    return get_assistant_answer(data.question)
