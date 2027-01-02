# Food weights and estimates

These values describe the offline library in [the candidate source](https://github.com/aliasgar134/Daybloom/tree/4ab046e1314b367f21f33b10c1e020d42d644e47). A bowl, a cup and a slice can vary. In **Food diary → Add food**, choose the preparation that matches your meal. Check the grams beside the portion, enter the amount you ate, then review before saving. If you have a package label, use **Custom food** and enter its figures for one weighed serving. Leave unknown nutrients empty.

## Worked example

The example **Dal chawal** contains 150 g cooked rice, 125 g boiled lentils, 5 g ghee and 1 g cumin seeds. Their [source entries](../../src/data/common.json) have IDs 168878, 172421, 171314 and 170923.

| Ingredient | Energy per 100 g | Grams in this bowl | Contribution |
|---|---:|---:|---:|
| White rice, cooked | 130 kcal | 150 | 195 kcal |
| Lentils, boiled without salt | 116 kcal | 125 | 145 kcal |
| Ghee | 900 kcal | 5 | 45 kcal |
| Cumin seeds | 375 kcal | 1 | 3.75 kcal |
| **Bowl** | | **281** | **388.75 kcal** |

The diary rounds the bowl to **389 kcal** for display. Half a bowl weighs **140.5 g** and provides an estimated **194.375 kcal** before display rounding. The ghee record lacks potassium, so this recipe leaves potassium unknown. Other meals can still contribute a known subtotal to the daily report. Its coverage stays partial.

When preparing your own recipe, enter the weighed ingredients and the finished weight separately. Water can change the final weight and energy per gram. The calculation carries the entered nutrient totals through to the finished dish. It cannot account for discarded cooking liquid, extra oil or ingredients left out of the recipe.

## Example portions

Each row uses the complete listed portion, including all listed ingredients. Protein, carbohydrate, fat and fibre are in grams. The last column covers the ten tracked values below. Check the [ingredients](../../src/lib/food.ts) and packaging for allergens. For example, the banana milkshake includes cashews and the millet upma includes peanuts. The illustration cannot identify every ingredient.

| Dish | Portion | Weight (g) | kcal | Protein | Carbs | Fat | Fibre | Unavailable |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Dal chawal | 1 bowl | 281 | 389 | 15.5 | 67.9 | 6.1 | 10.6 | Potassium |
| Chai with milk & sugar | 1 cup | 185 | 69 | 2.5 | 9.1 | 2.6 | 0.0 | None |
| Curd rice | 1 bowl | 250 | 256 | 7.5 | 46.9 | 3.7 | 0.6 | None |
| Chana salad | 1 bowl | 209 | 219 | 11.5 | 37.7 | 3.3 | 10.4 | None |
| Moong dal khichdi | 1 bowl | 245 | 324 | 11.4 | 58.1 | 5.0 | 9.0 | Potassium |
| Sweet lassi | 1 glass | 260 | 191 | 8.5 | 21.7 | 8.1 | 0.0 | None |
| Jeera rice | 1 bowl | 162 | 254 | 4.5 | 44.5 | 5.9 | 0.8 | Potassium |
| Banana oats with milk | 1 bowl | 270 | 314 | 10.9 | 52.6 | 7.7 | 6.1 | None |
| Rajma chawal | 1 bowl | 366 | 434 | 16.6 | 77.8 | 6.4 | 11.7 | Potassium |
| Cucumber raita | 1 bowl | 178 | 86 | 4.7 | 8.1 | 4.2 | 0.4 | None |
| Mango lassi | 1 glass | 276 | 187 | 6.8 | 27.9 | 6.2 | 1.4 | None |
| Aloo matar | 1 bowl | 266 | 222 | 6.7 | 37.7 | 5.6 | 7.0 | Potassium |
| Kachumber salad | 1 bowl | 178 | 36 | 1.4 | 8.5 | 0.3 | 1.7 | None |
| Aloo chana chaat | 1 bowl | 217 | 213 | 9.1 | 41.0 | 2.2 | 8.2 | None |
| Millet and vegetable upma | 1 bowl | 220 | 318 | 10.1 | 46.1 | 10.8 | 5.1 | Potassium |
| Dal tadka | 1 bowl | 223 | 253 | 15.6 | 36.5 | 5.9 | 13.9 | Potassium |
| Egg roti roll | 1 roll | 160 | 290 | 14.3 | 34.5 | 10.4 | 3.8 | Vitamin C |
| Egg and toast | 1 plate | 82 | 158 | 10.3 | 14.2 | 6.4 | 1.9 | None |
| Peanut butter and banana toast | 1 slice | 108 | 230 | 8.2 | 30.9 | 9.5 | 4.3 | None |
| Banana milkshake | 1 glass | 330 | 279 | 9.8 | 36.4 | 11.9 | 2.9 | None |

## Source coverage

The [common foods](../../src/data/common.json) contain 55 rows and the [catalogue](../../src/data/catalog.json) contains 7,393 additional rows. The 7,448 unique USDA SR Legacy IDs have 13,524 named weights. **267 foods have no named portion.** For those, the picker offers an editable gram amount. The 100 g reference is a comparison unit. Select a weight before logging.

The figures below count the USDA rows only. Known includes measured or listed zeros. An absent nutrient stays unreported. An energy of zero can be a valid library value.

| Nutrient per 100 g | Known | Of those, zero | Missing |
|---|---:|---:|---:|
| Energy (kcal) | 7,448 | 36 | 0 |
| Protein (g) | 7,448 | 322 | 0 |
| Carbohydrate (g) | 7,448 | 2,134 | 0 |
| Fat (g) | 7,448 | 305 | 0 |
| Fibre (g) | 6,916 | 3,259 | 532 |
| Calcium (mg) | 7,363 | 221 | 85 |
| Iron (mg) | 7,368 | 222 | 80 |
| Potassium (mg) | 7,171 | 139 | 277 |
| Vitamin C (mg) | 6,991 | 3,786 | 457 |
| Sodium (mg) | 7,365 | 157 | 83 |

The 20 additional dishes use 82 ingredient references to the common foods. Seven include ghee with no potassium value. The egg roti roll uses a roti record with no vitamin C value. All 32 illustration IDs resolve to a food or example dish. The [artwork register](Artwork.md) documents each file and its source.

## Scope and reproducibility

On 2 January 2027 I checked the pinned JSON and recipe definitions independently in V8. The review covered ID uniqueness, valid labels and finite amounts, every ingredient link, each named weight and the 133,279 available nutrient and portion combinations. Scaling by the listed gram weight then converting back reproduced the source value within 0.00000001 of its original unit. This checks arithmetic and coverage. Recipes, brands, database entries and individual needs can vary.

The optional profile estimates maintenance needs for adults aged 19 and over using the 2023 US and Canadian equations. The separate BMI explanation starts at age 20. Neither calculation sets a weight-change prescription. A younger person can use the diary without a profile. The app does not adjust estimates for pregnancy, breastfeeding or a clinical nutrition plan.

To inspect the same inputs on Node 24 from the repository root, use the following read-only check. It also prints the per-portion amounts returned by the app’s functions.

```sh
node --experimental-strip-types --input-type=module <<'NODE'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dishes, keys, scale, validFood } from './src/lib/food.ts'

const rows = ['common', 'catalog'].flatMap(name =>
  JSON.parse(readFileSync('./src/data/' + name + '.json', 'utf8'))
)
const foods = [...rows, ...dishes]
assert.equal(rows.length, 7448)
assert.equal(dishes.length, 20)
assert.equal(new Set(foods.map(food => food.code)).size, foods.length)
assert.ok(foods.every(validFood))
assert.equal(rows.filter(food => !food.portions.length).length, 267)
let weights = 0, checked = 0
for (const food of rows) {
  for (const [, grams] of food.portions) {
    weights++
    const portion = scale(food.nut, grams)
    for (const key of keys) {
      if (food.nut[key] === undefined) {
        assert.equal(portion[key], undefined)
        continue
      }
      assert.ok(Math.abs(portion[key] * 100 / grams - food.nut[key]) < 1e-8)
      checked++
    }
  }
}
assert.equal(weights, 13524)
assert.equal(checked, 133279)
console.table(keys.map(key => ({
  key,
  known: rows.filter(food => food.nut[key] !== undefined).length,
  zero: rows.filter(food => food.nut[key] === 0).length,
  missing: rows.filter(food => food.nut[key] === undefined).length
})))
console.table(dishes.map(food => {
  const [unit, grams] = food.portions[0]
  return { name: food.name, unit, grams, ...scale(food.nut, grams) }
}))
NODE
```

The test cases in [foodArt.test.ts](../../tests/foodArt.test.ts) and [foodWellness.test.ts](../../tests/foodWellness.test.ts) cover illustration fallback, ambiguous names, portions, cooked yields, restore, and missing versus zero values. See [acceptance results](Acceptance.md) for the exact scope of executed tests.
