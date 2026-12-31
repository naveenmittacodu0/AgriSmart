"""Transcription contract, decoder limits and provider failures with local fixtures."""

import asyncio
from io import BytesIO
import os
from tempfile import SpooledTemporaryFile
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch
import wave

import av
from fastapi.testclient import TestClient
import httpx
from openai import APIConnectionError, AuthenticationError, RateLimitError
from openai._base_client import httpx2
import numpy as np

from config import MAX_AUDIO_BODY_BYTES, MAX_AUDIO_BYTES
from main import create_app
from services.groq_transcription import recognize_question, retry_after_header

ENDPOINT = "/assistant/transcribe"


def pcm(seconds=0.5, amplitude=1000):
    return (amplitude * np.sin(np.arange(int(16_000 * seconds)) * np.pi / 40)).astype("<i2")


def wav(seconds=0.5, amplitude=1000):
    output = BytesIO()
    with wave.open(output, "wb") as file:
        file.setparams((1, 2, 16_000, 0, "NONE", "not compressed"))
        file.writeframes(pcm(seconds, amplitude).tobytes())
    return output.getvalue()


def m4a(seconds=0.5):
    output = BytesIO()
    with av.open(output, "w", format="mp4") as container:
        stream = container.add_stream("aac", rate=16_000, options={"threads": "1"})
        stream.codec_context.layout = "mono"
        frame = av.AudioFrame.from_ndarray(pcm(seconds).reshape(1, -1), format="s16", layout="mono")
        frame.sample_rate = 16_000
        container.mux(stream.encode(frame))
        container.mux(stream.encode(None))
    return output.getvalue()


def upload(data=None, language="te"):
    return {
        "files": {"file": ("untrusted.dat", wav() if data is None else data, "application/octet-stream")},
        "data": {"language": language},
    }


def response(language="te"):
    return {"success": True, "text": "నేల తేమ ఎలా చూడాలి?", "language": language,
            "model": "whisper-large-v3-turbo", "provider": "Groq"}


class TranscriptionRouteTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"API_RATE_TRANSCRIPTION_REQUESTS": "100"}))
        self.recognize = self.enterContext(patch("routers.transcription.recognize_question", return_value=response()))
        self.client = self.enterContext(TestClient(create_app()))

    def test_accepts_expo_aac_and_passes_only_canonical_wav_to_provider(self):
        result = self.client.post(ENDPOINT, **upload(m4a()))
        self.assertEqual((result.status_code, result.json()), (200, response()))
        clean, language = self.recognize.await_args.args
        self.assertEqual(language, "te")
        with wave.open(BytesIO(clean)) as audio:
            self.assertEqual((audio.getnchannels(), audio.getframerate(), audio.getsampwidth()), (1, 16_000, 2))
            self.assertGreater(audio.getnframes(), 4800)

    def test_language_and_multipart_validation(self):
        self.assertEqual(self.client.post(ENDPOINT, **upload(language="fr")).status_code, 422)
        self.assertEqual(self.client.post(ENDPOINT, data={"language": "hi"}).status_code, 422)
        duplicate = [("language", (None, "en")), ("language", (None, "hi")), ("file", ("audio.wav", wav()))]
        self.assertEqual(self.client.post(ENDPOINT, files=duplicate).status_code, 400)
        self.recognize.assert_not_awaited()

    def test_content_size_duration_and_silence_limits(self):
        cases = (
            (b"", 400), (b"not audio", 415), (b"\0\0\0\x18ftypBad!", 400),
            (wav(30.01), 422), (m4a(30.1), 422), (wav(0.15), 422), (wav(amplitude=0), 422),
            (b"x" * (MAX_AUDIO_BYTES + 1), 413), (b"x" * MAX_AUDIO_BODY_BYTES, 413),
        )
        for content, status in cases:
            with self.subTest(status=status, size=len(content)):
                self.assertEqual(self.client.post(ENDPOINT, **upload(content)).status_code, status)
        self.recognize.assert_not_awaited()

    def test_accepts_maximum_duration_wav_and_closes_uploaded_file(self):
        files = []

        def spool(*args, **kwargs):
            item = SpooledTemporaryFile(*args, **kwargs)
            files.append(item)
            return item

        with patch("starlette.formparsers.SpooledTemporaryFile", side_effect=spool):
            self.assertEqual(self.client.post(ENDPOINT, **upload(wav(30))).status_code, 200)
        self.assertEqual(len(files), 1)
        self.assertTrue(files[0].closed)

    def test_client_limit_and_demo_budget_are_independent(self):
        with patch.dict(os.environ, {"API_RATE_TRANSCRIPTION_REQUESTS": "2", "TRANSCRIPTION_DAILY_BUDGET": "1"}):
            with TestClient(create_app()) as client:
                self.assertEqual(client.post(ENDPOINT, **upload()).status_code, 200)
                budget = client.post(ENDPOINT, **upload(), headers={"X-Forwarded-For": "198.51.100.1"})
                rate = client.post(ENDPOINT, **upload(), headers={"X-Forwarded-For": "198.51.100.2"})
        self.assertEqual((budget.status_code, rate.status_code), (429, 429))
        self.assertGreater(int(budget.headers["retry-after"]), 60)
        self.assertLessEqual(int(rate.headers["retry-after"]), 60)
        self.recognize.assert_awaited_once()


class AsyncTranscriptionTests(unittest.IsolatedAsyncioTestCase):
    async def test_partial_timeout_closes_spool_and_releases_admission(self):
        files = []

        def spool(*args, **kwargs):
            item = SpooledTemporaryFile(*args, **kwargs)
            files.append(item)
            return item

        async def body():
            yield b'--test\r\nContent-Disposition: form-data; name="file"; filename="voice.m4a"\r\n\r\nx'
            await asyncio.Event().wait()

        app = create_app()
        async with app.router.lifespan_context(app), httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test",
        ) as client:
            with (
                patch("request_limits.asyncio.timeout_at", side_effect=[asyncio.timeout(None), asyncio.timeout(0)]),
                patch("starlette.formparsers.SpooledTemporaryFile", side_effect=spool),
            ):
                result = await client.post(ENDPOINT, content=body(), headers={"content-type": "multipart/form-data; boundary=test"})
            self.assertEqual(result.status_code, 408)
            self.assertEqual(len(files), 1)
            self.assertTrue(files[0].closed)
            with patch("routers.transcription.recognize_question", return_value=response()):
                self.assertEqual((await client.post(ENDPOINT, **upload())).status_code, 200)

    async def test_provider_concurrency_and_cancellation(self):
        started = asyncio.Event()

        async def block(*_args):
            started.set()
            await asyncio.Event().wait()

        with patch.dict(os.environ, {"TRANSCRIPTION_WORKERS": "1"}):
            app = create_app()
        async with app.router.lifespan_context(app), httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test",
        ) as client:
            with patch("routers.transcription.recognize_question", side_effect=block) as recognize:
                first = asyncio.create_task(client.post(ENDPOINT, **upload()))
                try:
                    await asyncio.wait_for(started.wait(), timeout=5)
                    busy = await client.post(ENDPOINT, **upload())
                    self.assertEqual((busy.status_code, busy.headers["retry-after"]), (503, "1"))
                    self.assertEqual((await client.get("/health")).status_code, 200)
                    recognize.assert_awaited_once()
                finally:
                    first.cancel()
                    await asyncio.gather(first, return_exceptions=True)
            with patch("routers.transcription.recognize_question", return_value=response()):
                self.assertEqual((await client.post(ENDPOINT, **upload())).status_code, 200)

    def mock_provider(self):
        self.enterContext(patch.dict(os.environ, {"GROQ_API_KEY": "fixture-key", "GROQ_TRANSCRIPTION_MODEL": "fixture-whisper"}))
        constructor = self.enterContext(patch("services.groq_transcription.AsyncOpenAI"))
        create = AsyncMock()
        constructor.return_value.__aenter__.return_value.audio.transcriptions.create = create
        return constructor, create

    async def test_provider_contract_and_blank_or_noisy_results(self):
        constructor, create = self.mock_provider()
        for language in ("en", "te", "hi"):
            create.return_value = SimpleNamespace(text=" clean question ", segments=[])
            result = await recognize_question(b"canonical wav", language)
            self.assertEqual(result["text"], "clean question")
            self.assertEqual(result["language"], language)
            self.assertEqual(create.await_args.kwargs, {
                "file": ("recording.wav", b"canonical wav", "audio/wav"), "model": "fixture-whisper",
                "language": language, "response_format": "verbose_json", "temperature": 0,
            })
        self.assertEqual(constructor.call_args.kwargs["max_retries"], 0)
        for transcript, segments in ((" ... ", []), ("invented", [SimpleNamespace(no_speech_prob=0.9)]), ("x" * 2001, [])):
            create.return_value = SimpleNamespace(text=transcript, segments=segments)
            with self.assertRaisesRegex(Exception, "422:"):
                await recognize_question(b"canonical wav", "en")
        create.return_value = SimpleNamespace(text=None)
        with self.assertRaisesRegex(Exception, "502:"):
            await recognize_question(b"canonical wav", "en")

    async def test_safe_upstream_errors_and_retry_after(self):
        _, create = self.mock_provider()
        req = httpx2.Request("POST", "https://api.groq.com/openai/v1/audio/transcriptions")
        delay = "Wed, 31 Dec 2026 12:00:00 GMT"
        create.side_effect = RateLimitError("private diagnostic", response=httpx2.Response(
            429, request=req, headers={"Retry-After": delay},
        ), body=None)
        with self.assertRaisesRegex(Exception, "429:") as failure:
            await recognize_question(b"canonical wav", "hi")
        self.assertEqual(failure.exception.headers, {"Retry-After": delay})
        for error, status in (
            (AuthenticationError("secret", response=httpx2.Response(401, request=req), body=None), 503),
            (APIConnectionError(request=req), 502),
            (TimeoutError(), 504),
        ):
            create.side_effect = error
            with self.assertRaisesRegex(Exception, f"{status}:") as failure:
                await recognize_question(b"canonical wav", "te")
            self.assertNotIn("secret", str(failure.exception))
        self.assertIsNone(retry_after_header("3\r\nX-Foo: unsafe"))
