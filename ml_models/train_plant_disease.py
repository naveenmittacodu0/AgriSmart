
import os

# Limit CPU usage and memory pressure
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

from pathlib import Path
import tensorflow as tf
from tensorflow import keras
layers = keras.layers

# -----------------------------
# 1. PROJECT PATHS
# -----------------------------

PROJECT_DIR = Path(__file__).resolve().parent.parent
DATASET_DIR = PROJECT_DIR / "datasets" / "PlantVillage"
SPLITS_DIR = DATASET_DIR / "splits"
MODEL_DIR = PROJECT_DIR / "ml_models"

TRAIN_FILE = SPLITS_DIR / "color_train.txt"
TEST_FILE = SPLITS_DIR / "color_test.txt"

# -----------------------------
# 2. CONFIGURATION
# -----------------------------

IMAGE_SIZE = (160, 160)
BATCH_SIZE = 8
EPOCHS = 1
SEED = 42

tf.keras.utils.set_random_seed(SEED)

# -----------------------------
# 3. LOAD FILE PATHS
# -----------------------------

def load_split(filename):
    with open(filename, "r", encoding="utf-8") as file:
        paths = [
            line.strip().replace("\\", "/").removeprefix("./")
            for line in file if line.strip()
        ]

    image_paths = [
        str(DATASET_DIR / path)
        for path in paths
    ]

    labels = [
        Path(path).parent.name
        for path in paths
    ]

    return image_paths, labels


train_paths, train_labels = load_split(TRAIN_FILE)
test_paths, test_labels = load_split(TEST_FILE)

# Consistent class indices for both splits
class_names = sorted(set(train_labels) | set(test_labels))
class_to_index = {
    name: index for index, name in enumerate(class_names)
}

train_label_ids = [class_to_index[label] for label in train_labels]
test_label_ids = [class_to_index[label] for label in test_labels]

print("Training images:", len(train_paths))
print("Testing images:", len(test_paths))
print("Number of classes:", len(class_names))

# -----------------------------
# 4. IMAGE PREPROCESSING
# -----------------------------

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
            buffer_size=2000,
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
    train_paths,
    train_label_ids,
    training=True
)

test_dataset = create_dataset(
    test_paths,
    test_label_ids
)

# -----------------------------
# 5. MOBILE NET V2 MODEL
# -----------------------------

base_model = keras.applications.MobileNetV2(
    input_shape=(160, 160, 3),
    include_top=False,
    weights="imagenet"
)

# Freeze pretrained layers initially
base_model.trainable = False

inputs = keras.Input(shape=(160, 160, 3))

x = base_model(inputs, training=False)
x = layers.GlobalAveragePooling2D()(x)
x = layers.Dropout(0.2)(x)

outputs = layers.Dense(
    len(class_names),
    activation="softmax"
)(x)

model = keras.Model(inputs, outputs)

# -----------------------------
# 6. COMPILE MODEL
# -----------------------------

model.compile(
    optimizer=keras.optimizers.Adam(learning_rate=0.001),
    loss="sparse_categorical_crossentropy",
    metrics=["accuracy"]
)

model.summary()

# -----------------------------
# 7. SAVE CLASS NAMES
# -----------------------------

MODEL_DIR.mkdir(parents=True, exist_ok=True)

class_file = MODEL_DIR / "plant_disease_classes.txt"

with open(class_file, "w", encoding="utf-8") as file:
    file.write("\n".join(class_names))

# -----------------------------
# 8. TRAIN MODEL
# -----------------------------

print("\nStarting initial training...")

history = model.fit(
    train_dataset,
    validation_data=test_dataset,
    epochs=EPOCHS
)

# -----------------------------
# 9. SAVE MODEL
# -----------------------------

model_path = MODEL_DIR / "plant_disease_model.keras"
model.save(model_path)

print("\nMODEL TRAINING COMPLETED")
print("Model saved at:", model_path)

# -----------------------------
# 10. EVALUATE MODEL
# -----------------------------

loss, accuracy = model.evaluate(test_dataset)

print("\nTEST RESULTS")
print("Test Loss:", round(float(loss), 4))
print("Test Accuracy:", round(float(accuracy) * 100, 2), "%")
