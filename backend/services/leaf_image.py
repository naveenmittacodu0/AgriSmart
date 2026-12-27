"""Validate uploaded leaf images before any disease model work."""

import warnings
from contextlib import closing
from io import BytesIO
from struct import error as StructError
from threading import Lock

from fastapi import HTTPException
from PIL import Image

from config import DEFAULT_IMAGE_MAX_DIMENSION, DEFAULT_IMAGE_MAX_PIXELS, MAX_IMAGE_BYTES

ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
_PNG_END = b"\x00\x00\x00\x00IEND\xaeB\x60\x82"
_image_open_lock = Lock()


def _open_image(source):
    # Pillow checks decompression size while opening the header. Warning
    # filters are process-global on Python 3.12, so serialize our changes.
    with _image_open_lock, warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        return Image.open(source)


def validate_leaf_image(
    image_bytes: bytes,
    *,
    max_dimension: int = DEFAULT_IMAGE_MAX_DIMENSION,
    max_pixels: int = DEFAULT_IMAGE_MAX_PIXELS,
) -> Image.Image:
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")

    try:
        with BytesIO(image_bytes) as source, closing(_open_image(source)) as image:
            if image.format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, or WebP image.")
            width, height = image.size
            if max(width, height) > max_dimension or width * height > max_pixels:
                raise HTTPException(status_code=413, detail="Image dimensions or pixel count exceed the allowed limit.")
            if getattr(image, "n_frames", 1) != 1:
                raise HTTPException(status_code=415, detail="Upload a single-frame JPEG, PNG, or WebP image.")
            image.verify()
            if image.format == "PNG" and not image_bytes.endswith(_PNG_END):
                # Pillow verifies preceding chunks, but stops at IEND before
                # checking its checksum. IEND must be the final PNG chunk.
                raise SyntaxError("Incomplete PNG end chunk")
        # verify() invalidates the original decoder. Decode again to detect
        # truncation that a format's header or verify() alone does not catch.
        with BytesIO(image_bytes) as source, closing(_open_image(source)) as image:
            return image.convert("RGB")
    except (Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise HTTPException(status_code=413, detail="Image dimensions or pixel count exceed the allowed limit.") from None
    except (OSError, SyntaxError, ValueError, EOFError, StructError):
        raise HTTPException(status_code=400, detail="Invalid image file. Please upload a valid leaf image.") from None
