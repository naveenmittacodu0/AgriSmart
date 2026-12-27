"""Crop recommendation and leaf upload endpoints."""

import logging
from contextlib import closing

from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from config import MAX_IMAGE_BYTES
from request_limits import BUSY_RESPONSE, RATE_LIMIT_RESPONSE
from schemas import CropInput
from services import crop_inference, disease_inference
from services.leaf_image import validate_leaf_image

logger = logging.getLogger(__name__)
router = APIRouter()


def _predict_upload(image_bytes, settings):
    with closing(validate_leaf_image(
        image_bytes,
        max_dimension=settings.image_max_dimension,
        max_pixels=settings.image_max_pixels,
    )) as image:
        return disease_inference.predict_disease(image)


@router.post("/recommend-crop")
def recommend_crop(data: CropInput):
    try:
        return crop_inference.predict_crop(data.model_dump())
    except Exception:
        logger.exception("Crop prediction failed")
        raise HTTPException(status_code=500, detail="Crop prediction failed.")


@router.post(
    "/detect-disease",
    form_limits={"max_files": 1, "max_fields": 0},
    responses={
        400: {"description": "Invalid multipart request, empty image or corrupted image."},
        408: {"description": "Image upload timed out."},
        413: {"description": "Request, file, image dimensions or pixel count exceed a limit."},
        415: {"description": "Unsupported file format or multi-frame image."},
        429: RATE_LIMIT_RESPONSE,
        503: BUSY_RESPONSE,
    },
)
async def detect_disease(request: Request, file: UploadFile = File(...)):
    try:
        try:
            image_bytes = await file.read(MAX_IMAGE_BYTES + 1)
        finally:
            await file.close()
        if len(image_bytes) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")
        return await request.state.disease_job.run(
            _predict_upload, image_bytes, request.app.state.security_settings,
        )
    except HTTPException:
        raise
    except Exception as error:
        logger.error("Disease detection failed error_type=%s", type(error).__name__)
        raise HTTPException(status_code=500, detail="Disease detection failed.") from None
