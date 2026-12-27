"""MobileNetV2 preprocessing, ordered labels, and lazy model inference."""

from contextlib import closing
from pathlib import Path
from threading import Lock

import numpy as np
from PIL import Image

from config import PROJECT_ROOT

DISEASE_MODEL_PATH = (
    PROJECT_ROOT / "ml_models" / "plant_disease_model_v2.keras"
)

TRAIN_FILE = (
    PROJECT_ROOT
    / "datasets"
    / "PlantVillage"
    / "splits"
    / "color_train.txt"
)

# Keep exactly the same alphabetical class order used during training.
disease_classes = set()

with open(TRAIN_FILE, "r", encoding="utf-8") as file:
    for line in file:
        relative_path = line.strip()

        if relative_path:
            disease_classes.add(
                Path(relative_path).parent.name
            )

disease_classes = sorted(disease_classes)
disease_model = None
_model_load_lock = Lock()


def get_disease_model():
    global disease_model
    if disease_model is None:
        with _model_load_lock:
            if disease_model is None:
                import tensorflow as tf
                disease_model = tf.keras.models.load_model(DISEASE_MODEL_PATH)
    return disease_model


def predict_disease(image):
    # Preprocess exactly like the training pipeline
    with closing(image.resize((160, 160), Image.Resampling.LANCZOS)) as resized:
        image_array = np.array(resized, dtype=np.float32)

    import tensorflow as tf
    image_array = (
        tf.keras.applications.mobilenet_v2.preprocess_input(
            image_array
        )
    )

    image_array = np.expand_dims(
        image_array,
        axis=0
    )

    # Predict disease
    predictions = get_disease_model().predict(
        image_array,
        verbose=0
    )[0]

    top_indices = np.argsort(predictions)[::-1][:3]

    top_predictions = [
        {
            "disease": disease_classes[index],
            "confidence": round(
                float(predictions[index]) * 100, 2
            )
        }
        for index in top_indices
    ]

    return {
        "success": True,
        "predicted_disease": disease_classes[
            int(top_indices[0])
        ],
        "confidence": round(
            float(predictions[top_indices[0]]) * 100,
            2
        ),
        "top_predictions": top_predictions
    }
