
from pathlib import Path

import numpy as np
import tensorflow as tf
from PIL import Image

# Project paths
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATASET_ROOT = PROJECT_ROOT / "datasets" / "PlantVillage"

MODEL_PATH = PROJECT_ROOT / "ml_models" / "plant_disease_model_v2.keras"
TRAIN_FILE = DATASET_ROOT / "splits" / "color_train.txt"

# Load trained model
print("Loading plant disease model...")
model = tf.keras.models.load_model(MODEL_PATH)

# Recreate the same sorted class order used during training
class_names = set()

with open(TRAIN_FILE, "r", encoding="utf-8") as file:
    for line in file:
        relative_path = line.strip()
        if relative_path:
            class_names.add(Path(relative_path).parent.name)

class_names = sorted(class_names)

# Ask for an image
image_path = input("\nEnter the full path of a leaf image: ").strip().strip('"')

if not Path(image_path).is_file():
    raise FileNotFoundError("Image file not found. Check the path.")

# Prepare image
image = Image.open(image_path).convert("RGB")
image = image.resize((160, 160))

image_array = np.array(image, dtype=np.float32)
image_array = tf.keras.applications.mobilenet_v2.preprocess_input(image_array)
image_array = np.expand_dims(image_array, axis=0)

# Predict
predictions = model.predict(image_array, verbose=0)[0]

top_indices = np.argsort(predictions)[::-1][:3]

print("\n========== DISEASE DETECTION RESULTS ==========")

for rank, index in enumerate(top_indices, start=1):
    print(
        f"{rank}. {class_names[index]} "
        f"- {predictions[index] * 100:.2f}%"
    )

print("===============================================")
print("Note: These are model confidence scores, not verified probabilities.")
