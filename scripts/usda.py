"""Build the bundled offline catalog with the Python standard library.

Run python3 scripts/usda.py /path/to/FoodData_Central_sr_legacy_food_csv_2018-04.zip
Data from USDA FoodData Central, SR Legacy (CC0). Exact download and source
links are included in README.md. The app makes no requests to USDA.
"""
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import zipfile

SOURCE = "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip"
DIGEST = "b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0"
DEST = Path(__file__).resolve().parent.parent / "src" / "data"
NUTRIENTS = {
    "1008": "kcal", "1003": "protein", "1005": "carb", "1004": "fat", "1079": "fiber",
    "1087": "calcium", "1089": "iron", "1092": "potassium", "1093": "sodium", "1162": "vitaminC",
}
# Editorial shortcuts reference USDA IDs and a preferred portion's published weight.
COMMON = {
    "173944": ("Banana", 118), "173424": ("Egg, hard-boiled", 50),
    "168878": ("White rice, cooked", 158), "171688": ("Apple, with skin", 182),
    "171477": ("Chicken breast, roasted", 140), "171844": ("Chapati or roti, plain", 68),
    "170894": ("Greek yogurt, plain nonfat", 170), "173904": ("Rolled oats, dry", 81),
    "171265": ("Whole milk", 244), "172421": ("Lentils, boiled without salt", 198),
    "172688": ("Whole wheat bread", 32), "170567": ("Almonds", 28.35),
    "171890": ("Black coffee, brewed", 237), "172470": ("Peanut butter, unsalted", 32),
    "171705": ("Avocado", 201), "175168": ("Salmon, cooked", 85),
    "173757": ("Chickpeas, boiled without salt", 164), "171845": ("Naan, plain", 90),
    "172475": ("Tofu, firm", 126), "169737": ("Pasta, cooked without salt", 124),
    "171675": ("Oatmeal, cooked in water", 234), "170393": ("Carrots, raw", None),
    "170379": ("Broccoli, raw", None), "169704": ("Brown rice, cooked", None),
    "171284": ("Yogurt, plain whole milk", 245), "171413": ("Olive oil", 13.5),
    "174852": ("Cola, regular", 370), "169097": ("Orange", 131),
    "171711": ("Blueberries", None), "167762": ("Strawberries", None),
    "168462": ("Spinach, raw", None), "173227": ("Black tea, brewed", 237),
    "174924": ("White bread", None), "169640": ("Honey", None),
    "168191": ("Medjool date", 24), "168483": ("Sweet potato, baked", None),
    "170187": ("Walnuts", 28.35), "169910": ("Mango", 165),
    "170093": ("Potato, baked with skin", 173), "170457": ("Tomatoes, raw", None),
    "169655": ("Sugar, granulated", 4.2), "171314": ("Ghee", None),
    "170000": ("Onion, raw", None), "174076": ("Whole wheat paratha, frozen", None),
    "174257": ("Mung beans, boiled without salt", None),
    "170923": ("Cumin seeds", None), "169997": ("Coriander leaves, raw", None),
    "175194": ("Red kidney beans, boiled without salt", None),
    "170438": ("Potatoes, boiled in skin without salt", None),
    "168409": ("Cucumber, raw with peel", None),
    "168871": ("Millet, cooked", None),
    "168156": ("Lime juice, fresh", None),
    "170162": ("Cashews, raw", None),
    "173806": ("Peanuts, dry-roasted without salt", None),
    "170420": ("Green peas, boiled without salt", None),
}

def foods(src):
    if hashlib.sha256(src.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the SR Legacy archive from " + SOURCE)
    with zipfile.ZipFile(src) as archive:
        def rows(name):
            key = next(n for n in archive.namelist() if n.endswith("/" + name + ".csv"))
            with archive.open(key) as handle:
                yield from csv.DictReader(io.TextIOWrapper(handle, "utf-8-sig"))

        result = {}
        for row in rows("food"):
            code = row["fdc_id"]
            category = int(row["food_category_id"] or 0)
            if category in (3, 27):  # infant and quality-control products
                continue
            name = re.sub(r"\s*\(includes foods for USDA.*$", "", row["description"], flags=re.I).strip()
            result[code] = {"code":code, "name":COMMON.get(code, (name,))[0], "group":category,
                            "nut":{}, "portions":[]}
        for row in rows("food_nutrient"):
            key = NUTRIENTS.get(row["nutrient_id"])
            item = result.get(row["fdc_id"])
            if item and key and row["amount"] != "":
                value = float(row["amount"])
                if value >= 0:
                    item["nut"][key] = int(value) if value.is_integer() else value
        for row in rows("food_portion"):
            code = row["fdc_id"]
            if code not in result or not row["gram_weight"] or not row["amount"]:
                continue
            amount = float(row["amount"])
            grams = float(row["gram_weight"])
            measure = row["modifier"].strip()
            if not (amount > 0 and 0 < grams <= 5000 and measure):
                continue
            if code in COMMON:
                measure = re.sub(r'^(extra small|small|medium|large|extra large|fruit) \(.*$', r'\1', measure)
                measure = measure.split(", NS as")[0]
            portion = [str(amount).rstrip("0").rstrip(".") + " " + measure, grams]
            options = result[code]["portions"]
            if portion not in options and not measure.lower().startswith("nlea"):
                if code in COMMON and grams == COMMON[code][1]:
                    options.insert(0,portion)
                else:
                    options.append(portion)
        return {k:v for k,v in result.items() if all(key in v["nut"] for key in ("kcal","protein","carb","fat"))}

def save(name, rows):
    lines = [json.dumps(row,ensure_ascii=False,separators=(",",":")) for row in rows]
    (DEST / (name + ".json")).write_text("[\n" + ",\n".join(lines) + "\n]\n",encoding="utf-8")
    print(name,len(lines))

if __name__ == "__main__":
    data = foods(Path(sys.argv[1]))
    DEST.mkdir(exist_ok=True)
    save("common", [data[code] for code in COMMON])
    save("catalog", [item for code,item in data.items() if code not in COMMON])
