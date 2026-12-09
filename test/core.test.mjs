// Run: node test/core.test.mjs
import assert from 'node:assert/strict';
import * as C from '../core.js';

let passed = 0;
const t = (name, fn) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } };
const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) < eps, `${msg} ${a} ≠ ${b}`);
const P = (line) => { const { raw, ...rest } = C.parseLine(line); return rest; };

/* Numbers */
t('parseNum: decimals, fractions, unicode', () => {
  near(C.parseNum('1,5'), 1.5); near(C.parseNum('1.5'), 1.5); near(C.parseNum(',5'), 0.5);
  near(C.parseNum('3/4'), 0.75); near(C.parseNum('1 1/2'), 1.5); near(C.parseNum('½'), 0.5);
  near(C.parseNum('1½'), 1.5); near(C.parseNum('2⅓'), 2 + 1 / 3); near(C.parseNum('1⁄4'), 0.25);
  assert.ok(Number.isNaN(C.parseNum(''))); assert.ok(Number.isNaN(C.parseNum('abc'))); assert.ok(Number.isNaN(C.parseNum('1/0')));
});
t('fmtNum: pt-PT', () => {
  assert.equal(C.fmtNum(1.5), '1,5'); assert.equal(C.fmtNum(1250), '1250'); assert.equal(C.fmtNum(0.125, 2), '0,13');
});
t('fmtFraction: kitchen fractions', () => {
  assert.equal(C.fmtFraction(1.5), '1½'); assert.equal(C.fmtFraction(0.75), '¾'); assert.equal(C.fmtFraction(1.125), '1⅛');
  assert.equal(C.fmtFraction(0.34), '⅓'); assert.equal(C.fmtFraction(2), '2'); assert.equal(C.fmtFraction(0.98), '1');
  assert.equal(C.fmtFraction(0.02), '⅛'); assert.equal(C.fmtFraction(12.3), '12½');
});

/* Parser: English */
t('parse: mixed fraction with cups', () => assert.deepEqual(P('1 1/2 cups flour'), { qty: 1.5, qty2: null, unit: 'cup', name: 'flour' }));
t('parse: unicode fraction', () => assert.deepEqual(P('½ tsp salt'), { qty: 0.5, qty2: null, unit: 'tsp', name: 'salt' }));
t('parse: glued unicode mixed', () => assert.deepEqual(P('1½ cups sugar'), { qty: 1.5, qty2: null, unit: 'cup', name: 'sugar' }));
t('parse: range', () => assert.deepEqual(P('2-3 tbsp honey'), { qty: 2, qty2: 3, unit: 'tbsp', name: 'honey' }));
t('parse: range with "to"', () => assert.deepEqual(P('2 to 3 cloves garlic'), { qty: 2, qty2: 3, unit: 'clove', name: 'garlic' }));
t('parse: "of"', () => assert.deepEqual(P('a pinch of salt'), { qty: 1, qty2: null, unit: 'pinch', name: 'salt' }));
t('parse: no unit', () => assert.deepEqual(P('1 large egg'), { qty: 1, qty2: null, unit: null, name: 'large egg' }));
t('parse: fl oz and lb', () => {
  assert.deepEqual(P('8 fl oz milk'), { qty: 8, qty2: null, unit: 'floz', name: 'milk' });
  assert.deepEqual(P('1 lb butter'), { qty: 1, qty2: null, unit: 'lb', name: 'butter' });
  assert.deepEqual(P('4oz chocolate'), { qty: 4, qty2: null, unit: 'oz', name: 'chocolate' });
});
t('parse: bullet and decimal', () => assert.deepEqual(P('- 1.5 kg potatoes'), { qty: 1.5, qty2: null, unit: 'kg', name: 'potatoes' }));
t('parse: parenthetical moved to the end', () => assert.equal(P('1 cup (120 g) flour').name, 'flour (120 g)'));
t('parse: number words', () => {
  assert.deepEqual(P('two eggs'), { qty: 2, qty2: null, unit: null, name: 'eggs' });
  assert.deepEqual(P('half a cup of milk'), { qty: 0.5, qty2: null, unit: 'cup', name: 'milk' });
});
t('parse: "l" does not eat "large"', () => assert.equal(P('2 large onions').unit, null));

/* Parser: Portuguese */
t('parse PT: glued grams', () => assert.deepEqual(P('200g açúcar'), { qty: 200, qty2: null, unit: 'g', name: 'açúcar' }));
t('parse PT: colheres de sopa de', () => assert.deepEqual(P('2 colheres de sopa de azeite'), { qty: 2, qty2: null, unit: 'tbsp', name: 'azeite' }));
t('parse PT: colher de chá', () => assert.deepEqual(P('1 colher de chá de canela'), { qty: 1, qty2: null, unit: 'tsp', name: 'canela' }));
t('parse PT: abbreviations', () => {
  assert.equal(P('1 c. sopa de mel').unit, 'tbsp'); assert.equal(P('1 c. de chá de sal').unit, 'tsp');
  assert.equal(P('2 chávenas de farinha').unit, 'cup'); assert.equal(P('2 chávenas de farinha').name, 'farinha');
});
t('parse PT: count', () => assert.deepEqual(P('3 ovos'), { qty: 3, qty2: null, unit: null, name: 'ovos' }));
t('parse PT: comma decimal and litres', () => assert.deepEqual(P('1,5 l de leite'), { qty: 1.5, qty2: null, unit: 'l', name: 'leite' }));
t('parse PT: range "a"', () => assert.deepEqual(P('2 a 3 dentes de alho'), { qty: 2, qty2: 3, unit: 'clove', name: 'alho' }));
t('parse PT: meia chávena', () => assert.deepEqual(P('meia chávena de leite'), { qty: 0.5, qty2: null, unit: 'cup', name: 'leite' }));

/* No quantity */
t('parse: no-quantity lines stay unchanged', () => {
  for (const l of ['salt to taste', 'Sal q.b.', 'um pouco de azeite', 'For the topping:', 'Pimenta preta moída']) {
    const p = C.parseLine(l);
    assert.equal(p.qty, null, l);
    const d = C.displayLine(p, 2);
    assert.equal(d.scaled, false); assert.equal(d.name, l);
  }
});
t('parseIngredients skips blank lines', () => assert.equal(C.parseIngredients('1 cup flour\n\n  \n2 eggs\r\n').length, 2));

/* Units and conversions */
t('volume ↔ volume with cup standards', () => {
  near(C.convert(1, 'cup', 'ml'), 236.5882365);
  near(C.convert(1, 'cup', 'ml', { cup: 'metric' }), 250);
  near(C.convert(1, 'cup', 'ml', { cup: 'imperial' }), 284.130625);
  near(C.convert(1, 'tbsp', 'ml'), 15); near(C.convert(1, 'tsp', 'ml'), 5); near(C.convert(3, 'tsp', 'tbsp'), 1);
  near(C.convert(1, 'floz', 'ml'), 29.5735296); near(C.convert(1, 'floz', 'ml', { cup: 'imperial' }), 28.4130625);
  near(C.convert(1, 'pint', 'ml', { cup: 'imperial' }), 568.26125);
  near(C.convert(1, 'l', 'ml'), 1000); near(C.convert(2, 'dl', 'ml'), 200); near(C.convert(5, 'cl', 'ml'), 50);
  near(C.convert(250, 'ml', 'cup', { cup: 'metric' }), 1);
  near(C.convert(1, 'stick', 'tbsp'), 118.29411825 / 15);
  near(C.convert(1, 'dsp', 'ml'), 10);
});
t('mass ↔ mass', () => {
  near(C.convert(1, 'oz', 'g'), 28.349523125); near(C.convert(1, 'lb', 'g'), 453.59237); near(C.convert(16, 'oz', 'lb'), 1);
  near(C.convert(1, 'kg', 'g'), 1000); near(C.convert(500, 'mg', 'g'), 0.5);
});
t('volume → mass needs a density', () => {
  assert.ok(Number.isNaN(C.convert(1, 'cup', 'g')));
  near(C.convert(1, 'cup', 'g', { density: C.findDensity('flour') }), 120);
  near(C.convert(1, 'cup', 'g', { density: C.findDensity('flour'), cup: 'metric' }), 120 / 236.5882365 * 250);
  near(C.convert(120, 'g', 'cup', { density: C.findDensity('plain flour') }), 1);
  near(C.convert(0.5, 'cup', 'g', { density: C.findDensity('butter') }), 113);
  near(C.convert(1, 'tbsp', 'g', { density: 1 }), 15);
  assert.ok(Number.isNaN(C.convert(1, 'clove', 'g')));
});

/* Densities */
t('density table has ~60+ entries with sources', () => {
  assert.ok(C.DENSITIES.length >= 60, String(C.DENSITIES.length));
  for (const d of C.DENSITIES) { assert.ok(d.gPerMl > 0.1 && d.gPerMl < 2, d.id); assert.ok(C.SOURCE_INFO[d.src], d.id); }
  assert.equal(new Set(C.DENSITIES.map(d => d.id)).size, C.DENSITIES.length);
});
t('density lookups with aliases (EN + PT)', () => {
  const id = (s) => C.findDensity(s)?.id ?? null;
  assert.equal(id('all-purpose flour, sifted'), 'flour');
  assert.equal(id('farinha de trigo'), 'flour');
  assert.equal(id('farinha com fermento'), 'sr-flour');
  assert.equal(id('açúcar'), 'sugar');
  assert.equal(id('açúcar mascavado'), 'brown-sugar');
  assert.equal(id('açúcar em pó'), 'icing-sugar');
  assert.equal(id('manteiga sem sal amolecida'), 'butter');
  assert.equal(id('manteiga de amendoim'), 'peanut-butter');
  assert.equal(id('azeite virgem extra'), 'olive-oil');
  assert.equal(id('leite condensado'), 'condensed-milk');
  assert.equal(id('leite'), 'milk');
  assert.equal(id('leite de coco'), 'water');
  assert.equal(id('Amêndoas'), 'almonds');
  assert.equal(id('flocos de aveia'), 'oats');
  assert.equal(id('cacau em pó'), 'cocoa');
  assert.equal(id('Maizena'), 'cornstarch');
  assert.equal(id('fermento em pó'), 'baking-powder');
  assert.equal(id('fermento de padeiro seco'), 'yeast');
  assert.equal(id('bicarbonato de sódio'), 'baking-soda');
  assert.equal(id('natas'), 'cream');
  assert.equal(id('mel'), 'honey');
  assert.equal(id('walnuts, chopped'), 'walnuts');
  assert.equal(id('salt'), 'salt');
  assert.equal(id('sal grosso'), 'coarse-salt');
  assert.equal(id('flor de sal'), 'flaky-salt');
  assert.equal(id('large eggs'), null);
  assert.equal(id('mel' + 'ancia'), null); // "melancia" is not honey
  assert.equal(id(''), null);
});
t('density values match the sources', () => {
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.flour), 120);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.sugar), 198);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID['brown-sugar']), 213);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.butter), 226);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.water), 236.5882365);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.milk), 244);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.honey), 336);
  near(C.gramsPerUsCup(C.DENSITY_BY_ID.salt), 288);
});

/* Rounding */
t('roundKitchen', () => {
  assert.equal(C.roundKitchen(118.3), 120);
  assert.equal(C.roundKitchen(113), 115);
  assert.equal(C.roundKitchen(59.1), 59);
  assert.equal(C.roundKitchen(7.3), 7.5);
  assert.equal(C.roundKitchen(2.96), 3);
  assert.equal(C.roundKitchen(0.63), 0.6);
  assert.equal(C.roundKitchen(0.01), 0.1);
  assert.equal(C.roundKitchen(1234), 1230);
  assert.equal(C.roundKitchen(2860), 2850);
});
t('fmtMetric', () => {
  assert.equal(C.fmtMetric(118.3, 'mass'), '120 g');
  assert.equal(C.fmtMetric(1250, 'mass'), '1,25 kg');
  assert.equal(C.fmtMetric(1500, 'volume'), '1,5 l');
  assert.equal(C.fmtMetric(2.5, 'mass'), '2,5 g');
});
t('eggs round to whole or a beaten half', () => {
  assert.equal(C.fmtEggs(1.5), '1 + ½ beaten'); assert.equal(C.fmtEggs(2.2), '2'); assert.equal(C.fmtEggs(2.8), '3');
  assert.equal(C.fmtEggs(0.5), '½ beaten'); assert.equal(C.fmtEggs(0.1), '1'); assert.equal(C.fmtEggs(4), '4');
});
t('counts', () => { assert.equal(C.fmtCount(1.5), '1½'); assert.equal(C.fmtCount(0.66), '¾'); assert.equal(C.fmtCount(4.4), '4½'); assert.equal(C.fmtCount(13.4), '13'); });

/* Display */
t('display: cups of flour → grams, metric', () => {
  const d = C.displayLine(C.parseLine('1 cup flour'), 1);
  assert.equal(d.amount, '≈ 120 g'); assert.equal(d.alt, '1 cup'); assert.equal(d.approx, true);
});
t('display: scaled ×1.5 keeps original units with fractions', () => {
  const d = C.displayLine(C.parseLine('3/4 cup sugar'), 1.5, { metric: false });
  assert.equal(d.amount, '1⅛ cups'); assert.equal(d.alt, '≈ 225 g');
});
t('display: liquids stay in ml', () => {
  assert.equal(C.displayLine(C.parseLine('1 cup milk'), 1).amount, '≈ 235 ml'.replace('≈ ', ''));
  assert.equal(C.displayLine(C.parseLine('2 colheres de sopa de azeite'), 1).amount, '30 ml');
});
t('display: small spoons', () => {
  assert.equal(C.displayLine(C.parseLine('½ tsp salt'), 1).amount, '≈ 3 g');
  assert.equal(C.displayLine(C.parseLine('½ tsp salt'), 1).alt, '½ tsp');
  assert.equal(C.displayLine(C.parseLine('1 tbsp sugar'), 0.5, { metric: false }).amount, '1½ tsp');
  assert.equal(C.displayLine(C.parseLine('2 tbsp butter'), 2, { metric: false }).amount, '¼ cup');
});
t('display: metric cup standard changes grams', () => {
  assert.equal(C.displayLine(C.parseLine('1 cup sugar'), 1, { cup: 'metric' }).amount, '≈ 210 g');
});
t('display: grams stay grams, scaled', () => {
  const d = C.displayLine(C.parseLine('200g açúcar'), 1.5);
  assert.equal(d.amount, '300 g'); assert.equal(d.alt, ''); assert.equal(d.approx, false);
});
t('display: ounces', () => {
  const d = C.displayLine(C.parseLine('8 oz cream cheese'), 1);
  assert.equal(d.amount, '225 g'); assert.equal(d.alt, '8 oz');
});
t('display: range', () => {
  assert.equal(C.displayLine(C.parseLine('2-3 tbsp honey'), 2).amount, '≈ 85–130 g');
  assert.equal(C.displayLine(C.parseLine('2-3 tbsp honey'), 1.5).alt, '3–4½ tbsp');
});
t('display: eggs', () => {
  const d = C.displayLine(C.parseLine('3 ovos'), 0.5);
  assert.equal(d.amount, '1 + ½ beaten'); assert.match(d.alt, /75 g/);
});
t('display: unknown ingredient in cups → ml', () => {
  const d = C.displayLine(C.parseLine('1 cup chopped parsley'), 1);
  assert.equal(d.amount, '235 ml'); assert.equal(d.approx, false);
});
t('display: density override', () => {
  assert.equal(C.displayLine(C.parseLine('1 cup chopped parsley'), 1, { densityId: 'flour' }).amount, '≈ 120 g');
});
t('display: count with unit', () => assert.equal(C.displayLine(C.parseLine('2 dentes de alho'), 1.5).amount, '3 cloves'));

/* Scaling */
t('scale by servings', () => {
  near(C.scaleFactor({ mode: 'servings', from: 4, to: 6 }).factor, 1.5);
  assert.ok(C.scaleFactor({ mode: 'servings', from: 0, to: 6 }).error);
});
t('scale by factor', () => {
  near(C.scaleFactor({ mode: 'factor', factor: 0.5 }).factor, 0.5);
  assert.ok(C.scaleFactor({ mode: 'factor', factor: 0 }).error);
});
t('scale by ingredient: same unit, mass vs volume, counts', () => {
  near(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('200 g flour'), have: 300, haveUnit: 'g' }).factor, 1.5);
  near(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('1 kg potatoes'), have: 300, haveUnit: 'g' }).factor, 0.3);
  near(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('2 cups flour'), have: 300, haveUnit: 'g', cup: 'us' }).factor, 1.25);
  near(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('3 eggs'), have: 2, haveUnit: 'count' }).factor, 2 / 3);
  assert.ok(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('2 cups parsley'), have: 30, haveUnit: 'g' }).error);
  assert.ok(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('3 eggs'), have: 100, haveUnit: 'g' }).error);
  assert.ok(C.scaleFactor({ mode: 'ingredient', line: C.parseLine('salt to taste'), have: 1, haveUnit: 'g' }).error);
});
t('scale by pan size', () => {
  near(C.panArea('round', 20), Math.PI * 100);
  near(C.scaleFactor({ mode: 'pan', from: { shape: 'round', a: 20 }, to: { shape: 'round', a: 24 } }).factor, 1.44);
  near(C.scaleFactor({ mode: 'pan', from: { shape: 'square', a: 20 }, to: { shape: 'rect', a: 20, b: 30 } }).factor, 1.5);
  near(C.scaleFactor({ mode: 'pan', from: { shape: 'rect', a: 20, b: 30 }, to: { shape: 'round', a: 20 } }).factor, Math.PI * 100 / 600);
  assert.ok(C.scaleFactor({ mode: 'pan', from: { shape: 'rect', a: 20 }, to: { shape: 'round', a: 20 } }).error);
});

/* Oven */
t('oven conversions', () => {
  assert.deepEqual(C.oven(350, 'f'), { c: 175, fan: 155, f: 350, gas: 4 });
  assert.deepEqual(C.oven(180, 'c'), { c: 180, fan: 160, f: 355, gas: 4 });
  assert.deepEqual(C.oven(160, 'c', true), { c: 180, fan: 160, f: 355, gas: 4 });
  assert.deepEqual(C.oven(6, 'gas'), { c: 200, fan: 180, f: 390, gas: 6 });
  assert.equal(C.oven(0.25, 'gas').c, 110);
  assert.equal(C.gasMark(50), null); assert.equal(C.fmtGas(0.5), '½');
  near(C.fToC(212), 100); near(C.cToF(100), 212);
});

/* Steps */
t('durations in steps (EN + PT, ranges, hours)', () => {
  const d = C.findDurations('Bake for 25-30 minutes, then rest 1 hour 15 min. Cozer 40 minutos. Boil 90 seconds; meia hora. Wait 2 h.');
  assert.deepEqual(d.map(x => [x.text, x.seconds, x.maxSeconds]), [
    ['25-30 minutes', 1500, 1800], ['1 hour 15 min', 4500, null], ['40 minutos', 2400, null], ['90 seconds', 90, null], ['meia hora', 1800, null], ['2 h', 7200, null]]);
  assert.deepEqual(C.findDurations('Add 2 cups of flour and 3 eggs'), []);
  assert.equal(C.findDurations('cook 10 min.')[0].seconds, 600);
});
t('temperatures in steps', () => {
  const tt = C.findTemps('Preheat to 350°F. Forno a 180 ºC. Gas mark 4. Add 2 C of milk.');
  assert.deepEqual(tt.map(x => [x.scale, x.value]), [['f', 350], ['c', 180], ['gas', 4]]);
});
t('timer input parsing', () => {
  assert.equal(C.parseTimerInput('9'), 540); assert.equal(C.parseTimerInput('9:30'), 570); assert.equal(C.parseTimerInput('1:05:00'), 3900);
  assert.equal(C.parseTimerInput('1h30'), 5400); assert.equal(C.parseTimerInput('1h 30m'), 5400); assert.equal(C.parseTimerInput('90s'), 90);
  assert.equal(C.parseTimerInput('2,5'), 150); assert.equal(C.parseTimerInput('25 min'), 1500);
  assert.ok(Number.isNaN(C.parseTimerInput(''))); assert.ok(Number.isNaN(C.parseTimerInput('abc')));
});
t('clock and short durations', () => {
  assert.equal(C.fmtClock(540000), '9:00'); assert.equal(C.fmtClock(3905000), '1:05:05'); assert.equal(C.fmtClock(400), '0:01'); assert.equal(C.fmtClock(-5), '0:00');
  assert.equal(C.fmtDurationShort(1500), '25 min'); assert.equal(C.fmtDurationShort(3900), '1 h 05 min'); assert.equal(C.fmtDurationShort(45), '45 s');
});

/* Timers */
t('timers: several at once, pause/resume, +1 min, done, reset', () => {
  let a = C.newTimer('Pasta', 540), b = C.newTimer('Oven', 1500);
  a = C.startTimer(a, 0); b = C.startTimer(b, 1000);
  assert.equal(C.remaining(a, 60000), 480000); assert.equal(C.remaining(b, 61000), 1440000);
  a = C.pauseTimer(a, 100000); assert.equal(a.status, 'paused'); assert.equal(C.remaining(a, 999999), 440000);
  a = C.startTimer(a, 200000); assert.equal(C.remaining(a, 200000), 440000);
  a = C.addTime(a, 200000); assert.equal(C.remaining(a, 200000), 500000);
  let { timers, finished } = C.tickTimers([a, b], 699999); assert.deepEqual(finished, []);
  ({ timers, finished } = C.tickTimers(timers, 700000)); assert.deepEqual(finished, [a.id]);
  assert.equal(timers[0].status, 'done'); assert.equal(timers[1].status, 'running');
  const snoozed = C.addTime(timers[0], 710000); assert.equal(snoozed.status, 'running'); assert.equal(C.remaining(snoozed, 710000), 60000);
  const r = C.resetTimer(timers[0]); assert.equal(r.status, 'ready'); assert.equal(r.left, r.total);
  const again = C.startTimer(timers[0], 0); assert.equal(C.remaining(again, 0), timers[0].total);
});
t('timers survive a reload (end timestamps)', () => {
  const a = C.startTimer(C.newTimer('Oven', 1500), 1000);
  const restored = C.normalizeTimers(JSON.parse(JSON.stringify([a, { bad: 1 }, null])));
  assert.equal(restored.length, 1); assert.equal(C.remaining(restored[0], 601000), 900000);
  assert.equal(C.normalizeTimers([{ id: 'x', total: 1000, status: 'running', endAt: null }])[0].status, 'paused');
});

/* Recipes, search, backup */
t('normalizeRecipe and tags', () => {
  const r = C.normalizeRecipe({ name: ' Bolo ', servings: '8', ingredients: '200 g farinha', tags: 'Doce, bolo,, doce', overrides: { '200 g farinha': { qty: '250', unit: 'g', name: 'farinha', bogus: 1 } } });
  assert.equal(r.name, 'Bolo'); assert.equal(r.servings, 8); assert.deepEqual(r.tags, ['doce', 'bolo']);
  assert.deepEqual(r.overrides['200 g farinha'], { qty: 250, qty2: null, unit: 'g', name: 'farinha', densityId: null });
  assert.equal(C.normalizeRecipe(null), null);
});
t('overrides fix a parsed line', () => {
  const r = C.normalizeRecipe({ ingredients: '1 handful parsley\n2 cups flour', overrides: { '1 handful parsley': { qty: 20, unit: 'g', name: 'parsley' } } });
  const lines = C.recipeLines(r);
  assert.equal(lines[0].qty, 20); assert.equal(lines[0].unit, 'g'); assert.equal(lines[0].fixed, true); assert.equal(lines[1].unit, 'cup');
});
t('search by name, tag, ingredient, accents', () => {
  const list = C.normalizeRecipes([{ name: 'Pão de ló', tags: ['sobremesa'], ingredients: '6 ovos' }, { name: 'Pasta carbonara', tags: ['dinner'], ingredients: 'guanciale' }]);
  assert.equal(C.searchRecipes(list, 'pao').length, 1); assert.equal(C.searchRecipes(list, 'dinner')[0].name, 'Pasta carbonara');
  assert.equal(C.searchRecipes(list, 'ovos').length, 1); assert.equal(C.searchRecipes(list, '').length, 2); assert.equal(C.searchRecipes(list, 'xyz').length, 0);
});
t('export/import round trip, merge and replace', () => {
  const a = C.normalizeRecipe({ id: 'a', name: 'A', ingredients: '1 cup flour', updated: 10 });
  const b = C.normalizeRecipe({ id: 'b', name: 'B', ingredients: '2 eggs', updated: 10 });
  const json = JSON.stringify(C.exportData([a, b]));
  const back = C.parseBackup(json);
  assert.deepEqual(back.errors, []); assert.deepEqual(back.recipes, [a, b]);
  const a2 = { ...a, name: 'A new', updated: 20 }, c = C.normalizeRecipe({ id: 'c', name: 'C', updated: 5 });
  assert.deepEqual(C.importPlan([a, b], [a2, b, c]), { added: 1, updated: 1, same: 1, total: 3 });
  const merged = C.applyImport([a, b], [a2, b, c], 'merge');
  assert.deepEqual(merged.map(r => r.name), ['A new', 'B', 'C']);
  assert.deepEqual(C.applyImport([a, b], [c], 'replace').map(r => r.id), ['c']);
  assert.ok(C.parseBackup('nope').errors.length); assert.ok(C.parseBackup('{"x":1}').errors.length);
  assert.ok(C.parseBackup('{"app":"other","recipes":[{"name":"x"}]}').errors.length);
  assert.equal(C.parseBackup(JSON.stringify([{ name: 'Bare' }])).recipes.length, 1);
});
t('share text', () => {
  const r = C.normalizeRecipe({ name: 'Bolo', servings: 4, ingredients: '200 g açúcar\n3 ovos\nsal q.b.' });
  assert.equal(C.shareText(r, C.recipeLines(r), 1.5, { metric: true }), 'Bolo (6 servings)\n\n• 300 g açúcar\n• 4 + ½ beaten ovos\n• sal q.b.');
});

t('photo covers: emoji and colours', () => {
  const r = C.normalizeRecipe({ id: 'r1', name: 'Bolo de iogurte', ingredients: '3 ovos' });
  assert.equal(C.foodEmoji(r), '🍰');
  assert.equal(C.foodEmoji({ name: 'Bacalhau à Brás', ingredients: '' }), '🐟');
  assert.equal(C.foodEmoji({ name: 'Jantar de domingo', tags: ['sopa'], ingredients: '' }), '🍲');
  assert.equal(C.foodEmoji({ name: 'Mystery', ingredients: '400 g arroz' }), '🍚');
  assert.equal(C.foodEmoji({ name: 'Mystery', ingredients: '' }), '🍽️');
  assert.equal(C.placeholderColors(r).length, 2); assert.deepEqual(C.placeholderColors(r), C.placeholderColors({ ...r }));
});
t('photos in backups', () => {
  const a = C.normalizeRecipe({ id: 'a', name: 'A', updated: 10 }), b = C.normalizeRecipe({ id: 'b', name: 'B', updated: 10 });
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const data = C.exportData([a, b], new Date(0), { a: img, ghost: img, b: 'javascript:alert(1)' });
  assert.deepEqual(data.photos, { a: img });
  assert.equal('photos' in C.exportData([a]), false);
  const back = C.parseBackup(JSON.stringify(data));
  assert.deepEqual(back.photos, { a: img });
  const a2 = { ...a, updated: 20 };
  assert.deepEqual(C.importWinners([a, b], [a2, b], 'merge'), ['a']);
  assert.deepEqual(C.importWinners([a, b], [b], 'replace'), ['b']);
});

console.log(`${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
