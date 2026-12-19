
from pathlib import Path
from PIL import Image

project_dir = Path(__file__).resolve().parent.parent
color_dir = project_dir / "datasets" / "PlantVillage" / "raw" / "color"

print("Checking PlantVillage dataset...")

if not color_dir.exists():
    print("ERROR: Color image folder not found!")
    print("Expected:", color_dir)
    raise SystemExit(1)

classes = sorted(
    folder for folder in color_dir.iterdir()
    if folder.is_dir()
)

total_images = 0
valid_images = 0
invalid_images = 0

print("\nDisease categories:", len(classes))

for folder in classes:
    images = [
        path for path in folder.iterdir()
        if path.suffix.lower() in (".jpg", ".jpeg", ".png")
    ]

    total_images += len(images)

    for path in images:
        try:
            with Image.open(path) as image:
                image.verify()
            valid_images += 1
        except Exception:
            invalid_images += 1

    print(f"{folder.name}: {len(images)} images")

print("\nDATASET VERIFICATION")
print("Total images:", total_images)
print("Valid images:", valid_images)
print("Invalid images:", invalid_images)
