"""In-process CORS checks against the actual FastAPI application."""
import os
import runpy
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient


APP_PATH = Path(__file__).with_name("main.py")
LOCAL_ORIGIN = "http://localhost:5173"
PRODUCTION_ORIGIN = "https://agri-smart-hazel-ten.vercel.app"
CUSTOM_ORIGIN = "https://farm.example.test"


class AssistantCorsTests(unittest.TestCase):
    def preflights(self, *origins, configured_origins="", requested_headers=None):
        # Execute a fresh app module so startup reads the test allowlist,
        # without reloading the main module used by other tests.
        with (
            patch.dict(os.environ, {"CORS_ORIGINS": configured_origins}, clear=True),
            patch("services.groq_assistant.OpenAI") as groq,
            patch("services.weather_service.urlopen") as weather,
        ):
            app = runpy.run_path(str(APP_PATH))["app"]
            with TestClient(app) as client:
                responses = []
                for origin in origins:
                    headers = {
                        "Origin": origin,
                        "Access-Control-Request-Method": "POST",
                    }
                    if requested_headers:
                        headers["Access-Control-Request-Headers"] = requested_headers
                    responses.append(client.options("/assistant", headers=headers))
            groq.assert_not_called()
            weather.assert_not_called()
        return responses

    def assert_origin_allowed(self, response, origin):
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["access-control-allow-origin"], origin)

    def assert_origin_denied(self, response):
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("access-control-allow-origin", response.headers)

    def test_allows_localhost(self):
        loopback_origin = "http://127.0.0.1:5173"
        localhost, loopback = self.preflights(LOCAL_ORIGIN, loopback_origin)
        self.assert_origin_allowed(localhost, LOCAL_ORIGIN)
        self.assert_origin_allowed(loopback, loopback_origin)

    def test_allows_production_origin(self):
        response, = self.preflights(PRODUCTION_ORIGIN)
        self.assert_origin_allowed(response, PRODUCTION_ORIGIN)

    def test_denies_unlisted_origin(self):
        response, = self.preflights("https://preview.example.test")
        self.assert_origin_denied(response)

    def test_environment_override_replaces_default_origins(self):
        allowed, denied = self.preflights(
            CUSTOM_ORIGIN, PRODUCTION_ORIGIN,
            configured_origins=f" , {CUSTOM_ORIGIN}, {LOCAL_ORIGIN} ",
        )
        self.assert_origin_allowed(allowed, CUSTOM_ORIGIN)
        self.assert_origin_denied(denied)

    def test_wildcard_configuration_is_rejected(self):
        with patch.dict(os.environ, {"CORS_ORIGINS": f"{LOCAL_ORIGIN}, *"}):
            with self.assertRaisesRegex(ValueError, "must contain explicit origins"):
                runpy.run_path(str(APP_PATH))

    def test_allows_json_post_preflight(self):
        response, = self.preflights(LOCAL_ORIGIN, requested_headers="content-type")
        self.assert_origin_allowed(response, LOCAL_ORIGIN)
        methods = response.headers["access-control-allow-methods"].split(",")
        headers = response.headers["access-control-allow-headers"].lower().split(",")
        self.assertIn("POST", [method.strip() for method in methods])
        self.assertIn("content-type", [header.strip() for header in headers])
