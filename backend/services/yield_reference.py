"""Historical national crop-yield observations from the local FAOSTAT CSV."""

import pandas as pd
from fastapi import HTTPException

from config import PROJECT_ROOT

YIELD_DATA_PATH = PROJECT_ROOT / "datasets" / "india_crop_yield_faostat.csv"
yield_data = pd.read_csv(YIELD_DATA_PATH) if YIELD_DATA_PATH.exists() else pd.DataFrame()


def get_yield_crops():
    if yield_data.empty:
        raise HTTPException(status_code=503, detail="Yield reference data is unavailable.")
    return {"crops": sorted(yield_data["crop"].dropna().unique().tolist())}


def get_yield_reference(crop: str):
    if yield_data.empty:
        raise HTTPException(status_code=503, detail="Yield reference data is unavailable.")
    crop = crop.strip()
    records = yield_data[yield_data["crop"].str.casefold() == crop.casefold()]
    if records.empty:
        raise HTTPException(status_code=404, detail="No yield observations found for that crop.")
    latest_year = int(records["year"].max())
    recent = records[records["year"] >= latest_year - 2].sort_values("year")
    return {
        "country": "India",
        "crop": str(recent.iloc[-1]["crop"]),
        "unit": "kg/ha",
        "years": [int(value) for value in recent["year"].tolist()],
        "annual_yields": [round(float(value), 1) for value in recent["yield_kg_ha"].tolist()],
        "reference_average": round(float(recent["yield_kg_ha"].mean()), 1),
        "source": "FAOSTAT QCL",
        "note": "Historical national average reference only, not a farm-level yield forecast. FAOSTAT observations may include estimates. Actual yield depends on location, season, management, and field conditions.",
    }
