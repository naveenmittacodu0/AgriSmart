"""Preliminary irrigation screening for reported field conditions."""


def get_irrigation_advice(*, crop, temperature, humidity, rainfall_mm_7d, soil_moisture):
    if soil_moisture < 25 and rainfall_mm_7d < 10:
        recommendation = "Check the root zone and consider irrigation soon."
        status = "Consider irrigation"
    elif soil_moisture < 40 and rainfall_mm_7d < 20:
        recommendation = "Recheck soil moisture soon; irrigation may be needed."
        status = "Monitor"
    else:
        recommendation = "Recent rain or reported soil moisture suggests no immediate irrigation signal. Recheck the field."
        status = "No immediate signal"

    if temperature >= 35 and humidity <= 35:
        recommendation += " High heat and low humidity can increase water loss."

    return {
        "success": True,
        "crop": crop.strip(),
        "status": status,
        "recommendation": recommendation,
        "note": "Screening guidance only. Soil-moisture thresholds are illustrative, not crop- or soil-calibrated. Check root-zone conditions and local agronomic guidance before irrigating.",
    }
