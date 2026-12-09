# Recipe Scaler

**Live:** https://afonsobranco.github.io/recipe-scaler/

A kitchen helper for the phone: paste a recipe, scale it, see cups and spoons in grams and ml, and run several timers at once.

- **Paste a recipe** in English or Portuguese. Each line is read as amount, unit and ingredient: `1 1/2 cups flour`, `½ tsp salt`, `200g açúcar`, `2 colheres de sopa de azeite`, `3 ovos`, ranges like `2-3` or `2 a 3`, comma or dot decimals and unicode fractions. Lines with no amount ("salt to taste", "sal q.b.") are never scaled. Tap the pencil on a line to fix how it was read (amount, unit, name, and which ingredient to weigh it as).
- **Scale** by servings (4 → 6), by a factor (½×, 1½×, 2×, custom), by an ingredient ("I only have 300 g of flour", across cups and grams too) or by tin size (round, square or rectangular, by area).
- **Convert:** grams and ml by default, or the original units. Cup standard: US 236,6 ml, metric 250 ml or imperial 284 ml (fl oz and pints follow it). tbsp 15 ml, tsp 5 ml. Cups and spoons become grams with a density table of about 80 ingredients, with Portuguese names as aliases; liquids stay in ml. Rounded for the kitchen (118,3 g → 120 g), eggs to whole or "+ ½ beaten". Oven temperatures in steps get °C/°F next to them.
- **Quick converter** for one amount ("3/4 cup butter" → g) and an **oven converter** (°F, °C, gas mark, fan-oven adjustment).
- **Saved recipes** with servings, steps, notes and tags; search; JSON export/import (merge or replace, with a preview). Share a scaled ingredient list with the Web Share API or copy it.
- **Photos:** upload a photo for a recipe (on a phone, the camera works too); it's cropped to a square thumbnail and shown on the saved list. A recipe without a photo gets a cover drawn from it: a food emoji picked from the name, tags or ingredients (🍰 bolo, 🐟 bacalhau, 🍲 sopa…) on its own colour. Photos are kept in IndexedDB on the device and included in JSON backups.
- **Kitchen timers:** several named timers at once, presets, pause, +1 min, reset. Times are stored as end timestamps, so they stay right after a reload or in the background. A loud repeating alarm with vibration until you stop it, Screen Wake Lock while one runs, a notification when one ends (if allowed), and a timer button on any step that mentions a time ("bake for 25 minutes", "cozer 40 minutos").
- Installable PWA that works fully offline; light and dark mode (follows the system, with a toggle); phone-first. No network calls.

Data lives in `localStorage` under keys prefixed `recipe-scaler-` (the origin is shared with other tools on afonsobranco.github.io). Photos live in an IndexedDB database named `recipe-scaler`.

## Google Drive sync

Optional, off until you connect it from the sync chip in the header. It uses the shared [Tuna Sync](https://github.com/afonsobranco/afonsobranco.github.io/tree/main/sync) module from the hub, which keeps a copy in your own Google Drive (the hidden app folder) and nowhere else. Every photo is stored there as its own file, named by its SHA-256, so a photo is uploaded once and an edit uploads only the small JSON. If both devices changed, the app asks which version to keep. The app works the same without it, offline, or if the sync script can't load. The manual backup is unchanged.

Synced: saved recipes, their photos, and the unit settings (g/ml or original, cup size, oven scale). Not synced: the recipe you're working on until you save it, kitchen timers, theme.

## Densities and sources

All cup and spoon weights are **approximate**: how you fill a cup changes the weight of flour by up to 20%. Checked on 2026-12-04.

- **King Arthur Baking, [Ingredient Weight Chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart):** flours, starches, sugars, syrups, butter, cocoa, chocolate, nuts, seeds, grains, dried fruit, cheeses, spreads, salt, leaveners and yeast (e.g. 1 cup all-purpose flour = 120 g, 1 cup sugar = 198 g, ½ cup butter = 113 g).
- **USDA [FoodData Central](https://fdc.nal.usda.gov/)** (SR Legacy household portions): milk (244 g/cup), cream, buttermilk, evaporated milk, yogurt, sour cream, vegetable and olive oil, lentils, couscous, chickpeas, ground cinnamon, soy sauce, vanilla extract and ketchup. Used for liquids because the King Arthur chart rounds them to 8 oz a cup.
- Thin liquids (water, stock, wine, juice, vinegar, coconut milk) are taken as 1 g/ml.
- Oven: °C = (°F − 32) × 5⁄9 rounded to 5 °C; fan ovens 20 °C lower; standard UK gas marks (4 = 180 °C).

The full table, with grams per US cup and per tablespoon, is in the app's info sheet (ⓘ button).

## Files

| File | What it does |
|------|--------------|
| `index.html` | Markup and styles |
| `core.js` | Parser, units, densities, scaling, rounding, oven, step durations, timers, backup, photo covers (no DOM) |
| `app.js` | UI, storage, photos, timers, alarm, wake lock, notifications |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA |
| `test/core.test.mjs` | Tests for `core.js`: run `node test/core.test.mjs` |

No dependencies and no build step. To run it locally, serve the folder with any static server and open it.

Note: browsers slow down background tabs, so an alarm that ends while the phone is locked may sound a little late; it rings as soon as the app is back in front.
