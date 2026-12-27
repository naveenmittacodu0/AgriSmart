"""Small, deterministic fixtures for the backend's request and resource limits."""

import asyncio
import io
import os
import sys
import unittest
from threading import Event, Lock, current_thread
from tempfile import SpooledTemporaryFile
from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from main import create_app
from request_limits import RateLimiter
from services import disease_inference, disease_worker
from services.weather_service import WeatherProviderError

LOCAL_ORIGIN = "http://localhost:5173"
PREDICTION = {
    "success": True,
    "predicted_disease": "fixture",
    "confidence": 100.0,
    "top_predictions": [{"disease": "fixture", "confidence": 100.0}],
}


def image_bytes(format="PNG", size=(8, 8), animated=False):
    with Image.new("RGB", size, "green") as image, io.BytesIO() as content:
        if animated:
            with Image.new("RGB", size, "red") as next_frame:
                image.save(content, format, save_all=True, append_images=[next_frame])
        else:
            image.save(content, format)
        return content.getvalue()


def upload(content):
    # Intentionally mismatched name and MIME type. Validation uses the bytes.
    return {"files": {"file": ("leaf.dat", content, "application/octet-stream")}}


class UploadTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {}, clear=True))
        self.predict = self.enterContext(
            patch("services.disease_inference.predict_disease", return_value=PREDICTION),
        )

    def test_jpeg_png_and_webp_are_decoded_as_rgb_and_closed(self):
        images = []

        def predict(image):
            self.assertEqual((image.mode, image.size), ("RGB", (8, 8)))
            images.append(image)
            return PREDICTION

        self.predict.side_effect = predict
        with TestClient(create_app()) as client:
            for format in ("JPEG", "PNG", "WEBP"):
                with self.subTest(format=format):
                    response = client.post("/detect-disease", **upload(image_bytes(format)))
                    self.assertEqual((response.status_code, response.json()), (200, PREDICTION))
        self.assertEqual(len(images), 3)
        for image in images:
            with self.assertRaises(ValueError):
                image.getpixel((0, 0))

    def test_invalid_uploads_never_start_model_work(self):
        cases = (
            (b"", 400),
            (b"not an image", 400),
            (image_bytes("PNG")[:-1], 400),
            (image_bytes("JPEG")[:-8], 400),
            (image_bytes("WEBP")[:-8], 400),
            (image_bytes("GIF"), 415),
            (image_bytes("WEBP", animated=True), 415),
            (image_bytes("PNG", animated=True), 415),
        )
        with TestClient(create_app()) as client, patch("services.disease_inference.get_disease_model") as load:
            for content, status in cases:
                with self.subTest(status=status, prefix=content[:8]):
                    response = client.post("/detect-disease", **upload(content))
                    self.assertEqual(response.status_code, status, response.text)
                    self.assertIsInstance(response.json()["detail"], str)
            self.assertEqual(client.get("/health").json()["disease_model"], "not_loaded")
        self.predict.assert_not_called()
        load.assert_not_called()

    def test_configured_dimension_and_pixel_limits(self):
        with patch.dict(os.environ, {"DISEASE_IMAGE_MAX_DIMENSION": "12", "DISEASE_IMAGE_MAX_PIXELS": "80"}):
            with TestClient(create_app()) as client:
                for size in ((13, 2), (10, 9)):
                    with self.subTest(size=size):
                        response = client.post("/detect-disease", **upload(image_bytes(size=size)))
                        self.assertEqual(response.status_code, 413)
        self.predict.assert_not_called()

    def test_pillow_decompression_warning_and_error_are_rejected(self):
        # Lower Pillow's thresholds so the two cases need only 8 by 8 pixels.
        with TestClient(create_app()) as client:
            for pillow_limit in (50, 20):
                with self.subTest(pillow_limit=pillow_limit), patch.object(Image, "MAX_IMAGE_PIXELS", pillow_limit):
                    response = client.post("/detect-disease", **upload(image_bytes()))
                    self.assertEqual(response.status_code, 413)
        self.predict.assert_not_called()

    def test_individual_file_limit_is_distinct_from_body_limit(self):
        with patch("routers.inference.MAX_IMAGE_BYTES", 32), TestClient(create_app()) as client:
            response = client.post("/detect-disease", **upload(b"x" * 33))
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.json()["detail"], "Image must be 10 MB or smaller.")
        self.predict.assert_not_called()

    def test_multipart_rejects_extra_files_and_fields(self):
        content = image_bytes()
        with TestClient(create_app()) as client:
            files = [("file", ("first.png", content)), ("extra", ("second.png", content))]
            for request in ({"files": files}, {**upload(content), "data": {"extra": "text"}}):
                with self.subTest(request=request.keys()):
                    self.assertEqual(client.post("/detect-disease", **request).status_code, 400)
        self.predict.assert_not_called()

    def test_unexpected_inference_error_does_not_expose_exception_message(self):
        self.predict.side_effect = RuntimeError("private diagnostic")
        with TestClient(create_app()) as client, self.assertLogs("routers.inference", level="ERROR") as logs:
            response = client.post("/detect-disease", **upload(image_bytes()))
        self.assertEqual((response.status_code, response.json()), (500, {"detail": "Disease detection failed."}))
        self.assertNotIn("private diagnostic", "\n".join(logs.output))


class AsyncSecurityTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {}, clear=True))

    async def test_stream_limit_with_absent_and_understated_content_length(self):
        app = create_app()
        prefix = b'--fixture\r\nContent-Disposition: form-data; name="file"; filename="leaf.png"\r\n\r\n'
        chunks = [prefix + b"x" * 30, b"x" * 80 + b"\r\n--fixture--\r\n"]

        async def stream():
            for chunk in chunks:
                yield chunk

        async with app.router.lifespan_context(app), httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test",
        ) as client:
            for declared in (None, "1", "129"):
                with self.subTest(declared=declared), patch("request_limits.MAX_DISEASE_BODY_BYTES", 128):
                    headers = {"content-type": "multipart/form-data; boundary=fixture", "origin": LOCAL_ORIGIN}
                    if declared is not None:
                        headers["content-length"] = declared
                    response = await client.post("/detect-disease", headers=headers, content=stream())
                    self.assertEqual((response.status_code, response.json()), (413, {"detail": "Image upload request is too large."}))
                    self.assertEqual(response.headers["access-control-allow-origin"], LOCAL_ORIGIN)
            # A partial-body failure must release admission for the next upload.
            with patch("services.disease_inference.predict_disease", return_value=PREDICTION):
                response = await client.post("/detect-disease", **upload(image_bytes()))
            self.assertEqual(response.status_code, 200)

    async def test_upload_timeout_releases_admission(self):
        app = create_app()
        files = []

        def spool(*args, **kwargs):
            file = SpooledTemporaryFile(*args, **kwargs)
            files.append(file)
            return file

        async def stalled_body():
            yield b'--fixture\r\nContent-Disposition: form-data; name="file"; filename="leaf.png"\r\n\r\nx'
            await asyncio.Event().wait()

        async with app.router.lifespan_context(app), httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test",
        ) as client:
            with (
                patch("request_limits.asyncio.timeout_at", side_effect=[asyncio.timeout(None), asyncio.timeout(0)]),
                patch("starlette.formparsers.SpooledTemporaryFile", side_effect=spool),
            ):
                response = await client.post(
                    "/detect-disease", content=stalled_body(),
                    headers={"content-type": "multipart/form-data; boundary=fixture"},
                )
            self.assertEqual((response.status_code, response.json()), (408, {"detail": "Image upload timed out."}))
            self.assertEqual(len(files), 1)
            self.assertTrue(files[0].closed)
            with patch("services.disease_inference.predict_disease", return_value=PREDICTION):
                self.assertEqual((await client.post("/detect-disease", **upload(image_bytes()))).status_code, 200)

    async def test_cancellation_keeps_running_job_admitted_and_other_routes_responsive(self):
        entered, finish, released = Event(), Event(), Event()
        original_release = disease_worker.DiseaseJob._release_after_work

        def release(job, future):
            original_release(job, future)
            released.set()

        def predict(_image):
            self.assertTrue(current_thread().name.startswith("disease"))
            entered.set()
            self.assertTrue(finish.wait(5))
            return PREDICTION

        app = create_app()
        async with app.router.lifespan_context(app), httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test",
        ) as client:
            with (
                patch.object(disease_worker.DiseaseJob, "_release_after_work", release),
                patch("services.disease_inference.predict_disease", side_effect=predict) as inference,
                patch("routers.weather.get_weather", return_value={"source": "fixture"}),
            ):
                task = asyncio.create_task(client.post("/detect-disease", **upload(image_bytes())))
                try:
                    self.assertTrue(await asyncio.to_thread(entered.wait, 5))
                    task.cancel()
                    with self.assertRaises(asyncio.CancelledError):
                        await task
                    busy = await client.post("/detect-disease", **upload(image_bytes()))
                    self.assertEqual((busy.status_code, busy.headers["retry-after"]), (503, "1"))
                    inference.assert_called_once()
                    for path in ("/health", "/crops", "/weather?latitude=17&longitude=78"):
                        with self.subTest(path=path):
                            self.assertEqual((await client.get(path)).status_code, 200)
                finally:
                    finish.set()
                    await asyncio.gather(task, return_exceptions=True)
                self.assertTrue(await asyncio.to_thread(released.wait, 5))
                self.assertEqual((await client.post("/detect-disease", **upload(image_bytes()))).status_code, 200)

    async def test_concurrent_first_requests_deserialize_once(self):
        entered, finish, both_requests = Event(), Event(), Event()
        lock = Lock()
        calls = 0
        original_get = disease_inference.get_disease_model
        probabilities = np.ones((1, len(disease_inference.disease_classes)))
        model = SimpleNamespace(predict=Mock(return_value=probabilities))

        def load(_path):
            entered.set()
            self.assertTrue(finish.wait(5))
            return model

        def get_model():
            nonlocal calls
            with lock:
                calls += 1
                if calls == 2:
                    both_requests.set()
            return original_get()

        loader = Mock(side_effect=load)
        keras = SimpleNamespace(
            models=SimpleNamespace(load_model=loader),
            applications=SimpleNamespace(mobilenet_v2=SimpleNamespace(preprocess_input=lambda image: image)),
        )
        with (
            patch.dict(os.environ, {"DISEASE_WORKERS": "2"}),
            patch.dict(sys.modules, {"tensorflow": SimpleNamespace(keras=keras)}),
            patch.object(disease_inference, "disease_model", None),
            patch.object(disease_inference, "get_disease_model", side_effect=get_model),
        ):
            app = create_app()
            async with app.router.lifespan_context(app), httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test",
            ) as client:
                tasks = [asyncio.create_task(client.post("/detect-disease", **upload(image_bytes()))) for _ in range(2)]
                try:
                    self.assertTrue(await asyncio.to_thread(entered.wait, 5))
                    self.assertTrue(await asyncio.to_thread(both_requests.wait, 5))
                    loader.assert_called_once()
                finally:
                    finish.set()
                    responses = await asyncio.gather(*tasks)
                self.assertEqual([response.status_code for response in responses], [200, 200])
                loader.assert_called_once_with(disease_inference.DISEASE_MODEL_PATH)
                self.assertEqual(model.predict.call_count, 2)


class RateLimitTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {}, clear=True))

    def test_window_expiration_and_bounded_state(self):
        limiter = RateLimiter(window_seconds=10, max_entries=2)
        with patch("request_limits.monotonic", return_value=100) as clock:
            self.assertIsNone(limiter.retry_after("first", 1))
            self.assertIsNone(limiter.retry_after("second", 1))
            clock.return_value = 103.2
            self.assertEqual(limiter.retry_after("first", 1), 7)
            self.assertEqual(limiter.retry_after("third", 1), 7)
            self.assertEqual(len(limiter._windows), 2)
            clock.return_value = 110
            self.assertIsNone(limiter.retry_after("third", 1))
            self.assertEqual(len(limiter._windows), 1)

    def test_forwarded_headers_do_not_override_client_and_preflight_is_exempt(self):
        with (
            patch.dict(os.environ, {"API_RATE_ASSISTANT_REQUESTS": "1"}),
            patch("services.groq_assistant.get_groq_settings", return_value=(None, "fixture")),
            TestClient(create_app()) as client,
        ):
            payload = {"question": "How should I check soil moisture?"}
            first = client.post("/assistant", json=payload, headers={"X-Forwarded-For": "198.51.100.1"})
            self.assertEqual(first.status_code, 503)
            second = client.post(
                "/assistant", json=payload,
                headers={"X-Forwarded-For": "198.51.100.2", "Forwarded": "for=198.51.100.2", "Origin": LOCAL_ORIGIN},
            )
            self.assertEqual(second.status_code, 429)
            self.assertGreater(int(second.headers["retry-after"]), 0)
            self.assertEqual(second.headers["access-control-allow-origin"], LOCAL_ORIGIN)
            self.assertIn("Retry-After", second.headers["access-control-expose-headers"])
            for origin, status in ((LOCAL_ORIGIN, 200), ("https://unlisted.example", 400)):
                result = client.options("/assistant", headers={"Origin": origin, "Access-Control-Request-Method": "POST"})
                self.assertEqual(result.status_code, status)
            for path in ("/health", "/openapi.json", "/docs"):
                self.assertEqual(client.get(path).status_code, 200)

    def test_weather_rate_limit_and_safe_provider_failure(self):
        with (
            patch.dict(os.environ, {"API_RATE_WEATHER_REQUESTS": "1"}),
            patch("routers.weather.get_weather", side_effect=WeatherProviderError("private diagnostic")) as forecast,
            patch("routers.weather.search_locations") as search,
            TestClient(create_app()) as client,
        ):
            first = client.get("/weather", params={"latitude": 17, "longitude": 78})
            self.assertEqual((first.status_code, first.json()), (502, {"detail": "Weather data is temporarily unavailable."}))
            second = client.get("/weather/geocode", params={"q": "Hyderabad"})
            self.assertEqual(second.status_code, 429)
        forecast.assert_called_once()
        search.assert_not_called()

    def test_disease_rate_limit_applies_before_inference(self):
        with (
            patch.dict(os.environ, {"API_RATE_DISEASE_REQUESTS": "1"}),
            patch("services.disease_inference.predict_disease", return_value=PREDICTION) as predict,
            TestClient(create_app()) as client,
        ):
            self.assertEqual(client.post("/detect-disease", **upload(image_bytes())).status_code, 200)
            self.assertEqual(client.post("/detect-disease", **upload(image_bytes())).status_code, 429)
        predict.assert_called_once()
