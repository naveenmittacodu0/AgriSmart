"""Pydantic models for API request bodies."""

from pydantic import BaseModel, Field, field_validator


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
