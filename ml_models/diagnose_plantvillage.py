
from pathlib import Path
from collections import Counter

PROJECT_DIR = Path(__file__).resolve().parent.parent
DATASET_DIR = PROJECT_DIR / "datasets" / "PlantVillage"
SPLITS_DIR = DATASET_DIR / "splits"

def get_class_counts(filename):
    split_path = SPLITS_DIR / filename

    with open(split_path, "r", encoding="utf-8") as file:
        paths = [
            line.strip().replace("\\", "/").removeprefix("./")
            for line in file if line.strip()
        ]

    labels = [Path(path).parent.name for path in paths]
    return Counter(labels)

train_counts = get_class_counts("color_train.txt")
test_counts = get_class_counts("color_test.txt")

all_classes = sorted(set(train_counts) | set(test_counts))

print("\n========== CLASS DISTRIBUTION ==========")
print(f"{'CLASS':<55} {'TRAIN':>8} {'TEST':>8}")

for class_name in all_classes:
    print(
        f"{class_name:<55} "
        f"{train_counts[class_name]:>8} "
        f"{test_counts[class_name]:>8}"
    )

print("\n========== SUMMARY ==========")
print("Training images:", sum(train_counts.values()))
print("Testing images:", sum(test_counts.values()))
print("Training classes:", len(train_counts))
print("Testing classes:", len(test_counts))
print("Classes missing from training:", set(test_counts) - set(train_counts))
print("Classes missing from testing:", set(train_counts) - set(test_counts))

print("\n========== CLASS BALANCE ==========")
print("Largest training class:", max(train_counts.values()))
print("Smallest training class:", min(train_counts.values()))
print("Largest testing class:", max(test_counts.values()))
print("Smallest testing class:", min(test_counts.values()))

print("\nDIAGNOSTIC COMPLETED")
