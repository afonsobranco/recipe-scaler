/* Recipe Scaler: parsing, units, densities, scaling, rounding, timers and data helpers.
   No DOM here, so all of it can be tested with `node test/core.test.mjs`. */

export const APP_ID = 'recipe-scaler';
export const DATA_VERSION = 1;
export const SOURCES_CHECKED = '2026-12-04';

/* ---------- Numbers ---------- */

const FRACTION_CHARS = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5',
  '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' };

/** Unicode fractions to "a/b" (with a space after a digit: "1½" → "1 1/2"), fraction slash to "/". */
export function normalizeFractions(s) {
  return String(s ?? '')
    .replace(/⁄/g, '/')
    .replace(/(\d)?([¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, d, f) => (d ? d + ' ' : '') + FRACTION_CHARS[f]);
}

/** Parse "1,5", "1.5", "3/4", "1 1/2", "½", "1½". Returns NaN when it isn't a single positive number. */
export function parseNum(input) {
  const s = normalizeFractions(input).trim();
  if (!s) return NaN;
  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[3] ? +m[1] + +m[2] / +m[3] : NaN;
  m = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[2] ? +m[1] / +m[2] : NaN;
  m = s.match(/^(\d*)[.,](\d+)$|^(\d+)[.,]?$/);
  if (!m) return NaN;
  return m[3] !== undefined ? +m[3] : +((m[1] || '0') + '.' + m[2]);
}

const nf = {};
/** pt-PT number: 1,5 · 250 · 1250 (pt-PT doesn't group 4-digit numbers). */
export function fmtNum(n, maxDec = 2, minDec = 0) {
  if (!Number.isFinite(n)) return '–';
  const k = maxDec + ':' + minDec;
  nf[k] ||= new Intl.NumberFormat('pt-PT', { maximumFractionDigits: maxDec, minimumFractionDigits: minDec });
  return nf[k].format(n === 0 ? 0 : n);
}

const FRACS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];
/** Kitchen fraction: 1.125 → "1⅛", 0.33 → "⅓", 2 → "2". Snaps to eighths and thirds; halves only from 10 up. */
export function fmtFraction(x) {
  if (!Number.isFinite(x) || x <= 0) return '0';
  if (x >= 10) { const r = Math.round(x * 2) / 2; return (Math.floor(r) || '') + (r % 1 ? '½' : ''); }
  let whole = Math.floor(x), frac = x - whole, best = FRACS[0];
  for (const f of FRACS) if (Math.abs(frac - f[0]) < Math.abs(frac - best[0])) best = f;
  if (best[0] === 1) { whole += 1; best = FRACS[0]; }
  if (!whole && !best[1]) return '⅛';
  return (whole ? String(whole) : '') + best[1];
}

/* ---------- Units ---------- */

export const CUPS = {
  us: { label: 'US cup', ml: 236.5882365, floz: 29.5735296, pint: 473.176473, note: '236,6 ml' },
  metric: { label: 'Metric cup', ml: 250, floz: 29.5735296, pint: 473.176473, note: '250 ml (UK, AU, NZ, CA)' },
  imperial: { label: 'Imperial cup', ml: 284.130625, floz: 28.4130625, pint: 568.26125, note: '284 ml (old British)' },
};

/* kind: mass (base g), volume (base ml), count (kept as a word). ml: null = depends on the cup standard. */
export const UNITS = {
  g: { kind: 'mass', g: 1, label: 'g', aliases: ['g', 'gr', 'grs', 'gram', 'grams', 'gramme', 'grammes', 'grama', 'gramas'] },
  kg: { kind: 'mass', g: 1000, label: 'kg', aliases: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'quilo', 'quilos', 'quilograma', 'quilogramas'] },
  mg: { kind: 'mass', g: 0.001, label: 'mg', aliases: ['mg', 'milligram', 'milligrams', 'miligrama', 'miligramas'] },
  oz: { kind: 'mass', g: 28.349523125, label: 'oz', aliases: ['oz', 'ozs', 'ounce', 'ounces', 'onça', 'onças'] },
  lb: { kind: 'mass', g: 453.59237, label: 'lb', aliases: ['lb', 'lbs', 'pound', 'pounds', 'libra', 'libras'] },
  ml: { kind: 'volume', ml: 1, label: 'ml', aliases: ['ml', 'mls', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'mililitro', 'mililitros'] },
  cl: { kind: 'volume', ml: 10, label: 'cl', aliases: ['cl', 'centilitre', 'centilitres', 'centilitro', 'centilitros'] },
  dl: { kind: 'volume', ml: 100, label: 'dl', aliases: ['dl', 'decilitre', 'decilitres', 'decilitro', 'decilitros'] },
  l: { kind: 'volume', ml: 1000, label: 'l', aliases: ['l', 'lt', 'lts', 'litre', 'litres', 'liter', 'liters', 'litro', 'litros'] },
  tsp: { kind: 'volume', ml: 5, label: 'tsp', aliases: ['tsp', 'tsps', 'teaspoon', 'teaspoons', 'colher de chá', 'colheres de chá', 'colher (chá)', 'colheres (chá)', 'colher chá', 'colheres chá', 'c. de chá', 'c. chá', 'c.chá', 'cc', 'c.c.'] },
  dsp: { kind: 'volume', ml: 10, label: 'dsp', aliases: ['dessertspoon', 'dessertspoons', 'colher de sobremesa', 'colheres de sobremesa', 'c. de sobremesa', 'c. sobremesa'] },
  tbsp: { kind: 'volume', ml: 15, label: 'tbsp', aliases: ['tbsp', 'tbsps', 'tbs', 'tbl', 'tablespoon', 'tablespoons', 'colher de sopa', 'colheres de sopa', 'colher (sopa)', 'colheres (sopa)', 'colher sopa', 'colheres sopa', 'c. de sopa', 'c. sopa', 'c.sopa', 'cs', 'c.s.'] },
  floz: { kind: 'volume', ml: null, label: 'fl oz', aliases: ['fl oz', 'fl. oz', 'fl. oz.', 'fl.oz', 'floz', 'fluid ounce', 'fluid ounces'] },
  cup: { kind: 'volume', ml: null, label: 'cup', plural: 'cups', aliases: ['cup', 'cups', 'c', 'chávena', 'chávenas', 'chav', 'chav.', 'xícara', 'xícaras', 'xicara', 'xicaras'] },
  pint: { kind: 'volume', ml: null, label: 'pint', plural: 'pints', aliases: ['pint', 'pints', 'pt'] },
  stick: { kind: 'volume', ml: 118.29411825, label: 'stick', plural: 'sticks', aliases: ['stick', 'sticks'] },
  pinch: { kind: 'count', label: 'pinch', plural: 'pinches', aliases: ['pinch', 'pinches', 'pitada', 'pitadas'] },
  dash: { kind: 'count', label: 'dash', plural: 'dashes', aliases: ['dash', 'dashes', 'salpico', 'salpicos'] },
  clove: { kind: 'count', label: 'clove', plural: 'cloves', aliases: ['clove', 'cloves', 'dente', 'dentes'] },
  can: { kind: 'count', label: 'can', plural: 'cans', aliases: ['can', 'cans', 'tin', 'tins', 'lata', 'latas'] },
  slice: { kind: 'count', label: 'slice', plural: 'slices', aliases: ['slice', 'slices', 'fatia', 'fatias'] },
  handful: { kind: 'count', label: 'handful', plural: 'handfuls', aliases: ['handful', 'handfuls', 'punhado', 'punhados', 'mão-cheia', 'mãos-cheias'] },
  sprig: { kind: 'count', label: 'sprig', plural: 'sprigs', aliases: ['sprig', 'sprigs', 'raminho', 'raminhos', 'ramo', 'ramos'] },
  pack: { kind: 'count', label: 'pack', plural: 'packs', aliases: ['pack', 'packs', 'packet', 'packets', 'pacote', 'pacotes', 'saqueta', 'saquetas', 'carteira', 'carteiras'] },
};

/** ml in one unit for the chosen cup standard (US fl oz and pints for US/metric, imperial ones for imperial). */
export function unitMl(key, cup = 'us') {
  const u = UNITS[key];
  if (!u || u.kind !== 'volume') return NaN;
  if (u.ml) return u.ml;
  const c = CUPS[cup] || CUPS.us;
  return key === 'cup' ? c.ml : key === 'floz' ? c.floz : c.pint;
}

const ALIAS_LIST = Object.entries(UNITS)
  .flatMap(([key, u]) => u.aliases.map(a => [a.toLowerCase(), key]))
  .sort((a, b) => b[0].length - a[0].length);

/* ---------- Density table ---------- */

const CUP = 236.5882365, HALF = CUP / 2, QUARTER = CUP / 4, TBSP_US = CUP / 16, TSP_US = CUP / 48;
/* [id, name, grams, per US volume in ml, source, liquid?, aliases (EN and PT)]. Sources:
   KA = King Arthur Baking ingredient weight chart, USDA = USDA FoodData Central household portions,
   W = assumed close to water. */
const D = [
  ['flour', 'All-purpose / plain flour', 120, CUP, 'KA', 0, 'flour, all purpose flour, all-purpose flour, plain flour, white flour, farinha, farinha de trigo, farinha branca, farinha tipo 55, farinha t55, farinha tipo 45, farinha sem fermento'],
  ['bread-flour', 'Bread flour', 120, CUP, 'KA', 0, 'bread flour, strong flour, strong white flour, farinha para pão, farinha de força, farinha tipo 65, farinha t65'],
  ['wholewheat-flour', 'Whole wheat flour', 113, CUP, 'KA', 0, 'whole wheat flour, wholemeal flour, wholewheat flour, farinha integral, farinha de trigo integral, farinha tipo 150'],
  ['cake-flour', 'Cake flour', 120, CUP, 'KA', 0, 'cake flour, farinha para bolos'],
  ['sr-flour', 'Self-raising flour', 113, CUP, 'KA', 0, 'self-raising flour, self raising flour, self-rising flour, self rising flour, farinha com fermento, farinha fermentada'],
  ['rye-flour', 'Rye flour', 106, CUP, 'KA', 0, 'rye flour, farinha de centeio'],
  ['almond-flour', 'Almond flour / ground almonds', 96, CUP, 'KA', 0, 'almond flour, almond meal, ground almonds, farinha de amêndoa, amêndoa moída, amêndoa em pó'],
  ['cornstarch', 'Cornflour / cornstarch', 28, QUARTER, 'KA', 0, 'cornstarch, corn starch, cornflour, corn flour, amido de milho, maizena, maisena'],
  ['potato-starch', 'Potato starch', 152, CUP, 'KA', 0, 'potato starch, potato flour, fécula de batata, amido de batata'],
  ['tapioca', 'Tapioca starch', 113, CUP, 'KA', 0, 'tapioca starch, tapioca flour, tapioca, fécula de mandioca, polvilho'],
  ['cornmeal', 'Cornmeal / polenta', 138, CUP, 'KA', 0, 'cornmeal, corn meal, polenta, farinha de milho'],
  ['semolina', 'Semolina', 163, CUP, 'KA', 0, 'semolina, semolina flour, sémola, semola'],
  ['sugar', 'Sugar (granulated)', 198, CUP, 'KA', 0, 'sugar, granulated sugar, white sugar, açúcar, açúcar branco, açúcar granulado'],
  ['caster-sugar', 'Caster sugar', 190, CUP, 'KA', 0, 'caster sugar, castor sugar, superfine sugar, açúcar fino'],
  ['brown-sugar', 'Brown sugar (packed)', 213, CUP, 'KA', 0, 'brown sugar, light brown sugar, dark brown sugar, soft brown sugar, demerara sugar, açúcar mascavado, açúcar amarelo, açúcar moreno'],
  ['icing-sugar', 'Icing / powdered sugar', 113, CUP, 'KA', 0, "icing sugar, powdered sugar, confectioners sugar, confectioners' sugar, açúcar em pó, açúcar glacé, açúcar de confeiteiro"],
  ['honey', 'Honey', 21, TBSP_US, 'KA', 0, 'honey, mel'],
  ['maple-syrup', 'Maple syrup', 156, HALF, 'KA', 0, 'maple syrup, xarope de ácer, xarope de bordo, xarope de maple'],
  ['golden-syrup', 'Golden / corn syrup', 312, CUP, 'KA', 0, 'golden syrup, corn syrup, glucose syrup, light corn syrup, xarope de glucose, xarope de milho, xarope dourado'],
  ['molasses', 'Molasses / treacle', 85, QUARTER, 'KA', 0, 'molasses, treacle, black treacle, melaço'],
  ['butter', 'Butter / margarine', 113, HALF, 'KA', 0, 'butter, unsalted butter, salted butter, margarine, manteiga, manteiga sem sal, margarina'],
  ['coconut-oil', 'Coconut oil', 113, HALF, 'KA', 0, 'coconut oil, óleo de coco'],
  ['shortening', 'Vegetable shortening', 46, QUARTER, 'KA', 0, 'shortening, vegetable shortening, gordura vegetal'],
  ['oil', 'Vegetable oil', 218, CUP, 'USDA', 1, 'oil, vegetable oil, sunflower oil, canola oil, rapeseed oil, corn oil, óleo, óleo vegetal, óleo de girassol, óleo de colza'],
  ['olive-oil', 'Olive oil', 216, CUP, 'USDA', 1, 'olive oil, extra virgin olive oil, azeite, azeite virgem extra'],
  ['water', 'Water, stock, wine, juice', CUP, CUP, 'W', 1, 'water, stock, broth, wine, white wine, red wine, juice, orange juice, lemon juice, vinegar, coffee, beer, coconut milk, água, caldo, vinho, vinho branco, vinho tinto, sumo, sumo de laranja, sumo de limão, vinagre, café, cerveja, leite de coco'],
  ['milk', 'Milk', 244, CUP, 'USDA', 1, 'milk, whole milk, semi-skimmed milk, skimmed milk, leite, leite gordo, leite meio gordo, leite magro'],
  ['buttermilk', 'Buttermilk', 245, CUP, 'USDA', 1, 'buttermilk, leitelho'],
  ['cream', 'Cream', 238, CUP, 'USDA', 1, 'cream, heavy cream, double cream, single cream, whipping cream, cooking cream, natas, natas para bater, natas de culinária, nata'],
  ['evaporated-milk', 'Evaporated milk', 252, CUP, 'USDA', 1, 'evaporated milk, leite evaporado'],
  ['condensed-milk', 'Sweetened condensed milk', 78, QUARTER, 'KA', 0, 'condensed milk, sweetened condensed milk, leite condensado'],
  ['yogurt', 'Yogurt', 245, CUP, 'USDA', 0, 'yogurt, yoghurt, greek yogurt, plain yogurt, iogurte, iogurte natural, iogurte grego'],
  ['sour-cream', 'Sour cream', 230, CUP, 'USDA', 0, 'sour cream, crème fraîche, creme fraiche, natas azedas'],
  ['soy-sauce', 'Soy sauce', 16, TBSP_US, 'USDA', 1, 'soy sauce, molho de soja, shoyu'],
  ['vanilla', 'Vanilla extract', 4.2, TSP_US, 'USDA', 1, 'vanilla, vanilla extract, vanilla essence, essência de baunilha, extrato de baunilha, baunilha'],
  ['cocoa', 'Cocoa powder', 42, HALF, 'KA', 0, 'cocoa, cocoa powder, unsweetened cocoa, cacau, cacau em pó, cacau magro'],
  ['choc-chips', 'Chocolate chips', 170, CUP, 'KA', 0, 'chocolate chips, choc chips, chocolate chunks, pepitas de chocolate, gotas de chocolate, chocolate em gotas'],
  ['nutella', 'Hazelnut spread', 149, HALF, 'KA', 0, 'nutella, hazelnut spread, chocolate spread, creme de avelã, creme de chocolate'],
  ['peanut-butter', 'Peanut butter', 135, HALF, 'KA', 0, 'peanut butter, manteiga de amendoim'],
  ['tahini', 'Tahini', 128, HALF, 'KA', 0, 'tahini, tahina, tahine, pasta de sésamo'],
  ['jam', 'Jam', 85, QUARTER, 'KA', 0, 'jam, preserves, marmalade, compota, doce de fruta, doce, marmelada, geleia'],
  ['mayonnaise', 'Mayonnaise', 113, HALF, 'KA', 0, 'mayonnaise, mayo, maionese'],
  ['ketchup', 'Ketchup', 17, TBSP_US, 'USDA', 0, 'ketchup, tomato ketchup'],
  ['rice', 'Rice (uncooked)', 99, HALF, 'KA', 0, 'rice, white rice, long grain rice, basmati rice, arborio rice, risotto rice, arroz, arroz agulha, arroz carolino, arroz basmati, arroz arbório'],
  ['oats', 'Rolled oats', 89, CUP, 'KA', 0, 'oats, rolled oats, porridge oats, quick oats, oat flakes, flocos de aveia, aveia'],
  ['quinoa', 'Quinoa (dry)', 177, CUP, 'KA', 0, 'quinoa'],
  ['couscous', 'Couscous (dry)', 173, CUP, 'USDA', 0, 'couscous, cuscuz'],
  ['lentils', 'Lentils (dry)', 192, CUP, 'USDA', 0, 'lentils, red lentils, green lentils, lentilhas, lentilhas vermelhas'],
  ['chickpeas', 'Chickpeas (dry)', 200, CUP, 'USDA', 0, 'dried chickpeas, chickpeas, grão, grão-de-bico, grão de bico'],
  ['breadcrumbs', 'Breadcrumbs (dried)', 28, QUARTER, 'KA', 0, 'breadcrumbs, bread crumbs, dried breadcrumbs, pão ralado'],
  ['panko', 'Panko', 50, CUP, 'KA', 0, 'panko, panko breadcrumbs'],
  ['parmesan', 'Parmesan (grated)', 50, HALF, 'KA', 0, 'parmesan, grated parmesan, parmigiano, parmesão, queijo parmesão, parmesão ralado'],
  ['grated-cheese', 'Grated cheese', 113, CUP, 'KA', 0, 'grated cheese, shredded cheese, cheddar, mozzarella, grated mozzarella, gruyère, gruyere, emmental, queijo ralado, mozarela, mozzarela, queijo flamengo ralado'],
  ['cream-cheese', 'Cream cheese', 227, CUP, 'KA', 0, 'cream cheese, queijo creme, philadelphia, mascarpone'],
  ['ricotta', 'Ricotta', 227, CUP, 'KA', 0, 'ricotta, requeijão'],
  ['salt', 'Salt (fine)', 18, TBSP_US, 'KA', 0, 'salt, table salt, fine salt, fine sea salt, sal, sal fino, sal marinho'],
  ['coarse-salt', 'Kosher / coarse salt', 16, TBSP_US, 'KA', 0, 'kosher salt, coarse salt, morton kosher salt, sal grosso'],
  ['flaky-salt', 'Diamond Crystal / flaky salt', 8, TBSP_US, 'KA', 0, 'diamond crystal, diamond crystal kosher salt, flaky salt, sea salt flakes, flor de sal'],
  ['baking-powder', 'Baking powder', 4, TSP_US, 'KA', 0, 'baking powder, fermento, fermento em pó, fermento químico, fermento para bolos, fermento royal'],
  ['baking-soda', 'Baking soda', 3, TSP_US / 2, 'KA', 0, 'baking soda, bicarbonate of soda, bicarb, bicarbonato, bicarbonato de sódio'],
  ['yeast', 'Instant / dry yeast', 6, TSP_US * 2, 'KA', 0, 'yeast, instant yeast, dry yeast, active dry yeast, fast action yeast, fermento de padeiro, fermento de padeiro seco, fermento biológico, fermento biológico seco, levedura, levedura seca'],
  ['cinnamon', 'Ground cinnamon', 2.6, TSP_US, 'USDA', 0, 'cinnamon, ground cinnamon, canela, canela em pó, canela moída'],
  ['almonds', 'Almonds (whole)', 142, CUP, 'KA', 0, 'almonds, whole almonds, amêndoas, amêndoa, amêndoa inteira'],
  ['sliced-almonds', 'Sliced / flaked almonds', 43, HALF, 'KA', 0, 'sliced almonds, flaked almonds, slivered almonds, amêndoa laminada, amêndoa palitada, amêndoa em lâminas'],
  ['walnuts', 'Walnuts (chopped)', 113, CUP, 'KA', 0, 'walnuts, chopped walnuts, walnut halves, nozes, noz, miolo de noz, nozes picadas'],
  ['pecans', 'Pecans (whole)', 105, CUP, 'KA', 0, 'pecans, pecan halves, nozes pecan, noz pecan'],
  ['hazelnuts', 'Hazelnuts', 142, CUP, 'KA', 0, 'hazelnuts, avelãs, avelã'],
  ['peanuts', 'Peanuts', 142, CUP, 'KA', 0, 'peanuts, amendoins, amendoim'],
  ['pistachios', 'Pistachios (shelled)', 60, HALF, 'KA', 0, 'pistachios, pistachio nuts, pistácios, pistácio, pistachos'],
  ['pine-nuts', 'Pine nuts', 71, HALF, 'KA', 0, 'pine nuts, pinhões, pinhão'],
  ['raisins', 'Raisins', 149, CUP, 'KA', 0, 'raisins, sultanas, passas, uvas passas, passas de uva'],
  ['cranberries', 'Dried cranberries', 57, HALF, 'KA', 0, 'dried cranberries, cranberries, arandos secos, arandos'],
  ['dates', 'Dates (chopped)', 149, CUP, 'KA', 0, 'dates, chopped dates, medjool dates, tâmaras'],
  ['coconut', 'Desiccated coconut', 85, CUP, 'KA', 0, 'coconut, desiccated coconut, shredded coconut, coconut flakes, coco ralado, coco'],
  ['sesame', 'Sesame seeds', 71, HALF, 'KA', 0, 'sesame, sesame seeds, sésamo, sementes de sésamo'],
  ['chia', 'Chia seeds', 37, QUARTER, 'KA', 0, 'chia, chia seeds, sementes de chia'],
  ['flaxseed', 'Flaxseed', 35, QUARTER, 'KA', 0, 'flaxseed, flaxseeds, linseed, linhaça, sementes de linhaça'],
  ['poppy', 'Poppy seeds', 18, TBSP_US * 2, 'KA', 0, 'poppy seeds, sementes de papoila, papoila'],
  ['pumpkin', 'Pumpkin purée', 227, CUP, 'KA', 0, 'pumpkin purée, pumpkin puree, puré de abóbora, abóbora'],
  ['banana', 'Mashed banana', 227, CUP, 'KA', 0, 'mashed banana, mashed bananas, banana esmagada, banana amassada, puré de banana'],
];

export const SOURCE_INFO = {
  KA: { label: 'King Arthur Baking', url: 'https://www.kingarthurbaking.com/learn/ingredient-weight-chart', title: 'Ingredient Weight Chart' },
  USDA: { label: 'USDA FoodData Central', url: 'https://fdc.nal.usda.gov/', title: 'household portion weights (SR Legacy)' },
  W: { label: 'Assumed ≈ water', url: '', title: '1 ml ≈ 1 g' },
};

/** Lowercase, no accents, punctuation to spaces, simple plurals dropped ("amêndoas" → "amendoa"). */
export function normName(s) {
  return ' ' + String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ') + ' ';
}

export const DENSITIES = D.map(([id, name, grams, ml, src, liquid, aliases]) => ({
  id, name, gPerMl: grams / ml, src, liquid: !!liquid,
  aliases: aliases.split(',').map(a => a.trim()).filter(Boolean),
}));
export const DENSITY_BY_ID = Object.fromEntries(DENSITIES.map(d => [d.id, d]));
const ALIAS_INDEX = DENSITIES
  .flatMap(d => d.aliases.map(a => [normName(a), d]))
  .sort((a, b) => b[0].length - a[0].length);

/** Find the density entry for an ingredient name: the longest alias that appears as whole words wins. */
export function findDensity(name) {
  const n = normName(name);
  if (n.trim() === '') return null;
  for (const [a, d] of ALIAS_INDEX) if (n.includes(a)) return d;
  return null;
}

/** grams in one US cup, for the info table. */
export const gramsPerUsCup = (d) => d.gPerMl * CUP;

const EGG_RE = /\b(eggs?|ovos?|egg yolks?|yolks?|gemas?|egg whites?|claras?)\b/i;
export const isEgg = (name) => EGG_RE.test(String(name).normalize('NFC'));

/* ---------- Line parser ---------- */

const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, dozen: 12,
  half: 0.5, um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, meia: 0.5, meio: 0.5, 'dúzia': 12 };
const NUM = String.raw`\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d*[.,]\d+|\d+`;
const QTY_RE = new RegExp(String.raw`^(${NUM})(?:\s*(?:-|–|—|to|a|até|or|ou)\s*(${NUM}))?`, 'i');

function matchUnit(rest) {
  const low = rest.toLowerCase();
  for (const [alias, key] of ALIAS_LIST) {
    if (!low.startsWith(alias)) continue;
    const next = low.charAt(alias.length);
    // Must end at a word boundary ("l" must not eat "large"); an alias ending in "." already does.
    if (next && /[\p{L}\d]/u.test(next) && !alias.endsWith('.')) continue;
    return { key, len: alias.length };
  }
  return null;
}

/**
 * Parse one ingredient line into { raw, qty, qty2, unit, name }.
 * qty null = no quantity (e.g. "salt to taste"), which is never scaled.
 */
export function parseLine(raw) {
  const line = String(raw ?? '').trim();
  const out = { raw: line, qty: null, qty2: null, unit: null, name: line };
  let s = normalizeFractions(line).replace(/^\s*(?:[-*•·▪◦‣–]|\d+[.)](?=\s))\s*/, '').trim();
  out.name = s;
  let qty = null, qty2 = null;
  const m = s.match(QTY_RE);
  if (m && !/^\d+\s*[.)]?\s*$/.test(s)) {
    qty = parseNum(m[1]); qty2 = m[2] ? parseNum(m[2]) : null;
    // "1 1/2" may have swallowed a range start: "2 1/2-3" is fine; reject nonsense ranges.
    if (qty2 != null && !(qty2 > qty)) qty2 = null;
    s = s.slice(m[0].length);
  } else {
    const w = s.match(/^([\p{L}]+)\s+/u);
    const n = w && NUMBER_WORDS[w[1].toLowerCase()];
    if (n) {
      const after = s.slice(w[0].length).replace(/^(?:a|an|de)\s+/i, '');
      const u = matchUnit(after);
      const vague = /^(?:pouco|pouquinho|little|bit|few|couple|q\.?b)/i.test(after);
      // "a"/"an" only counts as 1 before a unit ("a pinch of salt", not "a little oil").
      if (!vague && (u || !['a', 'an'].includes(w[1].toLowerCase()))) { qty = n; s = after; }
    }
  }
  if (qty == null || !(qty > 0)) return out;
  s = s.replace(/^\s*x\s+/i, ' ').trimStart();
  const u = matchUnit(s);
  let unit = null;
  if (u) { unit = u.key; s = s.slice(u.len); }
  s = s.replace(/^\s*\.?\s*/, '').replace(/^(?:of|de|do|da|dos|das)\s+/i, '').trim();
  // "1 cup (120 g) flour" → "flour (120 g)"
  const paren = s.match(/^(\([^)]*\))\s*(.+)$/);
  if (paren) s = `${paren[2]} ${paren[1]}`;
  return { raw: line, qty, qty2, unit, name: s || (unit ? '' : line) };
}

export function parseIngredients(text) {
  return String(text ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(parseLine);
}

/* ---------- Conversion ---------- */

/** Amount in base units: { kind: 'mass', g } or { kind: 'volume', ml } or null for counts / no unit. */
export function toBase(qty, unit, cup = 'us') {
  const u = UNITS[unit];
  if (!u || !Number.isFinite(qty)) return null;
  if (u.kind === 'mass') return { kind: 'mass', g: qty * u.g };
  if (u.kind === 'volume') return { kind: 'volume', ml: qty * unitMl(unit, cup) };
  return null;
}

/** Convert qty from one unit to another, crossing volume↔mass with a density in g/ml. NaN when impossible. */
export function convert(qty, from, to, { cup = 'us', density = null } = {}) {
  const b = toBase(qty, from, cup), T = UNITS[to];
  if (!b || !T || T.kind === 'count') return NaN;
  const gPerMl = density && (typeof density === 'number' ? density : density.gPerMl);
  let g = b.kind === 'mass' ? b.g : null, ml = b.kind === 'volume' ? b.ml : null;
  if (T.kind === 'mass') {
    if (g == null) { if (!gPerMl) return NaN; g = ml * gPerMl; }
    return g / T.g;
  }
  if (ml == null) { if (!gPerMl) return NaN; ml = g / gPerMl; }
  return ml / unitMl(to, cup);
}

/* ---------- Kitchen rounding ---------- */

/** Round grams or ml the way you'd weigh them: 118,3 → 120, 7,3 → 7,5, 0,63 → 0,6. */
export function roundKitchen(x) {
  if (!Number.isFinite(x) || x <= 0) return 0;
  const step = x < 1 ? 0.1 : x < 10 ? 0.5 : x < 100 ? 1 : x < 500 ? 5 : x < 2000 ? 10 : 50;
  const r = Math.round(x / step) * step;
  return Math.max(step, +r.toFixed(2));
}

/** "120 g", "1,25 kg", "250 ml", "1,5 l". */
export function fmtMetric(x, kind) {
  const r = roundKitchen(x);
  if (r >= 1000) return fmtNum(r / 1000, 2) + (kind === 'mass' ? ' kg' : ' l');
  return fmtNum(r, 1) + (kind === 'mass' ? ' g' : ' ml');
}

/** Eggs: whole numbers, or a half as "+ ½ beaten" (≈ 25 g of a large egg). */
export function fmtEggs(n) {
  if (!(n > 0)) return '0';
  const whole = Math.floor(n), frac = n - whole;
  if (frac < 0.25) return String(whole || 1);
  if (frac >= 0.75) return String(whole + 1);
  return whole ? `${whole} + ½ beaten` : '½ beaten';
}

/** Countable things (onions, cans, cloves): quarters below 3, halves below 10, whole above. */
export function fmtCount(n) {
  if (!(n > 0)) return '0';
  const step = n < 3 ? 0.25 : n < 10 ? 0.5 : 1;
  const r = Math.max(step, Math.round(n / step) * step);
  return fmtFraction(r);
}

export function fmtQty(q, q2, fmt) {
  return q2 != null ? `${fmt(q)}–${fmt(q2)}` : fmt(q);
}

const unitWord = (key, n) => {
  const u = UNITS[key];
  return n > 1 && u.plural ? u.plural : u.label;
};

/** Spoon/cup amounts in the friendliest unit: < 1 tbsp → tsp, < ¼ cup → tbsp. */
function bestSpoon(ml, cup) {
  const c = unitMl('cup', cup);
  if (ml >= c / 4 - 0.01) return ['cup', ml / c];
  if (ml >= 15 - 0.01) return ['tbsp', ml / 15];
  return ['tsp', ml / 5];
}

/**
 * Display a parsed line scaled by factor. opts: { metric (bool), cup, densityId (override) }.
 * Returns { amount, unitLabel, name, alt, approx, density, scaled: bool, kind }.
 */
export function displayLine(p, factor, { metric = true, cup = 'us', densityId = null } = {}) {
  const res = { amount: '', name: p.name, alt: '', approx: false, density: null, scaled: false, kind: 'none' };
  if (p.qty == null) { res.name = p.raw; return res; }
  res.scaled = true;
  const q = p.qty * factor, q2 = p.qty2 != null ? p.qty2 * factor : null;
  const density = densityId ? DENSITY_BY_ID[densityId] || null : findDensity(p.name);
  res.density = density;
  const u = p.unit ? UNITS[p.unit] : null;

  if (!u || u.kind === 'count') {
    res.kind = 'count';
    const egg = !u && isEgg(p.name);
    const f = egg ? fmtEggs : fmtCount;
    res.amount = fmtQty(q, q2, f) + (u ? ' ' + unitWord(p.unit, q2 ?? q) : '');
    if (egg) res.alt = `≈ ${fmtMetric(q * 50, 'mass')}${q2 != null ? '–' + fmtMetric(q2 * 50, 'mass') : ''} without shell (large)`;
    return res;
  }

  const orig = (x) => {
    if (u.kind === 'volume' && ['cup', 'tbsp', 'tsp', 'dsp'].includes(p.unit)) {
      const [k, n] = bestSpoon(x * unitMl(p.unit, cup), cup);
      return [k, n];
    }
    return [p.unit, x];
  };
  const origStr = () => {
    const [k, n] = orig(q);
    const fmtO = (x) => (UNITS[k].kind === 'mass' || ['ml', 'cl', 'dl', 'l'].includes(k) ? fmtNum(x, k === 'lb' || k === 'kg' || k === 'l' ? 2 : 1) : fmtFraction(x));
    // A range keeps one unit: "3–4½ tbsp", not "3 tbsp–¼ cup".
    const n2 = q2 == null ? null : k === p.unit ? q2 : (q2 * unitMl(p.unit, cup)) / unitMl(k, cup);
    return `${fmtQty(n, n2, fmtO)} ${unitWord(k, n2 ?? n)}`;
  };

  const base = toBase(q, p.unit, cup), base2 = q2 != null ? toBase(q2, p.unit, cup) : null;
  let kind = base.kind, v = base.kind === 'mass' ? base.g : base.ml, v2 = base2 ? (base2.kind === 'mass' ? base2.g : base2.ml) : null;
  if (kind === 'volume' && density && !density.liquid) {
    kind = 'mass'; v *= density.gPerMl; if (v2 != null) v2 *= density.gPerMl; res.approx = true;
  } else if (kind === 'mass' && density && density.liquid && p.unit !== 'g' && p.unit !== 'kg') {
    kind = 'volume'; v /= density.gPerMl; if (v2 != null) v2 /= density.gPerMl; res.approx = true;
  }
  res.kind = kind;
  const metricStr = (res.approx ? '≈ ' : '') + (v2 != null ? `${fmtMetric(v, kind).replace(/ \S+$/, '')}–${fmtMetric(v2, kind)}` : fmtMetric(v, kind));
  const isMetricUnit = ['g', 'kg', 'mg', 'ml', 'cl', 'dl', 'l'].includes(p.unit);
  if (metric) {
    res.amount = metricStr;
    if (!isMetricUnit) res.alt = origStr();
  } else {
    res.amount = origStr();
    if (!isMetricUnit || res.approx) res.alt = metricStr;
  }
  return res;
}

/* ---------- Scaling ---------- */

export const PAN_SHAPES = { round: 'Round', square: 'Square', rect: 'Rectangular' };

/** Pan area in cm² (or in², same units in, same units out). round: a = diameter; square: a = side; rect: a × b. */
export function panArea(shape, a, b) {
  if (!(a > 0)) return NaN;
  if (shape === 'round') return Math.PI * (a / 2) ** 2;
  if (shape === 'square') return a * a;
  if (shape === 'rect') return b > 0 ? a * b : NaN;
  return NaN;
}

/**
 * Scale factor from settings:
 *  { mode: 'servings', from, to } | { mode: 'factor', factor } |
 *  { mode: 'ingredient', line (parsed), have, haveUnit, cup, densityId } | { mode: 'pan', from: {shape,a,b}, to: {shape,a,b} }
 * Returns { factor, error }.
 */
export function scaleFactor(s) {
  const bad = (error) => ({ factor: NaN, error });
  switch (s.mode) {
    case 'servings': {
      if (!(s.from > 0)) return bad('Set how many servings the recipe makes.');
      if (!(s.to > 0)) return bad('Set how many servings you want.');
      return { factor: s.to / s.from, error: '' };
    }
    case 'factor': return s.factor > 0 ? { factor: s.factor, error: '' } : bad('Enter a factor above 0.');
    case 'ingredient': {
      const p = s.line;
      if (!p || p.qty == null) return bad('Pick an ingredient that has an amount.');
      if (!(s.have > 0)) return bad('Enter how much you have.');
      const hu = s.haveUnit === undefined ? p.unit || '' : s.haveUnit === 'count' ? '' : s.haveUnit;
      const countLike = (k) => !k || UNITS[k].kind === 'count';
      if (countLike(p.unit) || countLike(hu)) {
        if ((p.unit || '') !== hu) return bad('Use the same unit as the recipe for this ingredient.');
        return { factor: s.have / p.qty, error: '' };
      }
      const density = s.densityId ? DENSITY_BY_ID[s.densityId] : findDensity(p.name);
      const haveInRecipeUnit = convert(s.have, hu, p.unit, { cup: s.cup, density });
      if (!Number.isFinite(haveInRecipeUnit)) return bad(`Can't convert ${UNITS[hu].label} to ${UNITS[p.unit].label} for this ingredient.`);
      return { factor: haveInRecipeUnit / p.qty, error: '' };
    }
    case 'pan': {
      const A = panArea(s.from?.shape, s.from?.a, s.from?.b), B = panArea(s.to?.shape, s.to?.a, s.to?.b);
      if (!(A > 0)) return bad('Enter the size of the recipe’s tin.');
      if (!(B > 0)) return bad('Enter the size of your tin.');
      return { factor: B / A, error: '' };
    }
    default: return bad('Unknown mode.');
  }
}

/** "×1,5" */
export const fmtFactor = (f) => '×' + fmtNum(f, f < 1 ? 3 : 2);

/* ---------- Oven ---------- */

export const GAS_MARKS = [[0.25, 110], [0.5, 120], [1, 140], [2, 150], [3, 170], [4, 180], [5, 190], [6, 200], [7, 220], [8, 230], [9, 240], [10, 260]];
export const fToC = (f) => (f - 32) * 5 / 9;
export const cToF = (c) => c * 9 / 5 + 32;
export const FAN_DROP_C = 20;

/** Closest gas mark for a conventional °C (null outside the dial). */
export function gasMark(c) {
  if (!(c >= 100 && c <= 275)) return null;
  let best = GAS_MARKS[0];
  for (const g of GAS_MARKS) if (Math.abs(g[1] - c) < Math.abs(best[1] - c)) best = g;
  return best[0];
}
export const fmtGas = (g) => (g == null ? '–' : g < 1 ? fmtFraction(g) : String(g));
export const round5 = (x) => Math.round(x / 5) * 5;

/** Oven setting from a value and scale ('c', 'f', 'gas'), plus whether the given value is for a fan oven.
    Returns conventional and fan °C, °F and gas mark. */
export function oven(value, scale = 'c', isFan = false) {
  let c;
  if (scale === 'f') c = fToC(value);
  else if (scale === 'gas') { const g = GAS_MARKS.find(x => x[0] === value); c = g ? g[1] : NaN; }
  else c = value;
  if (!Number.isFinite(c)) return null;
  if (isFan) c += FAN_DROP_C;
  return { c: round5(c), fan: round5(c - FAN_DROP_C), f: round5(cToF(c)), gas: gasMark(c) };
}

/* ---------- Steps: durations and temperatures ---------- */

const N = String.raw`\d+(?:[.,]\d+)?`;
const RANGE_SEP = String.raw`\s*(?:-|–|—|to|a|ou|or)\s*`;
const H = String.raw`horas?|hours?|hrs?|h`;
const M = String.raw`minutos?|minutes?|mins?|m(?=\s|$|[.,;)])`;
const S = String.raw`segundos?|seconds?|secs?`;
const DUR_RE = new RegExp(
  String.raw`(?<!\w)(?:(${N})(?:${RANGE_SEP}(${N}))?\s*(${H})\b(?:\s*(?:and|e)?\s*(\d+)\s*(?:${M})\b)?` +
  String.raw`|(${N})(?:${RANGE_SEP}(${N}))?\s*(${M})\b` +
  String.raw`|(${N})(?:${RANGE_SEP}(${N}))?\s*(${S})\b` +
  String.raw`|(half an hour|meia hora|an hour|uma hora))`, 'giu');

const n = (x) => parseFloat(String(x).replace(',', '.'));

/** Find durations in a step: [{ index, length, text, seconds, maxSeconds }] (a range uses its lower bound). */
export function findDurations(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(DUR_RE)) {
    let sec, max = null;
    if (m[1]) { sec = n(m[1]) * 3600 + (m[4] ? +m[4] * 60 : 0); if (m[2]) max = n(m[2]) * 3600; }
    else if (m[5]) { sec = n(m[5]) * 60; if (m[6]) max = n(m[6]) * 60; }
    else if (m[8]) { sec = n(m[8]); if (m[9]) max = n(m[9]); }
    else sec = /half|meia/i.test(m[11]) ? 1800 : 3600;
    if (!(sec > 0) || sec > 48 * 3600) continue;
    out.push({ index: m.index, length: m[0].length, text: m[0], seconds: Math.round(sec), maxSeconds: max && max > sec ? Math.round(max) : null });
  }
  return out;
}

const TEMP_RE = /(\d{2,3})\s*(?:°|º|degrees?|graus)?\s*(F|C)\b|gas mark\s*(\d{1,2}|½|¼)/gi;
/** Find oven temperatures: [{ index, length, text, scale: 'c'|'f'|'gas', value }]. */
export function findTemps(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(TEMP_RE)) {
    if (m[3]) { out.push({ index: m.index, length: m[0].length, text: m[0], scale: 'gas', value: parseNum(m[3]) }); continue; }
    const v = +m[1], scale = m[2].toLowerCase();
    // Skip things like "5 C" that are not oven temperatures.
    if (scale === 'f' ? v < 150 || v > 600 : v < 50 || v > 300) continue;
    if (!/[°º]|degree|graus/i.test(m[0]) && !/^\d+\s*[FC]$/i.test(m[0])) continue;
    out.push({ index: m.index, length: m[0].length, text: m[0], scale, value: v });
  }
  return out;
}

/** Duration "1 h 05 min", "9 min", "45 s" for labels. */
export function fmtDurationShort(sec) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return `${h} h${m ? ' ' + String(m).padStart(2, '0') + ' min' : ''}`;
  if (m) return `${m} min${s ? ' ' + s + ' s' : ''}`;
  return `${s} s`;
}

/** Clock "1:05:09", "9:00", "0:45". */
export function fmtClock(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Parse a timer length typed by a person: "9" (min), "9:30", "1:05:00", "1h30", "1h 30m", "90s", "2,5". Seconds or NaN. */
export function parseTimerInput(input) {
  const s = String(input ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return NaN;
  let m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (m) return m[3] !== undefined ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2];
  m = s.match(/^(\d+)\s*s(?:ec(?:onds?|s)?|egundos?)?$/);
  if (m) return +m[1];
  m = s.match(/^(?:(\d+(?:[.,]\d+)?)\s*h(?:ours?|oras?|rs?)?)?\s*(?:(\d+(?:[.,]\d+)?)\s*(?:m(?:in(?:utes?|utos?|s)?)?)?)?\s*(?:(\d+)\s*s(?:ec(?:onds?|s)?|egundos?)?)?$/);
  if (m && (m[1] || m[2] || m[3])) return Math.round((m[1] ? n(m[1]) * 3600 : 0) + (m[2] ? n(m[2]) * 60 : 0) + (m[3] ? +m[3] : 0));
  const v = parseNum(s);
  return v > 0 ? Math.round(v * 60) : NaN;
}

/* ---------- Timers (pure; all times in ms) ---------- */

export const TIMER_PRESETS = [
  ['Soft egg', 6 * 60], ['Hard egg', 10 * 60], ['Pasta', 9 * 60], ['Rice', 18 * 60],
  ['Tea', 4 * 60], ['Oven', 25 * 60], ['Resting', 5 * 60], ['Proofing', 60 * 60],
];

let idSeq = 0;
export const uid = () => Date.now().toString(36) + (idSeq++).toString(36) + Math.random().toString(36).slice(2, 6);

export function newTimer(label, seconds) {
  const ms = Math.round(seconds * 1000);
  return { id: uid(), label: String(label || 'Timer').slice(0, 40), total: ms, left: ms, endAt: null, status: 'ready' };
}
export const remaining = (t, now) => (t.status === 'running' ? Math.max(0, t.endAt - now) : t.status === 'done' ? 0 : t.left);
export function startTimer(t, now) {
  if (t.status === 'running') return t;
  const left = t.status === 'done' || t.left <= 0 ? t.total : t.left;
  return { ...t, status: 'running', endAt: now + left, left };
}
export function pauseTimer(t, now) {
  if (t.status !== 'running') return t;
  return { ...t, status: 'paused', left: Math.max(0, t.endAt - now), endAt: null };
}
export const resetTimer = (t) => ({ ...t, status: 'ready', left: t.total, endAt: null });
/** +1 min (or any delta). A finished timer starts again with the extra time (snooze). */
export function addTime(t, now, ms = 60000) {
  if (t.status === 'done') return { ...t, status: 'running', endAt: now + ms, left: ms, total: Math.max(t.total, ms) };
  if (t.status === 'running') return { ...t, endAt: t.endAt + ms, total: t.total + ms };
  return { ...t, left: t.left + ms, total: t.total + ms };
}
/** Mark running timers that reached zero as done. Returns { timers, finished: [ids] }. */
export function tickTimers(timers, now) {
  const finished = [];
  const next = timers.map(t => {
    if (t.status === 'running' && t.endAt <= now) { finished.push(t.id); return { ...t, status: 'done', left: 0, doneAt: t.endAt }; }
    return t;
  });
  return { timers: next, finished };
}
export function normalizeTimers(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(t => t && typeof t.id === 'string' && t.total > 0).slice(0, 30).map(t => ({
    id: t.id, label: String(t.label || 'Timer').slice(0, 40), total: +t.total,
    left: Number.isFinite(+t.left) ? Math.max(0, +t.left) : +t.total,
    endAt: t.endAt != null && Number.isFinite(+t.endAt) && t.status === 'running' ? +t.endAt : null,
    status: ['ready', 'running', 'paused', 'done'].includes(t.status) ? t.status : 'ready',
    ...(t.doneAt ? { doneAt: +t.doneAt } : {}),
  })).map(t => (t.status === 'running' && t.endAt == null ? { ...t, status: 'paused' } : t));
}

/* ---------- Recipes ---------- */

export function blankRecipe() {
  return { id: uid(), name: '', servings: 4, ingredients: '', steps: '', notes: '', tags: [], overrides: {}, created: Date.now(), updated: Date.now() };
}

export function parseTags(s) {
  return [...new Set(String(s ?? '').split(/[,;#]/).map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
}

function normOverride(o) {
  if (!o || typeof o !== 'object') return null;
  const qty = Number.isFinite(+o.qty) && +o.qty > 0 ? +o.qty : null;
  return {
    qty, qty2: qty != null && Number.isFinite(+o.qty2) && +o.qty2 > qty ? +o.qty2 : null,
    unit: o.unit && UNITS[o.unit] ? o.unit : null,
    name: String(o.name ?? '').slice(0, 200),
    densityId: o.densityId === 'none' || (o.densityId && DENSITY_BY_ID[o.densityId]) ? o.densityId : null,
  };
}

export function normalizeRecipe(r) {
  if (!r || typeof r !== 'object') return null;
  const str = (v, max) => String(v ?? '').slice(0, max);
  const out = {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : uid(),
    name: str(r.name, 120).trim(),
    servings: Number.isFinite(+r.servings) && +r.servings > 0 ? Math.min(999, +r.servings) : 4,
    ingredients: str(r.ingredients, 20000), steps: str(r.steps, 40000), notes: str(r.notes, 10000),
    tags: Array.isArray(r.tags) ? parseTags(r.tags.join(',')) : parseTags(r.tags),
    overrides: {},
    created: Number.isFinite(+r.created) ? +r.created : Date.now(),
    updated: Number.isFinite(+r.updated) ? +r.updated : Date.now(),
  };
  if (r.overrides && typeof r.overrides === 'object') {
    for (const [k, v] of Object.entries(r.overrides).slice(0, 300)) { const o = normOverride(v); if (o) out.overrides[k.slice(0, 300)] = o; }
  }
  return out;
}

export function normalizeRecipes(list) {
  return Array.isArray(list) ? list.map(normalizeRecipe).filter(Boolean) : [];
}

/** Apply a hand-fixed override to a parsed line. */
export function applyOverride(p, o) {
  if (!o) return p;
  return { ...p, qty: o.qty, qty2: o.qty2, unit: o.unit, name: o.name || p.name, densityId: o.densityId, fixed: true };
}

/** Lines of a recipe with overrides applied (keyed by the raw line text). */
export function recipeLines(r) {
  return parseIngredients(r.ingredients).map(p => applyOverride(p, r.overrides?.[p.raw]));
}

export function searchRecipes(list, q) {
  const terms = normName(q).trim().split(' ').filter(Boolean);
  if (!terms.length) return list;
  return list.filter(r => {
    const hay = normName([r.name, r.tags.join(' '), r.ingredients, r.notes].join(' '));
    return terms.every(t => hay.includes(t));
  });
}

/* ---------- Backup ---------- */

export function exportData(recipes, now = new Date(), photos = {}) {
  const out = { app: APP_ID, version: DATA_VERSION, exportedAt: now.toISOString(), recipes };
  const ph = cleanPhotos(photos, recipes);
  if (Object.keys(ph).length) out.photos = ph;
  return out;
}

/** Photos travel as small JPEG/PNG/WebP data URLs keyed by recipe id. */
export const PHOTO_MAX_CHARS = 400000;
export function cleanPhotos(photos, recipes) {
  const ids = new Set(recipes.map(r => r.id)), out = {};
  if (!photos || typeof photos !== 'object') return out;
  for (const [id, v] of Object.entries(photos)) {
    if (ids.has(id) && typeof v === 'string' && v.length < PHOTO_MAX_CHARS && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) out[id] = v;
  }
  return out;
}

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { recipes: [], photos: {}, errors: ['This file is not valid JSON.'] }; }
  const list = Array.isArray(data) ? data : data && data.recipes;
  if (!Array.isArray(list)) return { recipes: [], photos: {}, errors: ['No recipes found in this file.'] };
  if (!Array.isArray(data) && data.app && data.app !== APP_ID) return { recipes: [], photos: {}, errors: [`This backup is from another app (${String(data.app).slice(0, 40)}).`] };
  const recipes = normalizeRecipes(list).filter(r => r.name || r.ingredients);
  const photos = Array.isArray(data) ? {} : cleanPhotos(data.photos, recipes);
  return { recipes, photos, errors: recipes.length ? [] : ['No recipes found in this file.'], exportedAt: data.exportedAt || null };
}

/** Preview of an import: counts for merge. */
export function importPlan(current, incoming) {
  const byId = new Map(current.map(r => [r.id, r]));
  let added = 0, updated = 0, same = 0;
  for (const r of incoming) {
    const c = byId.get(r.id);
    if (!c) added++;
    else if (r.updated > c.updated) updated++;
    else same++;
  }
  return { added, updated, same, total: incoming.length };
}

/** Merge (newer `updated` wins for the same id) or replace. */
export function applyImport(current, incoming, mode = 'merge') {
  if (mode === 'replace') return incoming.slice();
  const byId = new Map(current.map(r => [r.id, r]));
  for (const r of incoming) {
    const c = byId.get(r.id);
    if (!c || r.updated > c.updated) byId.set(r.id, r);
  }
  return [...byId.values()];
}

/** Ids of imported recipes that end up in the result (new, newer, or everything on replace): their photos come along. */
export function importWinners(current, incoming, mode = 'merge') {
  if (mode === 'replace') return incoming.map(r => r.id);
  const byId = new Map(current.map(r => [r.id, r]));
  return incoming.filter(r => { const c = byId.get(r.id); return !c || r.updated > c.updated; }).map(r => r.id);
}

/* ---------- Photos ---------- */

const EMOJI_RULES = [
  ['🍕', /\bpizza/], ['🍝', /\b(?:pasta|spaghetti|esparguete|massa|lasanha|lasagna|macarr|penne|tagliatelle|carbonara|bolonhesa|bolognese)/],
  ['🍰', /\b(?:cake|bolo|cheesecake|torta|tarte|sponge|pao de lo|muffin|cupcake|brownie)/], ['🍪', /\b(?:cookie|biscoito|bolacha|biscuit)/],
  ['🥧', /\b(?:pie|quiche|empada|tart)\b/], ['🍮', /\b(?:pudim|pudding|flan|leite creme|creme brulee|mousse|arroz doce)/],
  ['🥞', /\b(?:pancake|panqueca|crepe|waffle|french toast|rabanada)/], ['🍞', /\b(?:bread|pao|broa|loaf|focaccia|brioche|baguette)/],
  ['🍲', /\b(?:soup|sopa|caldo verde|stew|guisado|ensopado|chili|curry|caril|feijoada|cozido)/], ['🥗', /\b(?:salad|salada)/],
  ['🍚', /\b(?:rice|arroz|risotto|risoto|paella)/], ['🍔', /\b(?:burger|hamburguer|hambúrguer)/],
  ['🐟', /\b(?:fish|peixe|bacalhau|cod|salmon|salmao|tuna|atum|sardinha|sardine|polvo|octopus)/], ['🦐', /\b(?:shrimp|prawn|camarao|camaroes|marisco|seafood)/],
  ['🍗', /\b(?:chicken|frango|galinha|turkey|peru)/], ['🥩', /\b(?:beef|steak|vaca|bife|pork|porco|lamb|borrego|carne|meat)/],
  ['🥚', /\b(?:omelet|omelete|frittata|ovos mexidos|scrambled)/], ['🍫', /\b(?:chocolate|cacau|cocoa)/],
  ['🍎', /\b(?:apple|maca|fruit|fruta|banana|strawberr|morango|berries|frutos vermelhos)/], ['🥦', /\b(?:vegetable|legumes|broccoli|brocolos|vegan|tofu)/],
];

/** Emoji for a recipe's drawn cover, from the name first, then tags and ingredients. */
export function foodEmoji(recipe) {
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const text of [recipe.name, (recipe.tags || []).join(' '), recipe.ingredients]) {
    const t = norm(text);
    for (const [e, re] of EMOJI_RULES) if (re.test(t)) return e;
  }
  return '🍽️';
}

/** Two colours for the cover background, stable per recipe. */
export function placeholderColors(recipe) {
  const pairs = [['#fed7aa', '#c2410c'], ['#fde68a', '#d97706'], ['#fecaca', '#b91c1c'], ['#d9f99d', '#4d7c0f'], ['#fbcfe8', '#be185d'], ['#e7e5e4', '#78716c'], ['#bae6fd', '#0369a1']];
  let h = 2166136261;
  for (const ch of String(recipe.id || recipe.name || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return pairs[(h >>> 0) % pairs.length];
}

/* ---------- Share text ---------- */

export function shareText(recipe, lines, factor, opts) {
  const servings = recipe.servings * factor;
  const head = `${recipe.name || 'Recipe'}${Number.isFinite(servings) ? ` (${fmtNum(servings, 1)} servings)` : ''}`;
  const body = lines.map(p => {
    const d = displayLine(p, factor, opts);
    return d.scaled ? `• ${d.amount}${d.name ? ' ' + d.name : ''}` : `• ${d.name}`;
  });
  return [head, '', ...body].join('\n');
}
