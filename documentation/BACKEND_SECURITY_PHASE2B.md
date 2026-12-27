# Backend security and resource limits

The backend still exposes the same routes through `main:app`. A disease upload uses one multipart file field named `file`. The decoder identifies the image from its bytes and accepts single-frame JPEG, PNG and WebP. Leave HEIC conversion and oversized-photo resizing to the client before upload. The Random Forest and MobileNetV2 models, label order and preprocessing are unchanged.

## Defaults

Export optional overrides in the backend process environment before startup. Invalid or nonpositive settings fail startup. These settings are read per app instance.

| Setting | Default | Behavior |
| --- | ---: | --- |
| `DISEASE_IMAGE_MAX_DIMENSION` | 8,000 | Maximum width or height in pixels |
| `DISEASE_IMAGE_MAX_PIXELS` | 24,000,000 | Maximum width × height. Pillow's decompression safety checks also apply |
| `DISEASE_WORKERS` | 1 | Maximum concurrent disease uploads and inference jobs per app process. Excess requests receive an immediate response |
| `DISEASE_UPLOAD_TIMEOUT_SECONDS` | 30 | Time to receive the disease request body, measured from admission |
| `API_RATE_WINDOW_SECONDS` | 60 | Fixed window starting with the first request in each client and endpoint group |
| `API_RATE_MAX_ENTRIES` | 4,096 | Maximum client and endpoint-group windows per process |
| `API_RATE_DISEASE_REQUESTS` | 20 | Disease request attempts per client per window |
| `API_RATE_ASSISTANT_REQUESTS` | 12 | Assistant request attempts per client per window |
| `API_RATE_WEATHER_REQUESTS` | 90 | Shared attempts per client for forecasts, location search, reverse geocoding and weather advisory |

The file limit is 10 MiB (10,485,760 bytes) and the full request limit is 10 MiB plus 64 KiB (10,551,296 bytes). The backend counts bytes read from the request stream even when the request has no declared length. Multipart parsing accepts one file and zero text fields. The parser's header limits still apply. Temporary files may be spooled during parsing and are closed on completion or parsing failure. The backend keeps no application-level copy of the uploaded image.

## Responses

| Status | Meaning |
| --- | --- |
| 400 | Empty, unidentified or corrupted image, malformed multipart, or extra multipart parts |
| 408 | The upload body did not arrive within the admission deadline |
| 413 | The request body, individual file, image dimensions or pixel count exceeded a limit |
| 415 | A recognized image format is unsupported, or the image has multiple frames |
| 422 | A required field such as `file` is missing, or request validation otherwise failed |
| 429 | The local request budget or rate-limiter storage is full. `Retry-After` gives the wait in seconds |
| 503 | Disease upload or inference capacity is occupied. `Retry-After` suggests retrying after one second |

Limit and image error bodies use the existing `{"detail": "..."}` shape. FastAPI validation retains its detail array. Existing provider failure mappings remain in place. The CORS origin policy and preflight behavior are preserved. Allowed browser clients can also read `Retry-After`.

## Deployment and mobile clients

- Limits are process-local and reset on restart. Multiple workers or replicas count independently and each can load its own models. Keep one disease worker on the demonstration laptop unless hardware measurements justify a higher setting.
- Rate limiting uses the ASGI client address. A shared NAT or proxy can make multiple users share a budget. In a proxy deployment, configure the server's trusted proxy addresses explicitly. Forwarded headers from arbitrary clients must not determine identity.
- The disease worker keeps its slot until the underlying job completes, even if the request task is cancelled. A running native decoder or TensorFlow call has no hard execution timeout. The upload deadline applies only to receiving the request body.
- Plan ingress connection and request-size limits and distributed enforcement separately if the service scales. JSON endpoints have their existing request validation and are outside the disease upload byte limit.
- An Expo app on a physical Android device can send the same multipart request using a LAN-reachable server address and the laptop's backend port. The phone and laptop need network reachability. Use supported photo formats, resize photos that exceed the limits, and respect `Retry-After` for 429 and busy 503 responses.
