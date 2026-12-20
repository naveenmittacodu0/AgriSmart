from services.fertilizer_advisor import get_fertilizer_advice
from services.weather_service import WeatherProviderError, build_weather_advisory, get_weather, reverse_geocode, search_locations
from pathlib import Path
from io import BytesIO

import joblib
import numpy as np
import logging
import pandas as pd
import os
import re
from time import perf_counter
from openai import OpenAI, APIConnectionError, APITimeoutError, APIStatusError, RateLimitError, APIError

from PIL import Image, UnidentifiedImageError
from fastapi import FastAPI, HTTPException, UploadFile, File, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

logger = logging.getLogger(__name__)
MAX_IMAGE_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


# ---------------- APPLICATION ----------------

app = FastAPI(
    title="Smart Crop Advisory System",
    description="AI-Based Smart Agriculture Platform",
    version="1.1.0"
)

DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://agri-smart-hazel-ten.vercel.app",
)
configured_cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]
if "*" in configured_cors_origins:
    raise ValueError("CORS_ORIGINS must contain explicit origins, not a wildcard.")
ALLOWED_CORS_ORIGINS = list(dict.fromkeys(configured_cors_origins or DEFAULT_CORS_ORIGINS))

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------- CROP RECOMMENDATION MODEL ----------------

PROJECT_ROOT = Path(__file__).resolve().parent.parent

CROP_MODEL_PATH = (
    PROJECT_ROOT / "ml_models" / "crop_model.joblib"
)

crop_bundle = joblib.load(CROP_MODEL_PATH)

crop_model = crop_bundle["model"]
feature_names = crop_bundle["features"]


# ---------------- PLANT DISEASE MODEL ----------------

DISEASE_MODEL_PATH = (
    PROJECT_ROOT / "ml_models" / "plant_disease_model_v2.keras"
)
YIELD_DATA_PATH = PROJECT_ROOT / "datasets" / "india_crop_yield_faostat.csv"

TRAIN_FILE = (
    PROJECT_ROOT
    / "datasets"
    / "PlantVillage"
    / "splits"
    / "color_train.txt"
)

# Keep exactly the same alphabetical class order used during training.
disease_classes = set()

with open(TRAIN_FILE, "r", encoding="utf-8") as file:
    for line in file:
        relative_path = line.strip()

        if relative_path:
            disease_classes.add(
                Path(relative_path).parent.name
            )

disease_classes = sorted(disease_classes)
disease_model = None
yield_data = pd.read_csv(YIELD_DATA_PATH) if YIELD_DATA_PATH.exists() else pd.DataFrame()

def get_disease_model():
    global disease_model
    if disease_model is None:
        import tensorflow as tf
        disease_model = tf.keras.models.load_model(DISEASE_MODEL_PATH)
    return disease_model


# ---------------- INPUT VALIDATION ----------------

class CropInput(BaseModel):
    N: float = Field(ge=0)
    P: float = Field(ge=0)
    K: float = Field(ge=0)
    temperature: float = Field(ge=-50, le=70)
    humidity: float = Field(ge=0, le=100)
    ph: float = Field(ge=0, le=14)
    rainfall: float = Field(ge=0)

class FertilizerInput(BaseModel):
    crop: str = Field(min_length=1, max_length=50)
    nitrogen: float = Field(ge=0)
    phosphorus: float = Field(ge=0)
    potassium: float = Field(ge=0)
    ph: float = Field(ge=0, le=14)

class IrrigationInput(BaseModel):
    crop: str = Field(min_length=1, max_length=50)
    temperature: float = Field(ge=-50, le=70)
    humidity: float = Field(ge=0, le=100)
    rainfall_mm_7d: float = Field(ge=0, le=2000)
    soil_moisture: float = Field(ge=0, le=100)

class AssistantInput(BaseModel):
    question: str = Field(min_length=3, max_length=2000)

    @field_validator("question")
    @classmethod
    def question_must_not_be_whitespace(cls, value):
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Question must contain at least 3 non-whitespace characters.")
        return value

class WeatherAdvisoryInput(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    location_label: str | None = Field(default=None, max_length=160)
    crop: str | None = Field(default=None, min_length=1, max_length=50)
    growth_stage: str | None = Field(default=None, max_length=80)
    soil_moisture: float | None = Field(default=None, ge=0, le=100)
    soil_ph: float | None = Field(default=None, ge=0, le=14)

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

# ---------------- BASIC ROUTES ----------------

@app.get("/")
def home():
    return {
        "project": "AI-Based Smart Crop Advisory",
        "message": "Welcome to our Smart Agriculture System!",
        "status": "Running Successfully"
    }


@app.get("/health")
def health():
    crop_ready = crop_model is not None
    return {
        "status": "ready" if crop_ready else "degraded",
        "crop_model": "loaded" if crop_ready else "unavailable",
        "disease_model": "loaded" if disease_model is not None else "not_loaded"
    }


@app.get("/crops")
def get_crops():
    return {
        "crops": sorted(crop_model.classes_.tolist())
    }


@app.get("/yield-crops")
def get_yield_crops():
    if yield_data.empty:
        raise HTTPException(status_code=503, detail="Yield reference data is unavailable.")
    return {"crops": sorted(yield_data["crop"].dropna().unique().tolist())}


@app.get("/yield-reference")
def get_yield_reference(crop: str):
    if yield_data.empty:
        raise HTTPException(status_code=503, detail="Yield reference data is unavailable.")
    crop = crop.strip()
    records = yield_data[yield_data["crop"].str.casefold() == crop.casefold()]
    if records.empty:
        raise HTTPException(status_code=404, detail="No yield observations found for that crop.")
    latest_year = int(records["year"].max())
    recent = records[records["year"] >= latest_year - 2].sort_values("year")
    return {
        "country": "India",
        "crop": str(recent.iloc[-1]["crop"]),
        "unit": "kg/ha",
        "years": [int(value) for value in recent["year"].tolist()],
        "annual_yields": [round(float(value), 1) for value in recent["yield_kg_ha"].tolist()],
        "reference_average": round(float(recent["yield_kg_ha"].mean()), 1),
        "source": "FAOSTAT QCL",
        "note": "Historical national average reference only, not a farm-level yield forecast. FAOSTAT observations may include estimates. Actual yield depends on location, season, management, and field conditions.",
    }


@app.get("/weather/geocode")
def weather_geocode(q: str = Query(min_length=2, max_length=100)):
    try:
        return {"results": search_locations(q)}
    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail="Location search is temporarily unavailable.") from error


@app.get("/weather/reverse-geocode")
def weather_reverse_geocode(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    return reverse_geocode(latitude, longitude)


@app.get("/weather")
def weather_forecast(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    try:
        return get_weather(latitude, longitude)
    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail="Weather data is temporarily unavailable.") from error


@app.post("/weather-advisory")
def weather_advisory(data: WeatherAdvisoryInput):
    try:
        weather = get_weather(data.latitude, data.longitude)
    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail="Weather data is temporarily unavailable for this advisory.") from error
    label = data.location_label or f"GPS coordinates {data.latitude:.3f}, {data.longitude:.3f}"
    return {
        "location": {"label": label, "latitude": data.latitude, "longitude": data.longitude},
        "weather": weather,
        "advisory": build_weather_advisory(weather, data.crop, data.growth_stage, data.soil_moisture, data.soil_ph),
    }


# ---------------- CROP RECOMMENDATION ----------------

@app.post("/recommend-crop")
def recommend_crop(data: CropInput):

    try:
        input_data = pd.DataFrame(
            [[getattr(data, feature) for feature in feature_names]],
            columns=feature_names,
        )

        prediction = crop_model.predict(input_data)[0]
        probabilities = crop_model.predict_proba(input_data)[0]

        top_indices = probabilities.argsort()[::-1][:3]

        top_predictions = [
            {
                "crop": str(crop_model.classes_[index]),
                "confidence": round(
                    float(probabilities[index]) * 100, 2
                )
            }
            for index in top_indices
        ]

        return {
            "success": True,
            "recommended_crop": str(prediction),
            "confidence": round(
                float(max(probabilities)) * 100, 2
            ),
            "top_recommendations": top_predictions
        }

    except Exception as error:
        logger.exception("Crop prediction failed")
        raise HTTPException(status_code=500, detail="Crop prediction failed.")


# ---------------- PLANT DISEASE DETECTION ----------------

@app.post("/detect-disease")
async def detect_disease(file: UploadFile = File(...)):

    try:
        # Read uploaded image
        # Read at most the configured limit plus one byte so oversized
        # uploads cannot consume unbounded memory before validation.
        image_bytes = await file.read(MAX_IMAGE_BYTES + 1)

        image = validate_leaf_image(image_bytes)

        image = image.resize(
            (160, 160),
            Image.Resampling.LANCZOS
        )

        # Preprocess exactly like the training pipeline
        image_array = np.array(
            image,
            dtype=np.float32
        )

        import tensorflow as tf
        image_array = (
            tf.keras.applications.mobilenet_v2.preprocess_input(
                image_array
            )
        )

        image_array = np.expand_dims(
            image_array,
            axis=0
        )

        # Predict disease
        predictions = get_disease_model().predict(
            image_array,
            verbose=0
        )[0]

        top_indices = np.argsort(predictions)[::-1][:3]

        top_predictions = [
            {
                "disease": disease_classes[index],
                "confidence": round(
                    float(predictions[index]) * 100, 2
                )
            }
            for index in top_indices
        ]

        return {
            "success": True,
            "predicted_disease": disease_classes[
                int(top_indices[0])
            ],
            "confidence": round(
                float(predictions[top_indices[0]]) * 100,
                2
            ),
            "top_predictions": top_predictions
        }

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
@app.post("/fertilizer-advice")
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


@app.post("/irrigation-advice")
def irrigation_advice(data: IrrigationInput):
    """Provide a preliminary screening based on user-entered conditions."""
    if data.soil_moisture < 25 and data.rainfall_mm_7d < 10:
        recommendation = "Check the root zone and consider irrigation soon."
        status = "Consider irrigation"
    elif data.soil_moisture < 40 and data.rainfall_mm_7d < 20:
        recommendation = "Recheck soil moisture soon; irrigation may be needed."
        status = "Monitor"
    else:
        recommendation = "Recent rain or reported soil moisture suggests no immediate irrigation signal. Recheck the field."
        status = "No immediate signal"

    if data.temperature >= 35 and data.humidity <= 35:
        recommendation += " High heat and low humidity can increase water loss."

    return {
        "success": True,
        "crop": data.crop.strip(),
        "status": status,
        "recommendation": recommendation,
        "note": "Screening guidance only. Soil-moisture thresholds are illustrative, not crop- or soil-calibrated. Check root-zone conditions and local agronomic guidance before irrigating.",
    }


@app.post("/assistant")
def assistant(data: AssistantInput):
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI assistant is not configured. Set GROQ_API_KEY on the backend.")
    model = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")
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
                {"role": "user", "content": data.question},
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
