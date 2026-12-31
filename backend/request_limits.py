"""Request budgets and early admission for expensive API routes."""

import asyncio
from collections import OrderedDict
from dataclasses import dataclass
from math import ceil
from time import monotonic

from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from config import MAX_AUDIO_BODY_BYTES, MAX_DISEASE_BODY_BYTES

RATE_LIMIT_RESPONSE = {
    "description": "Request rate limit exceeded.",
    "headers": {"Retry-After": {"schema": {"type": "string"}, "description": "Delay in seconds or an HTTP date."}},
}
BUSY_RESPONSE = {
    "description": "Disease detection is busy.",
    "headers": {"Retry-After": {"schema": {"type": "integer"}, "description": "Seconds before retrying."}},
}
_DISEASE = ("POST", "/detect-disease")
_TRANSCRIPTION = ("POST", "/assistant/transcribe")


@dataclass(frozen=True)
class UploadPolicy:
    timeout: int
    worker: str
    job: str
    label: str
    busy: str


class RateLimiter:
    def __init__(self, window_seconds, max_entries):
        self.window_seconds = window_seconds
        self.max_entries = max_entries
        self._windows = OrderedDict()

    def retry_after(self, key, limit):
        # Called without awaiting on the server loop. Windows are ordered
        # by insertion because they all use the same lifetime.
        now = monotonic()
        while self._windows:
            oldest = next(iter(self._windows))
            expires_at, _ = self._windows[oldest]
            if expires_at > now:
                break
            self._windows.popitem(last=False)

        window = self._windows.get(key)
        if window is None:
            if len(self._windows) == self.max_entries:
                oldest_expiry, _ = next(iter(self._windows.values()))
                return ceil(oldest_expiry - now)
            window = (now + self.window_seconds, 0)
        expires_at, count = window
        if count >= limit:
            return ceil(expires_at - now)
        self._windows[key] = (expires_at, count + 1)
        return None


class RequestLimitsMiddleware:
    def __init__(self, app, settings):
        self.app = app
        self.limiter = RateLimiter(settings.rate_window_seconds, settings.rate_max_entries)
        self.uploads = {
            _DISEASE: UploadPolicy(
                settings.upload_timeout_seconds, "disease_worker",
                "disease_job", "Image", "Disease detection is busy. Try again shortly.",
            ),
            _TRANSCRIPTION: UploadPolicy(
                settings.transcription_upload_timeout_seconds, "transcription_worker",
                "transcription_job", "Audio", "Transcription is busy. Try again shortly.",
            ),
        }
        disease = ("disease", settings.disease_requests)
        assistant = ("assistant", settings.assistant_requests)
        weather = ("weather", settings.weather_requests)
        self.policies = {
            _DISEASE: disease,
            _TRANSCRIPTION: ("transcription", settings.transcription_requests),
            ("POST", "/assistant"): assistant,
            ("POST", "/weather-advisory"): weather,
            ("GET", "/weather"): weather,
            ("GET", "/weather/geocode"): weather,
            ("GET", "/weather/reverse-geocode"): weather,
        }

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]
        root = scope.get("root_path", "").rstrip("/")
        if root and path.startswith(root + "/"):
            path = path[len(root):]
        route = (scope["method"], path)
        policy = self.policies.get(route)
        if policy is not None:
            group, limit = policy
            # Use the address supplied by the server. Do not parse
            # forwarding headers from the request.
            client = scope.get("client")
            address = client[0] if client else "unknown"
            retry = self.limiter.retry_after((group, address), limit)
            if retry is not None:
                response = JSONResponse(
                    {"detail": "Too many requests. Try again later."},
                    status_code=429,
                    headers={"Retry-After": str(retry)},
                )
                return await response(scope, receive, send)

        if upload := self.uploads.get(route):
            max_bytes = MAX_DISEASE_BODY_BYTES if route == _DISEASE else MAX_AUDIO_BODY_BYTES
            return await self._handle_upload(scope, receive, send, upload, max_bytes)
        return await self.app(scope, receive, send)

    async def _handle_upload(self, scope, receive, send, upload, max_bytes):
        body_error = f"{upload.label} upload request is too large."
        try:
            declared_bytes = int(Headers(scope=scope).get("content-length", "0"))
        except ValueError:
            declared_bytes = 0
        if declared_bytes > max_bytes:
            response = JSONResponse({"detail": body_error}, status_code=413)
            return await response(scope, receive, send)

        worker = getattr(scope["app"].state, upload.worker)
        job = worker.admit()
        if job is None:
            response = JSONResponse(
                {"detail": upload.busy},
                status_code=503,
                headers={"Retry-After": "1"},
            )
            return await response(scope, receive, send)

        scope.setdefault("state", {})[upload.job] = job
        deadline = asyncio.get_running_loop().time() + upload.timeout
        received_bytes = 0

        async def receive_upload():
            nonlocal received_bytes
            try:
                async with asyncio.timeout_at(deadline):
                    message = await receive()
            except TimeoutError:
                raise HTTPException(status_code=408, detail=f"{upload.label} upload timed out.") from None
            if message["type"] == "http.request":
                received_bytes += len(message.get("body", b""))
                if received_bytes > max_bytes:
                    # The multipart parser closes partial files when receive
                    # fails. FastAPI renders this exception as JSON.
                    raise HTTPException(status_code=413, detail=body_error)
            return message

        try:
            await self.app(scope, receive_upload, send)
        finally:
            job.release()
