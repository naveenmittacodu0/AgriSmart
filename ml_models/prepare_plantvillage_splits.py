
from pathlib import Path
from huggingface_hub import hf_hub_download

project_dir = Path(__file__).resolve().parent.parent
splits_dir = project_dir / "datasets" / "PlantVillage" / "splits"
splits_dir.mkdir(parents=True, exist_ok=True)

files = ["color_train.txt", "color_test.txt"]

for filename in files:
    downloaded_path = hf_hub_download(
        repo_id="mohanty/PlantVillage",
        filename=f"splits/{filename}",
        repo_type="dataset"
    )

    destination = splits_dir / filename
    destination.write_bytes(Path(downloaded_path).read_bytes())

    print(f"Saved: {destination}")

print("\nChecking split files...")

for filename in files:
    file_path = splits_dir / filename
    with open(file_path, "r", encoding="utf-8") as file:
        paths = [line.strip() for line in file if line.strip()]

    print(f"{filename}: {len(paths)} images")
