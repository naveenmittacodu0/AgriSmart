import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient

from main import create_app
from services import weather_service


class WeatherRefinementTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(weather_service, "_cache", {}))
        self.enterContext(patch.object(weather_service, "_last_reverse_call", 0.0))
        self.enterContext(patch.object(weather_service, "sleep"))
        self.client = self.enterContext(TestClient(create_app()))

    def reverse(self, latitude=16.5124, longitude=80.6534):
        return self.client.get("/weather/reverse-geocode", params={"latitude": latitude, "longitude": longitude})

    def test_reverse_returns_provider_components_and_queries_locality_detail(self):
        address = {"village": "Example Village", "town": "Example Town", "suburb": "Example Locality",
                   "state_district": "Example District", "state": "Example State", "country": "India"}
        with patch.object(weather_service, "_request_json", return_value={"address": address}) as fetch:
            response = self.reverse()
            cached = self.reverse(latitude=16.5123).json()
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["name"], "Example Village")
        self.assertEqual([body[part] for part in ("village", "town", "locality", "district", "state", "country")],
                         list(address.values()))
        self.assertEqual(body["lookup_status"], "resolved")
        self.assertEqual(cached["latitude"], 16.5123)
        fetch.assert_called_once()
        params = parse_qs(urlsplit(fetch.call_args.args[0]).query)
        self.assertEqual(params["zoom"], ["16"])
        self.assertEqual(params["lat"], ["16.512"])

    def test_reverse_without_a_village_uses_a_town_or_available_admin_area(self):
        with patch.object(weather_service, "_request_json", side_effect=[
            {"address": {"village": " ", "town": "Example Town", "county": "Example District"}},
            {"address": {"county": "Example District", "state": "Example State"}},
            {"address": {"road": "Example Street"}},
        ]):
            town, district, unnamed = [self.reverse(latitude=latitude).json() for latitude in (16, 17, 18)]
        self.assertEqual(town["name"], "Example Town")
        self.assertIsNone(town["village"])
        self.assertIsNone(town["country"])
        self.assertEqual(district["name"], "Example District")
        self.assertIsNone(district["locality"])
        self.assertIsNone(unnamed["name"])
        self.assertEqual(unnamed["lookup_status"], "not_found")

    def test_reverse_provider_failure_returns_coordinates_and_allows_recovery(self):
        with patch.object(weather_service, "_request_json", side_effect=[
            weather_service.WeatherProviderError("temporary failure"),
            {"address": {"locality": "Example Locality"}},
        ]) as fetch:
            failed = self.reverse().json()
            recovered = self.reverse().json()
            self.assertEqual(self.reverse(latitude=91).status_code, 422)
        self.assertEqual(failed["source"], "coordinates")
        self.assertEqual(failed["lookup_status"], "provider_unavailable")
        self.assertEqual(failed["latitude"], 16.5124)
        self.assertIsNone(failed["name"])
        self.assertEqual(recovered["name"], "Example Locality")
        self.assertEqual(fetch.call_count, 2)

    def test_advisory_http_accepts_optional_fields_and_reports_provider_failure(self):
        inputs = {"latitude": 16.51, "longitude": 80.65, "location_label": "Example"}
        forecast = {"current": {"temperature_2m": 38}, "hourly": {}, "daily": {"temperature_2m_max": [38]}}
        with patch("routers.weather.get_weather", side_effect=[forecast, weather_service.WeatherProviderError("offline")]):
            success = self.client.post("/weather-advisory", json=inputs)
            failed = self.client.post("/weather-advisory", json=inputs)
        self.assertEqual(success.status_code, 200)
        data = success.json()["advisory"]
        self.assertEqual(data["alerts"][0]["topic"], "Heat stress")
        self.assertTrue(data["tips"])
        self.assertIsNone(data["soil_context"]["soil_moisture_percent"])
        self.assertIsNone(data["suitability"]["crop"])
        self.assertEqual(failed.status_code, 502)
