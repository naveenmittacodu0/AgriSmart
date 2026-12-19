
from pathlib import Path
from tensorflow import keras

project_dir = Path(__file__).resolve().parent.parent
model_path = project_dir / "ml_models" / "plant_disease_model.keras"

print("Loading trained model...")

model = keras.models.load_model(model_path)

print("\nTRAINED MODEL LOADED SUCCESSFULLY")
print("Input shape:", model.input_shape)
print("Output shape:", model.output_shape)
print("Total parameters:", model.count_params())

print("\nModel verification completed!")
