
from pathlib import Path
import tensorflow as tf
from tensorflow import keras

model = keras.Sequential([
    keras.Input(shape=(160, 160, 3)),
    keras.layers.GlobalAveragePooling2D(),
    keras.layers.Dense(38, activation="softmax")
])

save_path = Path(__file__).resolve().parent / "save_test.keras"

model.save(save_path)

print("MODEL SAVED SUCCESSFULLY!")
print("Saved at:", save_path)

loaded_model = keras.models.load_model(save_path)

print("MODEL LOADED SUCCESSFULLY!")
print("Output classes:", loaded_model.output_shape[-1])
