"""Crop recommendation and leaf upload endpoints."""

import logging
from io import BytesIO

from fastapi import APIRouter, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError

from schemas import CropInput
from services import crop_inference, disease_inference

logger = logging.getLogger(__name__)
router = APIRouter()
MAX_IMAGE_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


def validate_leaf_image(image_bytes: bytes):
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    try:
        with Image.open(BytesIO(image_bytes)) as uploaded_image:
            if uploaded_image.format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, or WebP image.")
            uploaded_image.verify()
        with Image.open(BytesIO(image_bytes)) as uploaded_image:
            return uploaded_image.convert("RGB")
    except UnidentifiedImageError as error:
        raise HTTPException(status_code=400, detail="Invalid image file. Please upload a valid leaf image.") from error


@router.post("/recommend-crop")
def recommend_crop(data: CropInput):
    try:
        return crop_inference.predict_crop(data.model_dump())
    except Exception:
        logger.exception("Crop prediction failed")
        raise HTTPException(status_code=500, detail="Crop prediction failed.")


@router.post("/detect-disease")
async def detect_disease(file: UploadFile = File(...)):

    try:
        # Read at most the configured limit plus one byte so oversized
        # uploads cannot consume unbounded memory before validation.
        image_bytes = await file.read(MAX_IMAGE_BYTES + 1)

        image = validate_leaf_image(image_bytes)

        return disease_inference.predict_disease(image)

    except HTTPException:
        raise

    except UnidentifiedImageError:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file. Please upload a valid leaf image."
        )

    except Exception:
        logger.exception("Disease detection failed")
        raise HTTPException(status_code=500, detail="Disease detection failed.")

    finally:
        await file.close()
