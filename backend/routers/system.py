"""Welcome, health, and crop catalog endpoints."""

from fastapi import APIRouter

from services import crop_inference, disease_inference

router = APIRouter()


@router.get("/")
def home():
    return {
        "project": "AI-Based Smart Crop Advisory",
        "message": "Welcome to our Smart Agriculture System!",
        "status": "Running Successfully"
    }


@router.get("/health")
def health():
    crop_ready = crop_inference.crop_model is not None
    return {
        "status": "ready" if crop_ready else "degraded",
        "crop_model": "loaded" if crop_ready else "unavailable",
        "disease_model": "loaded" if disease_inference.disease_model is not None else "not_loaded"
    }


@router.get("/crops")
def get_crops():
    return {
        "crops": crop_inference.get_crop_names()
    }
