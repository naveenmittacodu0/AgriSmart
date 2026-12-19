
import os
import random
from pathlib import Path

import numpy as np
import tensorflow as tf
from sklearn.model_selection import train_test_split

# ---------------- SETTINGS ----------------

SEED = 42
IMAGE_SIZE = (160, 160)
BATCH_SIZE = 8
SMOKE_FRACTION = 0.20
EPOCHS = 1

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATASET_ROOT = PROJECT_ROOT / "datasets" / "PlantVillage"
TRAIN_FILE = DATASET_ROOT / "splits" / "color_train.txt"
MODEL_PATH = PROJECT_ROOT / "ml_models" / "plant_disease_model_v2.keras"

# ---------------- REPRODUCIBILITY ----------------

random.seed(SEED)
np.random.seed(SEED)
tf.random.set_seed(SEED)

# ---------------- LOAD TRAINING PATHS ----------------

if not TRAIN_FILE.exists():
    raise FileNotFoundError(f"Training split not found: {TRAIN_FILE}")

all_paths = []
all_labels = []

with open(TRAIN_FILE, "r", encoding="utf-8") as file:
    for line in file:
        relative_path = line.strip()
        if not relative_path:
            continue

        image_path = DATASET_ROOT / relative_path

        if image_path.exists():
            all_paths.append(str(image_path))
            all_labels.append(Path(relative_path).parent.name)

classes = sorted(set(all_labels))
class_to_index = {name: index for index, name in enumerate(classes)}
all_labels = np.array([class_to_index[label] for label in all_labels])

print("Total training images:", len(all_paths))
print("Number of classes:", len(classes))

# ---------------- SMALL SAMPLE ----------------

sample_paths, _, sample_labels, _ = train_test_split(
    all_paths,
    all_labels,
    train_size=SMOKE_FRACTION,
    random_state=SEED,
    stratify=all_labels
)

train_paths, val_paths, train_labels, val_labels = train_test_split(
    sample_paths,
    sample_labels,
    test_size=0.20,
    random_state=SEED,
    stratify=sample_labels
)

print("Smoke-test training images:", len(train_paths))
print("Smoke-test validation images:", len(val_paths))

# ---------------- IMAGE PIPELINE ----------------

def load_image(path, label):
    image = tf.io.read_file(path)
    image = tf.io.decode_jpeg(image, channels=3)
    image = tf.image.resize(image, IMAGE_SIZE)
    image = tf.keras.applications.mobilenet_v2.preprocess_input(image)
    return image, label


def create_dataset(paths, labels, training=False):
    dataset = tf.data.Dataset.from_tensor_slices((paths, labels))

    if training:
        dataset = dataset.shuffle(
            buffer_size=min(len(paths), 2000),
            seed=SEED
        )

    dataset = dataset.map(
        load_image,
        num_parallel_calls=2
    )

    dataset = dataset.batch(BATCH_SIZE)
    dataset = dataset.prefetch(1)

    return dataset


train_dataset = create_dataset(
    np.array(train_paths),
    train_labels,
    training=True
)

val_dataset = create_dataset(
    np.array(val_paths),
    val_labels
)

# ---------------- BUILD MODEL ----------------

base_model = tf.keras.applications.MobileNetV2(
    input_shape=(160, 160, 3),
    include_top=False,
    weights="imagenet"
)

base_model.trainable = False

inputs = tf.keras.Input(shape=(160, 160, 3))
x = base_model(inputs, training=False)
x = tf.keras.layers.GlobalAveragePooling2D()(x)
x = tf.keras.layers.Dropout(0.2)(x)
outputs = tf.keras.layers.Dense(
    len(classes),
    activation="softmax"
)(x)

model = tf.keras.Model(inputs, outputs)

model.compile(
    optimizer=tf.keras.optimizers.Adam(learning_rate=0.001),
    loss="sparse_categorical_crossentropy",
    metrics=["accuracy"]
)

model.summary()

# ---------------- TRAIN ----------------

history = model.fit(
    train_dataset,
    validation_data=val_dataset,
    epochs=EPOCHS
)

# ---------------- SAVE AND RELOAD ----------------

model.save(MODEL_PATH)
print("\nModel saved successfully:", MODEL_PATH)

loaded_model = tf.keras.models.load_model(MODEL_PATH)

print("Model loaded successfully!")
print("Output classes:", loaded_model.output_shape[-1])
print("\nSMOKE TEST COMPLETED SUCCESSFULLY!")
