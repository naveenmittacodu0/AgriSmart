"""Windows CPU smoke benchmark: run with backend/.venv/Scripts/python.exe -B.

Uses a single loopback Uvicorn process, sequential requests, and a synthetic
image. Results characterize this run, not model accuracy or production capacity.
"""

import argparse
import csv
import ctypes
import io
import json
import os
import platform
import socket
import statistics
import threading
import time
from pathlib import Path
from types import SimpleNamespace


def working_set_mib():
    """Read the current Windows process working set, not peak or private bytes."""
    class Counters(ctypes.Structure):
        _fields_ = [
            ("size", ctypes.c_uint32),
            ("faults", ctypes.c_uint32),
            ("peak_working_set", ctypes.c_size_t),
            ("working_set", ctypes.c_size_t),
            ("other_counters", ctypes.c_size_t * 6),
        ]

    counters = Counters()
    counters.size = ctypes.sizeof(counters)
    get_info = ctypes.windll.psapi.GetProcessMemoryInfo
    get_info.argtypes = (ctypes.c_void_p, ctypes.POINTER(Counters), ctypes.c_uint32)
    if not get_info(-1, ctypes.byref(counters), counters.size):
        raise ctypes.WinError()
    return round(counters.working_set / 1024 ** 2, 1)


def milliseconds(start):
    return (time.perf_counter() - start) * 1000


def summary(values):
    return {
        "n": len(values),
        "min_ms": round(min(values), 2),
        "median_ms": round(statistics.median(values), 2),
        "max_ms": round(max(values), 2),
    }


def install_provider_fixtures():
    def blocked(*_args, **_kwargs):
        raise AssertionError("Live provider access is disabled in this utility")

    from routers import weather
    from services import groq_assistant, weather_service

    weather_service.urlopen = blocked
    weather.search_locations = lambda _query: []
    weather.reverse_geocode = lambda lat, lon: {
        "latitude": lat, "longitude": lon, "name": "Benchmark fixture",
        "source": "local fixture",
    }
    weather.get_weather = lambda lat, lon: {
        "latitude": lat, "longitude": lon, "timezone": "UTC",
        "current": {"temperature_2m": 24, "weather_code": 0},
        "hourly": {"time": []},
        "daily": {"time": [], "temperature_2m_max": [], "temperature_2m_min": []},
        "source": "local fixture", "cache": "fixture",
    }
    answer = SimpleNamespace(choices=[
        SimpleNamespace(message=SimpleNamespace(content="Local assistant fixture."))
    ])
    groq_assistant.OpenAI = lambda **_kwargs: SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **_kw: answer)),
        close=lambda: None,
    )
    os.environ["GROQ_API_KEY"] = "local-benchmark-placeholder"


def crop_inputs(path, features):
    samples = {}
    with path.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            label = row.pop("label")
            if label in {"rice", "maize", "chickpea"} and label not in samples:
                samples[label] = {name: float(row[name]) for name in features}
    assert set(samples) == {"rice", "maize", "chickpea"}
    return samples


def synthetic_image(image_module, draw_module, image_format):
    image = image_module.new("RGB", (232, 176), "beige")
    draw = draw_module.Draw(image)
    draw.ellipse((32, 30, 200, 150), fill="forestgreen")
    draw.line((36, 90, 195, 90), fill="limegreen", width=3)
    draw.ellipse((120, 61, 134, 74), fill="sienna")
    content = io.BytesIO()
    image.save(content, format=image_format)
    return content.getvalue()


def run_checks(client, repeats, startup_ms):
    import numpy as np
    from PIL import Image, ImageDraw

    from config import MAX_IMAGE_BYTES, PROJECT_ROOT
    from services import crop_inference, disease_inference

    def timed_post(path, **payload):
        start = time.perf_counter()
        response = client.post(path, **payload)
        elapsed = milliseconds(start)
        response.raise_for_status()
        return response.json(), elapsed

    def upload(content):
        return {"files": {"file": ("synthetic-leaf.png", content, "image/png")}}

    rf_model = crop_inference.crop_model
    features = list(crop_inference.feature_names)
    assert list(rf_model.feature_names_in_) == features
    crop_classes = rf_model.classes_.tolist()
    rf_timings = []
    predict_proba = rf_model.predict_proba

    def record_crop(frame):
        start = time.perf_counter()
        probabilities = predict_proba(frame)
        rf_timings.append(milliseconds(start))
        assert frame.dtypes.astype(str).tolist() == ["float64"] * len(features)
        assert probabilities.shape == (1, len(crop_classes))
        assert np.all(np.isfinite(probabilities)) and np.all((probabilities >= 0) & (probabilities <= 1))
        assert np.isclose(probabilities.sum(), 1)
        return probabilities

    rf_model.predict_proba = record_crop
    initial_health = client.get("/health").json()
    assert initial_health["crop_model"] == "loaded" and initial_health["disease_model"] == "not_loaded"
    assert client.get("/docs").status_code == 200
    assert "/detect-disease" in client.get("/openapi.json").json()["paths"]
    assert client.get("/crops").json()["crops"] == sorted(crop_classes)
    samples = crop_inputs(PROJECT_ROOT / "datasets" / "Crop_recommendation.csv", features)
    crop_times = []
    crop_results = {}
    for label, sample in [*samples.items(), *(list(samples.items()) * repeats)]:
        result, elapsed = timed_post("/recommend-crop", json=sample)
        assert set(result) == {"success", "recommended_crop", "confidence", "top_recommendations"}
        assert result["success"] and result["recommended_crop"] in crop_classes
        assert len(result["top_recommendations"]) == 3
        assert all(item["crop"] in crop_classes and 0 <= item["confidence"] <= 100
                   for item in result["top_recommendations"])
        crop_times.append(elapsed)
        crop_results.setdefault(label, result)
    valid = samples["rice"]
    invalid_crop = {
        key: client.post("/recommend-crop", json={**valid, key: value}).status_code
        for key, value in {"N": -1, "temperature": 71, "humidity": 101, "ph": 15,
                           "rainfall": -1, "P": "invalid"}.items()
    }
    assert set(invalid_crop.values()) == {422}

    image = synthetic_image(Image, ImageDraw, "PNG")
    invalid_images = {
        "empty": (b"", 400),
        "unrecognized": (b"not an image", 400),
        "GIF": (synthetic_image(Image, ImageDraw, "GIF"), 415),
        "above_byte_limit": (b"x" * (MAX_IMAGE_BYTES + 1), 413),
    }
    for name, (content, expected) in invalid_images.items():
        response = client.post("/detect-disease", **upload(content))
        assert response.status_code == expected, (name, response.text)
    assert client.get("/health").json()["disease_model"] == "not_loaded"

    load_times = []
    disease_timings = []
    model_info = {}
    load_memory = {}
    get_model = disease_inference.get_disease_model

    def record_load():
        if disease_inference.disease_model is not None:
            return get_model()
        load_memory["before_deserialize"] = working_set_mib()
        start = time.perf_counter()
        model = get_model()
        load_times.append(milliseconds(start))
        load_memory["after_deserialize"] = working_set_mib()
        model_info.update(input_shape=model.input_shape, output_shape=model.output_shape)
        assert model.input_shape == (None, 160, 160, 3)
        assert model.output_shape == (None, len(disease_inference.disease_classes))
        predict = model.predict

        def record_prediction(batch, **kwargs):
            assert batch.shape == (1, 160, 160, 3) and batch.dtype == np.float32
            assert np.all(np.isfinite(batch)) and batch.min() >= -1 and batch.max() <= 1
            start = time.perf_counter()
            probabilities = predict(batch, **kwargs)
            disease_timings.append(milliseconds(start))
            assert probabilities.shape == (1, len(disease_inference.disease_classes))
            assert np.all(np.isfinite(probabilities)) and np.all((probabilities >= 0) & (probabilities <= 1))
            assert np.isclose(probabilities.sum(), 1)
            return probabilities

        model.predict = record_prediction
        return model

    disease_inference.get_disease_model = record_load
    before = working_set_mib()
    disease_result, cold_disease = timed_post("/detect-disease", **upload(image))
    after_first = working_set_mib()
    assert set(disease_result) == {"success", "predicted_disease", "confidence", "top_predictions"}
    assert disease_result["success"] and len(disease_result["top_predictions"]) == 3
    assert all(item["disease"] in disease_inference.disease_classes and 0 <= item["confidence"] <= 100
               for item in disease_result["top_predictions"])
    warmed_disease = [timed_post("/detect-disease", **upload(image))[1] for _ in range(repeats)]
    assert client.get("/health").json()["disease_model"] == "loaded"
    assert len(load_times) == 1
    label_file = PROJECT_ROOT / "ml_models" / "plant_disease_classes.txt"
    assert label_file.read_text(encoding="utf-8").splitlines() == disease_inference.disease_classes

    fertilizer, _ = timed_post("/fertilizer-advice", json={
        "crop": "rice", "nitrogen": 90, "phosphorus": 42, "potassium": 43, "ph": 6.5,
    })
    irrigation, _ = timed_post("/irrigation-advice", json={
        "crop": "rice", "temperature": 29, "humidity": 60,
        "soil_moisture": 20, "rainfall_mm_7d": 0,
    })
    assert fertilizer["success"] and irrigation["success"]
    yield_crops = client.get("/yield-crops").json()["crops"]
    reference = client.get("/yield-reference", params={"crop": yield_crops[0]})
    reference.raise_for_status()
    assert reference.json()["source"] == "FAOSTAT QCL"
    forecast = client.get("/weather", params={"latitude": 17.4, "longitude": 78.5})
    assert forecast.json()["source"] == "local fixture"
    assistant, _ = timed_post("/assistant", json={"question": "How should I check soil moisture?"})
    assert assistant["answer"] == "Local assistant fixture."

    return {
        "platform": platform.platform(),
        "logical_cpus": os.cpu_count(),
        "startup_to_health_ms": round(startup_ms, 2),
        "crop_features": features,
        "crop_classes": crop_classes,
        "dataset_row_smoke_results": crop_results,
        "rf_cold_predict_proba_ms": round(rf_timings[0], 2),
        "rf_warm_predict_proba": summary(rf_timings[1:]),
        "crop_cold_http_ms": round(crop_times[0], 2),
        "crop_warm_http": summary(crop_times[1:]),
        "invalid_crop_statuses": invalid_crop,
        "invalid_image_statuses": {name: expected for name, (_, expected) in invalid_images.items()},
        "disease_model": model_info,
        "disease_smoke_result": disease_result,
        "ordered_disease_labels": disease_inference.disease_classes,
        "disease_load_ms": round(load_times[0], 2),
        "disease_cold_predict_ms": round(disease_timings[0], 2),
        "disease_cold_http_ms": round(cold_disease, 2),
        "disease_warm_predict": summary(disease_timings[1:]),
        "disease_warm_http": summary(warmed_disease),
        "working_set_mib": {
            "before_disease": before, **load_memory, "after_first_disease": after_first,
            "after_warmed_requests": working_set_mib(),
        },
        "other_http_checks": ["docs", "schema", "health", "crops", "fertilizer",
                              "irrigation", "historical yield", "mock weather", "mock assistant"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repeats", type=int, choices=range(1, 11), default=5)
    parser.add_argument("--serve", action="store_true", help="Serve fixtures on 127.0.0.1:8000 without benchmarking.")
    args = parser.parse_args()
    if os.name != "nt":
        parser.error("This utility measures Windows process working sets.")
    start = time.perf_counter()
    os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
    os.environ.pop("CORS_ORIGINS", None)

    import httpx
    import uvicorn
    import main as api

    install_provider_fixtures()
    if args.serve:
        uvicorn.run(api.app, host="127.0.0.1", port=8000)
        return

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(api.app, log_level="warning", access_log=False))
        worker = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        worker.start()
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False, timeout=120) as client:
                while not server.started:
                    if not worker.is_alive() or milliseconds(start) > 120_000:
                        raise RuntimeError("Loopback Uvicorn did not start")
                    time.sleep(0.01)
                client.get("/health").raise_for_status()
                startup_ms = milliseconds(start)
                print(json.dumps(run_checks(client, args.repeats, startup_ms), indent=2))
        finally:
            server.should_exit = True
            worker.join(timeout=10)
            if worker.is_alive():
                raise RuntimeError("Loopback Uvicorn did not stop cleanly")


if __name__ == "__main__":
    main()
