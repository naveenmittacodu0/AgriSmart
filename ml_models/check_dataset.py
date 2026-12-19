
import pandas as pd

file_path = "datasets/Crop_recommendation.csv"

df = pd.read_csv(file_path)

print("\nDATASET LOADED SUCCESSFULLY!")
print("\nDataset Shape:", df.shape)

print("\nColumn Names:")
print(df.columns.tolist())

print("\nFirst 5 Records:")
print(df.head())

print("\nMissing Values:")
print(df.isnull().sum())
