"""Focused API contract checks for the existing advisory endpoints."""
import io
import unittest
from unittest.mock import patch, MagicMock
import os
import json
import socket
from urllib.error import HTTPError, URLError
from openai import APIStatusError, RateLimitError, APITimeoutError, APIConnectionError
from openai._base_client import httpx2 as httpx

from PIL import Image
from starlette.datastructures import UploadFile

from main import (
    CropInput, FertilizerInput, IrrigationInput, crop_model, disease_classes,
    get_crops, health, recommend_crop, fertilizer_advice, irrigation_advice,
    validate_leaf_image, get_yield_crops, get_yield_reference, AssistantInput, assistant,
    WeatherAdvisoryInput, weather_advisory, weather_forecast, weather_geocode,
)
from services.weather_service import WeatherProviderError
import services.weather_service as weather_service


class AdvisoryApiTests(unittest.TestCase):
    def test_health_and_crop_list(self):
        self.assertEqual(health()["status"], "ready")
        self.assertTrue(get_crops()["crops"])

    def test_crop_input_validation(self):
        with self.assertRaises(ValueError):
            CropInput(N=-1, P=1, K=1, temperature=20, humidity=50, ph=6, rainfall=10)

    def test_crop_model_prediction_contract(self):
        result = recommend_crop(CropInput(
            N=90, P=42, K=43, temperature=20.87, humidity=82.0, ph=6.5, rainfall=202.94
        ))
        self.assertTrue(result["recommended_crop"])
        self.assertGreaterEqual(result["confidence"], 0)
        self.assertEqual(len(result["top_recommendations"]), 3)
        self.assertIn("confidence", result["top_recommendations"][0])

    def test_fertilizer_advice_contract(self):
        response = fertilizer_advice(FertilizerInput(crop="Rice", nitrogen=100, phosphorus=10, potassium=80, ph=6.5))
        self.assertEqual(response["crop"], "Rice")
        self.assertIn("note", response)

    def test_rejects_unsupported_image_format(self):
        image = io.BytesIO()
        Image.new("RGB", (2, 2)).save(image, format="GIF")
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as error:
            validate_leaf_image(image.getvalue())
        self.assertEqual(getattr(error.exception, "status_code", None), 415)

    def test_rejects_oversized_image(self):
        with patch("main.MAX_IMAGE_BYTES", 8):
            from fastapi import HTTPException
            with self.assertRaises(HTTPException) as error:
                validate_leaf_image(b"123456789")
        self.assertEqual(getattr(error.exception, "status_code", None), 413)

    def test_irrigation_advisory(self):
        result = irrigation_advice(IrrigationInput(crop="Rice", temperature=36, humidity=30, rainfall_mm_7d=2, soil_moisture=15))
        self.assertEqual(result["status"], "Consider irrigation")
        self.assertIn("Screening guidance only", result["note"])

    def test_yield_reference_is_historical_and_labeled(self):
        crops = get_yield_crops()["crops"]
        self.assertTrue(crops)
        result = get_yield_reference(crop=crops[0])
        self.assertEqual(result["country"], "India")
        self.assertEqual(result["unit"], "kg/ha")
        self.assertIn("not a farm-level yield forecast", result["note"])
        self.assertEqual(len(result["years"]), len(result["annual_yields"]))

    def test_assistant_requires_backend_key(self):
        from fastapi import HTTPException
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(HTTPException) as error:
                assistant(AssistantInput(question="How do I prepare soil?"))
        self.assertEqual(error.exception.status_code, 503)
        self.assertIn("GROQ_API_KEY", error.exception.detail)

    def test_assistant_parses_groq_response(self):
        client = MagicMock()
        client.chat.completions.create.return_value.choices[0].message.content = "Check soil moisture first."
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key", "GROQ_MODEL": "test-model"}):
            with patch("main.OpenAI", return_value=client) as mocked_client:
                result = assistant(AssistantInput(question="When should I irrigate?"))
        self.assertEqual(result["answer"], "Check soil moisture first.")
        self.assertEqual(result["model"], "test-model")
        self.assertEqual(result["provider"], "Groq")
        self.assertEqual(mocked_client.call_args.kwargs["base_url"], "https://api.groq.com/openai/v1")
        self.assertEqual(mocked_client.call_args.kwargs["max_retries"], 0)
        client.close.assert_called_once()

    def test_assistant_provider_failure_is_safe(self):
        from fastapi import HTTPException
        client = MagicMock()
        client.chat.completions.create.side_effect = RuntimeError("private diagnostic")
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}):
            with patch("main.OpenAI", return_value=client):
                with self.assertRaises(HTTPException) as error:
                    assistant(AssistantInput(question="How do I improve soil?"))
        self.assertEqual(error.exception.status_code, 502)
        self.assertNotIn("private diagnostic", error.exception.detail)

    def test_assistant_status_errors_are_logged_safely(self):
        from fastapi import HTTPException
        for status_code, error_type in ((401, APIStatusError), (403, APIStatusError), (404, APIStatusError), (429, RateLimitError)):
            with self.subTest(status_code=status_code):
                response = MagicMock()
                response.status_code = status_code
                response.headers = {"x-request-id": "req-123"}
                provider_error = error_type("private body and farmer prompt", response=response, body={"secret": "test-secret"})
                client = MagicMock()
                client.chat.completions.create.side_effect = provider_error
                with patch.dict(os.environ, {"GROQ_API_KEY": "test-secret", "GROQ_MODEL": "test-model"}):
                    with patch("main.OpenAI", return_value=client):
                        with self.assertLogs("main", level="WARNING") as captured:
                            with self.assertRaises(HTTPException):
                                assistant(AssistantInput(question="private farmer prompt"))
                output = " ".join(captured.output)
                self.assertIn("provider=Groq", output)
                self.assertIn("model=test-model", output)
                self.assertIn(f"status_code={status_code}", output)
                self.assertIn("duration_ms=", output)
                self.assertIn("request_id=req-123", output)
                self.assertNotIn("test-secret", output)
                self.assertNotIn("private farmer prompt", output)
                self.assertNotIn("private body", output)

    def test_assistant_timeout_and_connection_logs_are_safe(self):
        from fastapi import HTTPException
        cases = (
            (APITimeoutError(request=httpx.Request("GET", "https://provider.invalid")), "timeout"),
            (APIConnectionError(request=httpx.Request("GET", "https://provider.invalid")), "connection"),
        )
        for provider_error, category in cases:
            with self.subTest(category=category):
                client = MagicMock()
                client.chat.completions.create.side_effect = provider_error
                with patch.dict(os.environ, {"GROQ_API_KEY": "test-secret", "GROQ_MODEL": "test-model"}):
                    with patch("main.OpenAI", return_value=client):
                        with self.assertLogs("main", level="WARNING") as captured:
                            with self.assertRaises(HTTPException):
                                assistant(AssistantInput(question="private farmer prompt"))
                output = " ".join(captured.output)
                self.assertIn(f"category={category}", output)
                self.assertIn("duration_ms=", output)
                self.assertNotIn("test-secret", output)
                self.assertNotIn("private farmer prompt", output)

    def test_assistant_success_logs_safe_diagnostics(self):
        client = MagicMock()
        client.chat.completions.create.return_value.choices[0].message.content = "Check field moisture."
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-secret", "GROQ_MODEL": "test-model"}):
            with patch("main.OpenAI", return_value=client):
                with self.assertLogs("main", level="INFO") as captured:
                    result = assistant(AssistantInput(question="private farmer prompt"))
        output = " ".join(captured.output)
        self.assertEqual(result["answer"], "Check field moisture.")
        self.assertIn("provider=Groq", output)
        self.assertIn("category=success", output)
        self.assertIn("duration_ms=", output)
        self.assertNotIn("test-secret", output)
        self.assertNotIn("private farmer prompt", output)

    def test_assistant_rejects_blank_questions(self):
        with self.assertRaises(ValueError):
            AssistantInput(question="   ")

    def test_weather_coordinates_validation(self):
        with self.assertRaises(ValueError):
            WeatherAdvisoryInput(latitude=91, longitude=0)
        with self.assertRaises(ValueError):
            WeatherAdvisoryInput(latitude=0, longitude=181)

    def test_weather_endpoint_preserves_seven_day_hourly_data(self):
        sample = {"current": {"temperature_2m": 27}, "hourly": {"time": ["2026-01-01T00:00"]}, "daily": {"time": ["2026-01-01"]}, "cache": "live"}
        with patch("main.get_weather", return_value=sample) as mocked:
            result = weather_forecast(latitude=17.4, longitude=78.4)
        self.assertEqual(result["hourly"]["time"], sample["hourly"]["time"])
        mocked.assert_called_once_with(17.4, 78.4)

    def test_weather_advisory_uses_crop_and_stage_without_model(self):
        sample = {
            "current": {"temperature_2m": 36, "weather_code": 0},
            "hourly": {"relative_humidity_2m": [90] * 5, "precipitation_probability": [60] * 5, "weather_code": [61] * 5},
            "daily": {"temperature_2m_max": [36], "temperature_2m_min": [4], "precipitation_probability_max": [70], "precipitation_sum": [14], "wind_speed_10m_max": [32]},
            "updated_at": "2026-01-01T00:00:00+00:00", "cache": "live",
        }
        with patch("main.get_weather", return_value=sample):
            result = weather_advisory(WeatherAdvisoryInput(latitude=17.4, longitude=78.4, crop="Rice", growth_stage="Flowering", soil_moisture=20))
        topics = {alert["topic"] for alert in result["advisory"]["alerts"]}
        self.assertTrue({"Heat stress", "Rain planning", "Heavy rain window", "Strong wind", "Disease-favorable weather"}.issubset(topics))
        self.assertEqual(result["advisory"]["suitability"]["crop"], "Rice")
        self.assertIn("not confirmed", result["advisory"]["risk_note"])

    def test_weather_provider_failure_maps_to_safe_response(self):
        from fastapi import HTTPException
        with patch("main.get_weather", side_effect=WeatherProviderError("private upstream error")):
            with self.assertRaises(HTTPException) as error:
                weather_forecast(latitude=17.4, longitude=78.4)
        self.assertEqual(error.exception.status_code, 502)
        self.assertNotIn("private upstream error", error.exception.detail)

    def test_weather_geocode_uses_bounded_search_results(self):
        with patch("main.search_locations", return_value=[{"name": "Hyderabad", "latitude": 17.4, "longitude": 78.4}]) as mocked:
            result = weather_geocode("Hyd")
        self.assertEqual(result["results"][0]["name"], "Hyderabad")
        mocked.assert_called_once_with("Hyd")

    def test_reverse_geocode_caches_label_without_losing_coordinates(self):
        key = ("reverse", 17.38, 78.46)
        weather_service._cache.pop(key, None)
        try:
            sample = {"address": {"city": "Hyderabad", "state": "Telangana", "country": "India"}}
            with patch("services.weather_service._request_json", return_value=sample) as request:
                first = weather_service.reverse_geocode(17.384, 78.456)
                second = weather_service.reverse_geocode(17.384, 78.456)
            self.assertEqual(first["name"], "Hyderabad")
            self.assertEqual(second["latitude"], 17.384)
            self.assertEqual(second["longitude"], 78.456)
            request.assert_called_once()
        finally:
            weather_service._cache.pop(key, None)

    def test_weather_cache_and_stale_fallback(self):
        key = ("weather", 11.11, 22.22)
        weather_service._cache.pop(key, None)
        sample = {"current": {"temperature_2m": 28}, "hourly": {"time": []}, "daily": {"time": ["2026-01-01"], "temperature_2m_max": [29], "temperature_2m_min": [20]}}
        try:
            with patch("services.weather_service._request_json", return_value=sample) as request:
                live = weather_service.get_weather(11.1111, 22.2222)
                cached = weather_service.get_weather(11.1111, 22.2222)
            self.assertEqual(live["cache"], "live")
            self.assertEqual(cached["cache"], "fresh")
            request.assert_called_once()
            weather_service._cache[key] = (0, live)
            with patch("services.weather_service.monotonic", return_value=1000):
                with patch("services.weather_service._request_json", side_effect=WeatherProviderError("offline")):
                    stale = weather_service.get_weather(11.1111, 22.2222)
            self.assertEqual(stale["cache"], "stale")
        finally:
            weather_service._cache.pop(key, None)

    def test_weather_rejects_incomplete_provider_payload(self):
        key = ("weather", 33.33, 44.44)
        weather_service._cache.pop(key, None)
        try:
            with patch("services.weather_service._request_json", return_value={"hourly": {}}):
                with self.assertRaises(WeatherProviderError):
                    weather_service.get_weather(33.3333, 44.4444)
        finally:
            weather_service._cache.pop(key, None)

    def test_weather_provider_failures_log_categories_without_sensitive_data(self):
        cases = (
            (TimeoutError("private timeout"), "timeout"),
            (URLError(socket.gaierror("private host detail")), "dns"),
            (HTTPError("https://provider.invalid", 503, "private body", {}, None), "http_error"),
            (None, "invalid_json"),
        )
        class Response:
            status = 200
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def read(self):
                return b"not-json"

        for failure, category in cases:
            with self.subTest(category=category):
                if category == "invalid_json":
                    with patch("services.weather_service.urlopen", return_value=Response()):
                        with self.assertLogs("services.weather_service", level="WARNING") as captured:
                            with self.assertRaises(WeatherProviderError):
                                weather_service._request_json("https://provider.invalid?latitude=17.4")
                else:
                    with patch("services.weather_service.urlopen", side_effect=failure):
                        with self.assertLogs("services.weather_service", level="WARNING") as captured:
                            with self.assertRaises(WeatherProviderError):
                                weather_service._request_json("https://provider.invalid?latitude=17.4")
                output = " ".join(captured.output)
                self.assertIn("provider=Open-Meteo", output)
                self.assertIn(f"category={category}", output)
                self.assertIn("duration_ms=", output)
                self.assertNotIn("17.4", output)
                self.assertNotIn("private", output)

    def test_weather_incomplete_response_and_success_are_logged_safely(self):
        incomplete_key = ("weather", 33.33, 44.44)
        complete_key = ("weather", 11.11, 22.22)
        incomplete = {"current": {}, "hourly": {"time": []}, "daily": {"time": [], "temperature_2m_max": []}}
        complete = {"latitude": 11.11, "longitude": 22.22, "timezone": "UTC", "current": {}, "hourly": {"time": []}, "daily": {"time": [], "temperature_2m_max": [], "temperature_2m_min": []}}
        try:
            with patch("services.weather_service._request_json", return_value=incomplete):
                with self.assertLogs("services.weather_service", level="WARNING") as captured:
                    with self.assertRaises(WeatherProviderError):
                        weather_service.get_weather(33.3333, 44.4444)
            self.assertIn("category=missing_fields", " ".join(captured.output))
            with patch("services.weather_service._request_json", return_value=complete):
                with self.assertLogs("services.weather_service", level="INFO") as captured:
                    result = weather_service.get_weather(11.1111, 22.2222)
            self.assertEqual(result["cache"], "live")
            self.assertIn("category=success", " ".join(captured.output))
            self.assertNotIn("11.11", " ".join(captured.output))
        finally:
            weather_service._cache.pop(incomplete_key, None)
            weather_service._cache.pop(complete_key, None)


if __name__ == "__main__":
    unittest.main()
