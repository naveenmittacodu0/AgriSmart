# Machine Learning Model Notes

## Crop recommendation

- Artifact: `ml_models/crop_model.joblib`
- Training script: `ml_models/train_crop_model.py`
- Dataset: `datasets/Crop_recommendation.csv`
- Inputs: N, P, K, temperature, humidity, pH, rainfall
- Model: Random Forest classifier, 200 estimators, stratified 80/20 split, random state 42.
- The handoff reports 99.55% held-out accuracy. This has not been independently reproduced in this development pass and is not a field-performance guarantee.

## Plant disease detection

- Artifact used by API: `ml_models/plant_disease_model_v2.keras`
- Training script: `ml_models/train_plant_disease_v2.py`
- Dataset manifests: `datasets/PlantVillage/splits/color_train.txt` and `color_test.txt`
- Architecture: MobileNetV2 transfer learning, 160×160 RGB input, frozen ImageNet base, dropout and 38-class softmax output.
- The handoff reports 90.65% smoke-test validation accuracy. It is not official test-set accuracy. The official test split has not been evaluated in this pass.
- Model loading is deferred until the first disease-detection request.

## Advisory algorithms

Fertilizer and irrigation responses are rule-based screening results, not trained ML predictions. Their thresholds are illustrative and require local agronomic calibration before being used as prescriptions.

## Yield data and model evaluation

- Source: FAOSTAT QCL, *Crops and livestock products*, official annual national crop statistics. The archive covers production, area harvested, and yield; FAO identifies yield in hg/ha in catalog metadata. This project retains rows reported in kg/ha.
- Filtered file: `datasets/india_crop_yield_faostat.csv` (India, Element=Yield, kg/ha), 5,788 observations, 96 crop labels, years 1961–2024. FAOSTAT flags are retained because records may be official or estimated.
- Rebuild filtered file with `python ml_models/prepare_yield_data.py` after obtaining the source archive at `datasets/faostat_qcl.zip`.
- Source archive: [FAOSTAT QCL bulk archive](https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip). Catalog metadata describes official national statistics, potential estimates/imputation, 1961–2024 coverage, and CC BY 4.0 licensing: [FAOSTAT dataset catalog](https://data.fao.org/catalog/iso/d24a448b-3b62-4c09-8c1d-4a39bb599876).
- Evaluation experiment: random forest using crop and year, trained through 2019 and evaluated on 2020–2024 (5,318 train / 470 test rows), MAE 816 kg/ha and R² 0.983. A simple per-crop average over 2017–2019 scored MAE 764 kg/ha and R² 0.985 on the same split. Crop/year RF did not beat this baseline.
- Decision: no yield prediction endpoint/model is enabled. These are national annual statistics, not field-level observations, and the tested model did not outperform the baseline. High R² is largely influenced by yield scale differences among crops and should not be read as practical forecast quality.
