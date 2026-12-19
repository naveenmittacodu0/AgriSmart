"""Extract India annual crop-yield observations from the FAOSTAT QCL archive."""
import csv
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = ROOT / "datasets" / "faostat_qcl.zip"
OUTPUT = ROOT / "datasets" / "india_crop_yield_faostat.csv"
MEMBER = "Production_Crops_Livestock_E_All_Data_(Normalized).csv"

with zipfile.ZipFile(ARCHIVE) as archive:
    with archive.open(MEMBER) as binary:
        rows = csv.DictReader(line.decode("utf-8-sig") for line in binary)
        kept = []
        for row in rows:
            if row["Area"] != "India" or row["Element"] != "Yield" or row["Unit"] != "kg/ha":
                continue
            try:
                year = int(row["Year"])
                value = float(row["Value"])
            except (TypeError, ValueError):
                continue
            if value <= 0:
                continue
            kept.append({
                "country": row["Area"],
                "crop": row["Item"],
                "year": year,
                "yield_kg_ha": value,
                "flag": row["Flag"],
            })

fields = ["country", "crop", "year", "yield_kg_ha", "flag"]
with OUTPUT.open("w", newline="", encoding="utf-8") as file:
    writer = csv.DictWriter(file, fieldnames=fields)
    writer.writeheader()
    writer.writerows(kept)

print(f"Saved {len(kept)} annual observations to {OUTPUT}")
