"""Focused API contract checks for the existing advisory endpoints."""
import io
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from threading import Lock
from time import sleep
from unittest.mock import patch, MagicMock
import os
import json
import socket
from urllib.error import HTTPError, URLError
from openai import APIStatusError, RateLimitError, APITimeoutError, APIConnectionError
from openai._base_client import httpx2 as httpx

from fastapi.testclient import TestClient
from PIL import Image

from main import create_app
from routers.advisory import (
    assistant, fertilizer_advice, get_yield_crops, get_yield_reference, irrigation_advice,
)
from routers.inference import recommend_crop
from routers.system import get_crops, health
from routers.weather import weather_advisory, weather_forecast, weather_geocode
from schemas import AssistantInput, CropInput, FertilizerInput, IrrigationInput, WeatherAdvisoryInput
from services.leaf_image import validate_leaf_image
from services.weather_service import WeatherProviderError
import services.weather_service as weather_service


class ApplicationAssemblyTests(unittest.TestCase):
    def test_fresh_app_reuses_process_model_state(self):
        loaded_disease_model = object()
        with (
            patch.dict(os.environ, {"CORS_ORIGINS": ""}),
            patch("joblib.load") as deserialize_crop_model,
            patch("services.disease_inference.disease_model", loaded_disease_model),
            TestClient(create_app()) as client,
        ):
            response = client.get("/health")
        deserialize_crop_model.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "status": "ready", "crop_model": "loaded", "disease_model": "loaded",
        })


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
        with patch("services.leaf_image.MAX_IMAGE_BYTES", 8):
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
            with patch("services.groq_assistant.OpenAI", return_value=client) as mocked_client:
                with TestClient(create_app()) as http_client:
                    response = http_client.post("/assistant", json={"question": "When should I irrigate?"})
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertIs(result["success"], True)
        self.assertEqual(result["answer"], "Check soil moisture first.")
        self.assertEqual(result["model"], "test-model")
        self.assertEqual(result["provider"], "Groq")
        self.assertEqual(mocked_client.call_args.kwargs["base_url"], "https://api.groq.com/openai/v1")
        self.assertEqual(mocked_client.call_args.kwargs["max_retries"], 0)
        request = client.chat.completions.create.call_args.kwargs
        self.assertEqual(request["max_completion_tokens"], 1200)
        self.assertNotIn("reasoning_effort", request)
        self.assertEqual([message["role"] for message in request["messages"]], ["system", "user"])
        self.assertEqual(request["messages"][1]["content"], "When should I irrigate?")
        self.assertIn("Do not invent citations", request["messages"][0]["content"])
        client.close.assert_called_once()

    def test_assistant_surfaces_truncation_in_the_requested_language(self):
        examples = (
            ("English", "Keep the safety warning in the answer.", "length limit"),
            ("Telugu", "చర్య తీసుకునే ముందు స్థానిక వ్యవసాయ నిపుణుడిని అడగండి.", "పరిమితికి"),
            ("Hindi", "उपचार से पहले स्थानीय कृषि विशेषज्ञ से पूछें।", "सीमा"),
        )
        for language, partial_answer, notice in examples:
            with self.subTest(language=language):
                client = MagicMock()
                completion = client.chat.completions.create.return_value
                completion.choices[0].message.content = partial_answer
                completion.choices[0].finish_reason = "length"
                with (
                    patch.dict(os.environ, {"GROQ_API_KEY": "test-key", "GROQ_MODEL": "openai/gpt-oss-120b"}),
                    patch("services.groq_assistant.OpenAI", return_value=client),
                    self.assertLogs("services.groq_assistant", level="WARNING") as captured,
                ):
                    result = assistant(AssistantInput(question=f"Please answer in {language}.\n\nCheck the field."))
                self.assertEqual(set(result), {"success", "answer", "model", "provider"})
                self.assertTrue(result["answer"].startswith(partial_answer + "\n\n"))
                self.assertIn(notice, result["answer"])
                self.assertIn("category=completion_length", captured.output[0])
                self.assertEqual(client.chat.completions.create.call_args.kwargs["reasoning_effort"], "low")

    def test_assistant_uses_localized_safe_reply_for_common_prescriptions_and_mixed_script(self):
        cases = (
            ("English", "Apply 3 kg now.", "your soil test", True),
            ("Telugu", "ముందుగా మట్టిని చూడండి। মুক্ত", "మీ పంట ఏమిటి?", True),
            ("Hindi", "पौधों पर २ मिलीलीटर छिड़कें।", "आपकी फसल", True),
            ("Hindi", "मिट्टी की नमी देखें। pH जाँचें। [मिट्टी](https://example.org/2kg-guide)", "pH", False),
        )
        for language, answer, expected, guarded in cases:
            with self.subTest(language=language, guarded=guarded):
                client = MagicMock()
                completion = client.chat.completions.create.return_value
                completion.choices[0].message.content = answer
                completion.choices[0].finish_reason = "stop"
                with (
                    patch.dict(os.environ, {"GROQ_API_KEY": "test-key", "GROQ_MODEL": "openai/gpt-oss-120b"}),
                    patch("services.groq_assistant.OpenAI", return_value=client),
                ):
                    result = assistant(AssistantInput(question=f"Please answer in {language}.\n\nCheck the field."))
                self.assertIn(expected, result["answer"])
                self.assertEqual(result["answer"] != answer, guarded)

    def test_assistant_provider_failure_is_safe(self):
        from fastapi import HTTPException
        client = MagicMock()
        client.chat.completions.create.side_effect = RuntimeError("private diagnostic")
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}):
            with patch("services.groq_assistant.OpenAI", return_value=client):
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
                    with patch("services.groq_assistant.OpenAI", return_value=client):
                        with self.assertLogs("services.groq_assistant", level="WARNING") as captured:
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
                    with patch("services.groq_assistant.OpenAI", return_value=client):
                        with self.assertLogs("services.groq_assistant", level="WARNING") as captured:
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
            with patch("services.groq_assistant.OpenAI", return_value=client):
                with self.assertLogs("services.groq_assistant", level="INFO") as captured:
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
        with patch("routers.weather.get_weather", return_value=sample) as mocked:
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
        with patch("routers.weather.get_weather", return_value=sample):
            result = weather_advisory(WeatherAdvisoryInput(latitude=17.4, longitude=78.4, crop="Rice", growth_stage="Flowering", soil_moisture=20))
        topics = {alert["topic"] for alert in result["advisory"]["alerts"]}
        self.assertTrue({"Heat stress", "Rain planning", "Heavy rain window", "Strong wind", "Disease-favorable weather"}.issubset(topics))
        self.assertEqual(result["advisory"]["suitability"]["crop"], "Rice")
        self.assertIn("not confirmed", result["advisory"]["risk_note"])

    def test_weather_provider_failure_maps_to_safe_response(self):
        from fastapi import HTTPException
        with patch("routers.weather.get_weather", side_effect=WeatherProviderError("private upstream error")):
            with self.assertRaises(HTTPException) as error:
                weather_forecast(latitude=17.4, longitude=78.4)
        self.assertEqual(error.exception.status_code, 502)
        self.assertNotIn("private upstream error", error.exception.detail)

    def test_weather_geocode_uses_bounded_search_results(self):
        with patch("routers.weather.search_locations", return_value=[{"name": "Hyderabad", "latitude": 17.4, "longitude": 78.4}]) as mocked:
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

    def test_weather_cache_reuses_equivalent_coordinates(self):
        key = ("weather", 11.11, 22.22)
        weather_service._cache.pop(key, None)
        sample = {"current": {}, "hourly": {"time": []}, "daily": {"time": [], "temperature_2m_max": [], "temperature_2m_min": []}}
        try:
            with patch("services.weather_service._request_json", return_value=sample) as request:
                first = weather_service.get_weather(11.111, 22.221)
                nearby = weather_service.get_weather(11.114, 22.224)
            self.assertEqual(first["cache"], "live")
            self.assertEqual(nearby["cache"], "fresh")
            request.assert_called_once()
        finally:
            weather_service._cache.pop(key, None)

    def test_weather_duplicate_concurrent_requests_are_coalesced(self):
        key = ("weather", 41.12, -72.34)
        weather_service._cache.pop(key, None)
        weather_service._weather_cooldowns.pop(key, None)
        sample = {"current": {}, "hourly": {"time": []}, "daily": {"time": [], "temperature_2m_max": [], "temperature_2m_min": []}}
        calls = 0
        calls_lock = Lock()
        def provider(_url):
            nonlocal calls
            with calls_lock:
                calls += 1
            sleep(0.04)
            return sample
        try:
            with patch("services.weather_service._request_json", side_effect=provider):
                with ThreadPoolExecutor(max_workers=8) as pool:
                    results = list(pool.map(lambda _: weather_service.get_weather(41.123, -72.344), range(8)))
            self.assertEqual(calls, 1)
            self.assertEqual(sum(result["cache"] == "live" for result in results), 1)
            self.assertEqual(sum(result["cache"] == "fresh" for result in results), 7)
        finally:
            weather_service._cache.pop(key, None)
            weather_service._weather_cooldowns.pop(key, None)

    def test_weather_429_honors_retry_after_and_uses_stale_cache(self):
        key = ("weather", 51.12, 13.34)
        now = weather_service.monotonic()
        stale_result = {"current": {}, "hourly": {"time": []}, "daily": {"time": [], "temperature_2m_max": [], "temperature_2m_min": []}, "updated_at": "older-valid-result", "cache": "live"}
        weather_service._cache[key] = (now - weather_service.WEATHER_TTL_SECONDS - 1, stale_result)
        weather_service._weather_cooldowns.pop(key, None)
        weather_service._weather_provider_cooldown_until = 0.0
        rate_error = WeatherProviderError("rate limited", status_code=429, retry_after_seconds=120)
        try:
            with patch("services.weather_service._request_json", side_effect=rate_error) as request:
                first = weather_service.get_weather(51.123, 13.344)
                second = weather_service.get_weather(51.124, 13.343)
            self.assertEqual(first["cache"], "stale")
            self.assertEqual(second["cache"], "stale")
            request.assert_called_once()
            self.assertGreaterEqual(weather_service._weather_cooldowns[key] - weather_service.monotonic(), 119)
        finally:
            weather_service._cache.pop(key, None)
            weather_service._weather_cooldowns.pop(key, None)
            weather_service._weather_provider_cooldown_until = 0.0

    def test_weather_429_retry_after_header_is_parsed(self):
        provider_429 = HTTPError("https://provider.invalid", 429, "private body", {"Retry-After": "90"}, None)
        with patch("services.weather_service.urlopen", side_effect=provider_429):
            with self.assertRaises(WeatherProviderError) as captured:
                weather_service._request_json("https://provider.invalid")
        self.assertEqual(captured.exception.status_code, 429)
        self.assertEqual(captured.exception.retry_after_seconds, 90)

    def test_weather_retry_after_http_date_is_parsed(self):
        retry_time = datetime.now(timezone.utc) + timedelta(seconds=90)
        retry_after = format_datetime(retry_time, usegmt=True)
        provider_429 = HTTPError("https://provider.invalid", 429, "private body", {"Retry-After": retry_after}, None)
        with patch("services.weather_service.urlopen", side_effect=provider_429):
            with self.assertRaises(WeatherProviderError) as captured:
                weather_service._request_json("https://provider.invalid")
        self.assertIsNotNone(captured.exception.retry_after_seconds)
        self.assertGreater(captured.exception.retry_after_seconds, 85)
        self.assertLessEqual(captured.exception.retry_after_seconds, 90)

    def test_weather_429_without_cached_data_respects_cooldown_without_retrying(self):
        key = ("weather", 61.12, 23.34)
        other_key = ("weather", 61.22, 23.44)
        weather_service._cache.pop(key, None)
        weather_service._cache.pop(other_key, None)
        weather_service._weather_cooldowns.pop(key, None)
        weather_service._weather_cooldowns.pop(other_key, None)
        weather_service._weather_provider_cooldown_until = 0.0
        rate_error = WeatherProviderError("rate limited", status_code=429, retry_after_seconds=45)
        try:
            with patch("services.weather_service._request_json", side_effect=rate_error) as request:
                with self.assertRaises(WeatherProviderError) as first:
                    weather_service.get_weather(61.123, 23.344)
                with self.assertRaises(WeatherProviderError) as blocked:
                    weather_service.get_weather(61.223, 23.444)
            request.assert_called_once()
            self.assertEqual(first.exception.status_code, 429)
            self.assertEqual(blocked.exception.status_code, 429)
            self.assertGreater(blocked.exception.retry_after_seconds, 0)
        finally:
            weather_service._cache.pop(key, None)
            weather_service._cache.pop(other_key, None)
            weather_service._weather_cooldowns.pop(key, None)
            weather_service._weather_cooldowns.pop(other_key, None)
            weather_service._weather_provider_cooldown_until = 0.0

    def test_weather_provider_cooldown_uses_stale_cache_for_other_location(self):
        key_a = ("weather", 71.12, 23.34)
        key_b = ("weather", 72.12, 24.34)
        stale = {"current": {}, "hourly": {"time": []}, "daily": {"time": [], "temperature_2m_max": [], "temperature_2m_min": []}, "updated_at": "previous-valid-response", "cache": "live"}
        weather_service._cache.pop(key_a, None)
        weather_service._cache[key_b] = (weather_service.monotonic() - weather_service.WEATHER_TTL_SECONDS - 1, stale)
        weather_service._weather_provider_cooldown_until = 0.0
        weather_service._weather_cooldowns.pop(key_a, None)
        try:
            with patch("services.weather_service._request_json", side_effect=WeatherProviderError("429", status_code=429, retry_after_seconds=60)) as request:
                with self.assertRaises(WeatherProviderError):
                    weather_service.get_weather(71.123, 23.344)
                fallback = weather_service.get_weather(72.123, 24.344)
            self.assertEqual(fallback["cache"], "stale")
            request.assert_called_once()
        finally:
            weather_service._cache.pop(key_a, None)
            weather_service._cache.pop(key_b, None)
            weather_service._weather_cooldowns.pop(key_a, None)
            weather_service._weather_cooldowns.pop(key_b, None)
            weather_service._weather_provider_cooldown_until = 0.0

    def test_weather_cooldown_prunes_expired_entries(self):
        now = weather_service.monotonic()
        expired_key = ("test-cooldown", "expired")
        active_key = ("test-cooldown", "active")
        with weather_service._cache_lock:
            weather_service._weather_cooldowns[expired_key] = now - 1
            weather_service._weather_cooldowns[active_key] = now + 60
            weather_service._prune_weather_cooldowns_locked(now)
            self.assertNotIn(expired_key, weather_service._weather_cooldowns)
            self.assertIn(active_key, weather_service._weather_cooldowns)
            weather_service._weather_cooldowns.pop(active_key, None)

    def test_weather_cooldown_collection_is_bounded(self):
        now = weather_service.monotonic()
        with patch.object(weather_service, "WEATHER_MAX_COOLDOWNS", 8):
            with weather_service._cache_lock:
                weather_service._weather_cooldowns.clear()
                for index in range(20):
                    weather_service._weather_cooldowns[("test-limit", index)] = now + index + 1
                weather_service._prune_weather_cooldowns_locked(now)
                self.assertEqual(len(weather_service._weather_cooldowns), 8)
                self.assertIn(("test-limit", 19), weather_service._weather_cooldowns)
                weather_service._weather_cooldowns.clear()

    def test_weather_cooldown_cleanup_is_thread_safe(self):
        now = weather_service.monotonic()
        with patch.object(weather_service, "WEATHER_MAX_COOLDOWNS", 16):
            with weather_service._cache_lock:
                weather_service._weather_cooldowns.clear()
            def add_and_prune(index):
                with weather_service._cache_lock:
                    weather_service._weather_cooldowns[("test-thread", index)] = now + index + 1
                    weather_service._prune_weather_cooldowns_locked(now)
            with ThreadPoolExecutor(max_workers=12) as pool:
                list(pool.map(add_and_prune, range(100)))
            with weather_service._cache_lock:
                self.assertLessEqual(len(weather_service._weather_cooldowns), 16)
                weather_service._weather_cooldowns.clear()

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
