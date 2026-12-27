"""Random Forest loading and crop recommendation inference."""

import joblib
import pandas as pd

from config import PROJECT_ROOT

CROP_MODEL_PATH = (
    PROJECT_ROOT / "ml_models" / "crop_model.joblib"
)

crop_bundle = joblib.load(CROP_MODEL_PATH)

crop_model = crop_bundle["model"]
feature_names = crop_bundle["features"]


def get_crop_names():
    return sorted(crop_model.classes_.tolist())


def predict_crop(features):
    input_data = pd.DataFrame(
        [[features[feature] for feature in feature_names]],
        columns=feature_names,
    )

    prediction = crop_model.predict(input_data)[0]
    probabilities = crop_model.predict_proba(input_data)[0]

    top_indices = probabilities.argsort()[::-1][:3]

    top_predictions = [
        {
            "crop": str(crop_model.classes_[index]),
            "confidence": round(
                float(probabilities[index]) * 100, 2
            )
        }
        for index in top_indices
    ]

    return {
        "success": True,
        "recommended_crop": str(prediction),
        "confidence": round(
            float(max(probabilities)) * 100, 2
        ),
        "top_recommendations": top_predictions
    }
