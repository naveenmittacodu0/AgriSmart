
def get_fertilizer_advice(crop, nitrogen, phosphorus, potassium, ph):
    """
    Initial rule-based fertilizer advisory.
    NPK values are assumed to be in kg/ha.
    These thresholds are illustrative and must be calibrated
    against local soil-test interpretation standards.
    """

    nutrients = {
        "Nitrogen": nitrogen,
        "Phosphorus": phosphorus,
        "Potassium": potassium
    }

    # General screening thresholds, not crop-specific fertilizer rates.
    thresholds = {
        "Nitrogen": 280,
        "Phosphorus": 22,
        "Potassium": 140
    }

    nutrient_status = {}
    deficiencies = []

    for nutrient, value in nutrients.items():
        if value < thresholds[nutrient]:
            nutrient_status[nutrient] = "Low"
            deficiencies.append(nutrient)
        else:
            nutrient_status[nutrient] = "Adequate"

    if ph < 5.5:
        ph_status = "Acidic"
    elif ph <= 7.5:
        ph_status = "Near neutral"
    else:
        ph_status = "Alkaline"

    suggestions = []

    if "Nitrogen" in deficiencies:
        suggestions.append(
            "Nitrogen is below the illustrative screening threshold. "
            "Consider a locally recommended nitrogen source after checking "
            "crop requirements and the soil-test report."
        )

    if "Phosphorus" in deficiencies:
        suggestions.append(
            "Phosphorus is below the illustrative screening threshold. "
            "Check the soil-test recommendation before selecting a "
            "phosphorus fertilizer."
        )

    if "Potassium" in deficiencies:
        suggestions.append(
            "Potassium is below the illustrative screening threshold. "
            "Check the soil-test recommendation before selecting a "
            "potassium fertilizer."
        )

    if not deficiencies:
        suggestions.append(
            "No NPK nutrient is below the illustrative screening thresholds. "
            "Avoid adding fertilizer without a crop-specific soil-test recommendation."
        )

    return {
        "success": True,
        "crop": crop,
        "npk_unit": "kg/ha",
        "nutrient_status": nutrient_status,
        "deficiencies": deficiencies,
        "soil_ph": ph,
        "soil_ph_status": ph_status,
        "fertilizer_suggestions": suggestions,
        "note": (
            "Preliminary screening only. Thresholds are illustrative, "
            "not validated fertilizer recommendations. Actual fertilizer "
            "rates depend on crop, soil-test method, location, and "
            "local agricultural recommendations."
        )
    }
