
from pathlib import Path

project_dir = Path(__file__).resolve().parent.parent
dataset_dir = project_dir / "datasets" / "PlantVillage"
splits_dir = dataset_dir / "splits"

all_paths = {}

for filename in ["color_train.txt", "color_test.txt"]:
    split_file = splits_dir / filename

    with open(split_file, "r", encoding="utf-8") as file:
        paths = [line.strip().replace("\\", "/").removeprefix("./")
                 for line in file if line.strip()]

    missing = []
    class_counts = {}

    for relative_path in paths:
        image_path = dataset_dir / relative_path

        if not image_path.is_file():
            missing.append(relative_path)
            continue

        class_name = Path(relative_path).parent.name
        class_counts[class_name] = class_counts.get(class_name, 0) + 1

    all_paths[filename] = set(paths)

    print(f"\n{filename}")
    print("Images listed:", len(paths))
    print("Existing images:", len(paths) - len(missing))
    print("Missing images:", len(missing))
    print("Classes found:", len(class_counts))

    if missing:
        print("First missing path:", missing[0])

overlap = all_paths["color_train.txt"] & all_paths["color_test.txt"]

print("\nFINAL CHECK")
print("Training/testing overlap:", len(overlap))
