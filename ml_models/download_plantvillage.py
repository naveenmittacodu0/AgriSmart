
from huggingface_hub import hf_hub_download
from pathlib import Path
import zipfile

print("Starting PlantVillage image download...")

# Project directories
project_dir = Path(__file__).resolve().parent.parent
dataset_dir = project_dir / "datasets" / "PlantVillage"

dataset_dir.mkdir(parents=True, exist_ok=True)

# Download actual image archive
archive_path = hf_hub_download(
    repo_id="mohanty/PlantVillage",
    filename="data.zip",
    repo_type="dataset"
)

print("\nImage archive downloaded successfully!")
print("Archive:", archive_path)

# Extract archive
print("\nExtracting image archive...")

with zipfile.ZipFile(archive_path, "r") as archive:
    archive.extractall(dataset_dir)

print("\nExtraction completed!")

# Locate color images
color_dir = dataset_dir / "raw" / "color"

if color_dir.exists():
    classes = [
        folder for folder in color_dir.iterdir()
        if folder.is_dir()
    ]

    print("\nPlantVillage images extracted successfully!")
    print("Disease classes:", len(classes))

    for folder in classes[:10]:
        print("-", folder.name)

else:
    print("\nExpected color folder not found.")
    print("Inspect the extracted directory:", dataset_dir)
