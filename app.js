/* Recipe Scaler: UI, storage, timers. All maths lives in core.js. */
import * as C from './core.js';

const K = { settings: 'recipe-scaler-settings', draft: 'recipe-scaler-draft', recipes: 'recipe-scaler-recipes', timers: 'recipe-scaler-timers', theme: 'recipe-scaler-theme' };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- Storage (prefixed keys, never throws) ---------- */
let storageOk = true;
function lsGet(k) { try { return localStorage.getItem(k); } catch { storageOk = false; return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch { storageOk = false; $('#storage-banner').hidden = false; return false; } }
function lsJSON(k) { try { return JSON.parse(lsGet(k) || 'null'); } catch { return null; } }

const TABS = ['recipe', 'convert', 'saved', 'timers'];
const settings = { tab: 'recipe', metric: true, cup: 'us', ovenScale: 'f', ...(lsJSON(K.settings) || {}) };
if (!TABS.includes(settings.tab)) settings.tab = 'recipe';
if (!C.CUPS[settings.cup]) settings.cup = 'us';
const saveSettings = () => lsSet(K.settings, JSON.stringify(settings));

const defaultScale = (servings = 4) => ({
  mode: 'servings', from: servings, to: servings, factor: 1, custom: '', ingKey: '', have: '', haveUnit: '',
  pan: { from: { shape: 'round', a: '20', b: '' }, to: { shape: 'round', a: '24', b: '' } },
});
function loadDraft() {
  const d = lsJSON(K.draft);
  const recipe = C.normalizeRecipe(d && d.recipe) || C.blankRecipe();
  const scale = { ...defaultScale(recipe.servings), ...(d && d.scale && typeof d.scale === 'object' ? d.scale : {}) };
  if (!['servings', 'factor', 'ingredient', 'pan'].includes(scale.mode)) scale.mode = 'servings';
  if (!scale.pan || !scale.pan.from || !scale.pan.to) scale.pan = defaultScale().pan;
  return { recipe, scale };
}
let draft = loadDraft();
let recipes = C.normalizeRecipes(lsJSON(K.recipes));
let timers = C.normalizeTimers(lsJSON(K.timers));
let draftTimer = 0;
const saveDraft = (now = false) => {
  clearTimeout(draftTimer);
  const go = () => lsSet(K.draft, JSON.stringify(draft));
  if (now) go(); else draftTimer = setTimeout(go, 250);
};
/* Tells Tuna Sync (Google Drive) that the synced data changed: saved recipes, their photos, unit settings.
   Pulls from Drive write with lsSet directly and never call this, so they don't echo back. */
function syncChanged() { try { window.TunaSync?.changed('recipe-scaler'); } catch { /* sync is optional */ } }
const saveRecipes = () => { lsSet(K.recipes, JSON.stringify(recipes)); syncChanged(); };
const saveTimers = () => lsSet(K.timers, JSON.stringify(timers));
addEventListener('pagehide', () => { saveDraft(true); saveTimers(); });

/* ---------- Toast and announcements ---------- */
let toastTimer = 0, toastAction = null;
function toast(text, actionLabel, action) {
  const el = $('#toast');
  const top = [...$$('dialog[open]')].pop();
  (top || document.body).appendChild(el);
  $('#toast-text').textContent = text;
  const b = $('#toast-btn');
  toastAction = action || null;
  b.hidden = !action; b.textContent = actionLabel || '';
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; toastAction = null; }, action ? 5000 : 4000);
}
$('#toast-btn').addEventListener('click', () => { const a = toastAction; $('#toast').hidden = true; toastAction = null; a && a(); });
const announce = (msg) => { const a = $('#announcer'); a.textContent = ''; setTimeout(() => { a.textContent = msg; }, 30); };

/* ---------- Theme ---------- */
function currentTheme() {
  const t = document.documentElement.dataset.theme;
  return t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
function paintThemeBtn() {
  const dark = currentTheme() === 'dark', b = $('#theme-btn');
  const lbl = dark ? 'Switch to light mode' : 'Switch to dark mode';
  b.setAttribute('aria-label', lbl); b.title = lbl; b.innerHTML = icon(dark ? 'sun' : 'moon');
}
$('#theme-btn').addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next; lsSet(K.theme, next); paintThemeBtn();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintThemeBtn);
paintThemeBtn();

/* ---------- Tabs ---------- */
function showTab(tab, focus = false) {
  settings.tab = tab; saveSettings();
  $('#toast').hidden = true; toastAction = null; clearTimeout(toastTimer);
  for (const t of TABS) {
    const btn = $(`#tab-${t}`), view = $(`#view-${t}`), on = t === tab;
    btn.setAttribute('aria-selected', String(on)); btn.tabIndex = on ? 0 : -1;
    view.hidden = !on;
  }
  if (focus) $(`#tab-${tab}`).focus();
  renderMini();
  if (tab !== 'recipe') scrollTo(0, 0);
}
$$('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('.tabs-inner').addEventListener('keydown', (e) => {
  const i = TABS.indexOf(settings.tab);
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault(); showTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length], true);
  }
});

/* ---------- Dialogs ---------- */
for (const dlg of $$('dialog')) {
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) dlg.close();
    else if (e.target === dlg && dlg.id !== 'alarm-dlg') dlg.close(); // backdrop tap
  });
}

/* ---------- Recipe editor ---------- */
const R = () => draft.recipe;
const lines = () => C.recipeLines(R());
const UNIT_OPTS = (withNone, noneLabel = 'No unit (count)') =>
  (withNone ? `<option value="">${noneLabel}</option>` : '') +
  Object.entries(C.UNITS).map(([k, u]) => `<option value="${k}">${esc(u.label)}</option>`).join('');

function fillEditor() {
  const r = R();
  $('#r-name').value = r.name; $('#r-ing').value = r.ingredients; $('#r-steps').value = r.steps;
  $('#r-notes').value = r.notes; $('#r-tags').value = r.tags.join(', ');
  $('#more-fields').open = !!(r.notes || r.tags.length);
}
function bindField(sel, apply) {
  $(sel).addEventListener('input', (e) => { apply(e.target.value); R().updated = Date.now(); saveDraft(); renderRecipe(); });
}
bindField('#r-name', v => { R().name = v.slice(0, 120); });
bindField('#r-ing', v => { R().ingredients = v; });
bindField('#r-steps', v => { R().steps = v; });
bindField('#r-notes', v => { R().notes = v; });
bindField('#r-tags', v => { R().tags = C.parseTags(v); });

const savedVersion = () => recipes.find(x => x.id === R().id);
const contentOf = (r) => JSON.stringify([r.name.trim(), r.servings, r.ingredients, r.steps, r.notes, r.tags, r.overrides]);
const isEmptyDraft = () => !R().name.trim() && !R().ingredients.trim() && !R().steps.trim();
function paintSave() {
  const s = savedVersion();
  const dirty = !s || contentOf(s) !== contentOf(R());
  $('#save-lbl').textContent = !s ? 'Save recipe' : dirty ? 'Save changes' : 'Saved';
  $('#save-btn').disabled = (!!s && !dirty) || isEmptyDraft();
  const r = R();
  $('#editor-sum').textContent = r.name ? `${r.name}${s && !dirty ? ' · saved' : s ? ' · edited' : ''}` : '';
}
$('#save-btn').addEventListener('click', () => {
  const r = R();
  if (!r.name.trim()) { r.name = (C.parseIngredients(r.ingredients)[0]?.name || 'Recipe').slice(0, 60); $('#r-name').value = r.name; }
  r.name = r.name.trim(); r.updated = Date.now();
  const i = recipes.findIndex(x => x.id === r.id);
  if (i >= 0) recipes[i] = clone(r); else recipes.unshift(clone(r));
  saveRecipes(); saveDraft(true); renderRecipe(); renderSaved();
  toast(i >= 0 ? 'Changes saved' : 'Recipe saved');
});
$('#bar-go').addEventListener('click', () => $('#ing-card').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
$('#example-btn').addEventListener('click', () => {
  const prev = clone(draft);
  const r = C.blankRecipe();
  Object.assign(r, { name: 'Bolo de iogurte (example)', ingredients: '1 iogurte natural\n2 cups flour\n1 1/2 cups sugar\n3 ovos\n½ tsp salt\n1 tbsp baking powder', steps: 'Preheat the oven to 180 °C.\nMix everything and bake for 35 minutes.' });
  draft = { recipe: r, scale: defaultScale(4) };
  saveDraft(true); fillEditor(); renderAll();
  toast('Example loaded', 'Undo', () => { draft = prev; saveDraft(true); fillEditor(); renderAll(); });
});
$('#new-btn').addEventListener('click', () => {
  const prev = clone(draft);
  draft = { recipe: C.blankRecipe(), scale: defaultScale(4) };
  saveDraft(true); fillEditor(); $('#editor').open = true; renderAll(); $('#r-name').focus();
  if (!prev.recipe.ingredients.trim() && !prev.recipe.name.trim()) return;
  toast('New recipe started', 'Undo', () => { draft = prev; saveDraft(true); fillEditor(); renderAll(); });
});

/* ---------- Scale controls ---------- */
const S = () => draft.scale;
function stepVal(v, d) {
  const n = C.parseNum(v);
  if (!(n > 0)) return d > 0 ? 1 : 1;
  const next = d > 0 ? Math.floor(n) + 1 : Math.ceil(n) - 1;
  return Math.max(1, Math.min(999, next));
}
function setFrom(v) {
  const n = C.parseNum(v);
  S().from = v;
  if (n > 0) { R().servings = Math.min(999, n); }
}
$$('[data-step]').forEach(b => b.addEventListener('click', () => {
  const which = b.dataset.step, d = +b.dataset.d;
  const v = stepVal(which === 'from' ? S().from : S().to, d);
  if (which === 'from') setFrom(String(v)); else S().to = String(v);
  $(`#s-${which}`).value = String(v);
  saveDraft(); renderRecipe();
}));
$('#s-from').addEventListener('input', (e) => { setFrom(e.target.value); saveDraft(); renderRecipe(); });
$('#s-to').addEventListener('input', (e) => { S().to = e.target.value; saveDraft(); renderRecipe(); });
$('#mode-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]'); if (!b) return;
  S().mode = b.dataset.mode; saveDraft(); renderScaleControls(); renderRecipe();
});
$('#factor-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  S().factor = +b.dataset.f; S().custom = ''; $('#f-custom').value = ''; saveDraft(); renderScaleControls(); renderRecipe();
});
$('#f-custom').addEventListener('input', (e) => { S().custom = e.target.value; saveDraft(); renderScaleControls(); renderRecipe(); });
$('#i-line').addEventListener('change', (e) => {
  S().ingKey = e.target.value;
  const p = lines().find(l => l.raw === S().ingKey);
  S().haveUnit = p ? (p.unit && C.UNITS[p.unit].kind !== 'count' ? (C.UNITS[p.unit].kind === 'volume' && (p.densityId ? p.densityId !== 'none' : C.findDensity(p.name)) ? 'g' : p.unit) : p.unit || 'count') : 'g';
  saveDraft(); renderScaleControls(); renderRecipe();
});
$('#i-have').addEventListener('input', (e) => { S().have = e.target.value; saveDraft(); renderRecipe(); });
$('#i-unit').addEventListener('change', (e) => { S().haveUnit = e.target.value; saveDraft(); renderRecipe(); });
$('#metric-seg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-metric]'); if (!b) return;
  settings.metric = b.dataset.metric === '1'; saveSettings(); syncChanged(); renderScaleControls(); renderRecipe();
});
$('#cup-sel').addEventListener('change', (e) => { settings.cup = e.target.value; saveSettings(); syncChanged(); renderRecipe(); renderConvert(); });

function panBoxHTML(which) {
  const p = S().pan[which];
  const id = (x) => `pan-${which}-${x}`;
  return `<div class="lbl"><span>${which === 'from' ? 'Recipe’s tin' : 'Your tin'}</span></div>
    <select class="input" id="${id('shape')}" data-pan-field="shape" aria-label="${which === 'from' ? 'Recipe’s tin' : 'Your tin'} shape">
      ${Object.entries(C.PAN_SHAPES).map(([k, v]) => `<option value="${k}" ${p.shape === k ? 'selected' : ''}>${v}</option>`).join('')}
    </select>
    <div class="pan-dims">
      <input class="input" data-pan-field="a" inputmode="decimal" autocomplete="off" value="${esc(p.a)}" aria-label="${p.shape === 'round' ? 'Diameter' : p.shape === 'square' ? 'Side' : 'Length'} in cm" placeholder="${p.shape === 'round' ? 'Ø' : 'side'}">
      ${p.shape === 'rect' ? `<span>×</span><input class="input" data-pan-field="b" inputmode="decimal" autocomplete="off" value="${esc(p.b)}" aria-label="Width in cm" placeholder="width">` : ''}
      <span>cm${p.shape === 'round' ? ' across' : ''}</span>
    </div>`;
}
function renderPanBoxes() {
  for (const box of $$('[data-pan]')) box.innerHTML = panBoxHTML(box.dataset.pan);
}
for (const box of $$('[data-pan]')) {
  box.addEventListener('input', (e) => {
    const f = e.target.dataset.panField; if (!f) return;
    S().pan[box.dataset.pan][f] = e.target.value; saveDraft();
    if (f === 'shape') renderPanBoxes();
    renderRecipe();
  });
}

function currentScale() {
  const s = S();
  switch (s.mode) {
    case 'servings': return C.scaleFactor({ mode: 'servings', from: C.parseNum(s.from), to: C.parseNum(s.to) });
    case 'factor': return C.scaleFactor({ mode: 'factor', factor: s.custom.trim() ? C.parseNum(s.custom) : s.factor });
    case 'ingredient': {
      const p = lines().find(l => l.raw === s.ingKey);
      return C.scaleFactor({ mode: 'ingredient', line: p, have: C.parseNum(s.have), haveUnit: s.haveUnit || undefined, cup: settings.cup, densityId: p && p.densityId });
    }
    case 'pan': {
      const v = (o) => ({ shape: o.shape, a: C.parseNum(o.a), b: C.parseNum(o.b) });
      return C.scaleFactor({ mode: 'pan', from: v(s.pan.from), to: v(s.pan.to) });
    }
  }
  return { factor: 1, error: '' };
}

function renderScaleControls() {
  const s = S();
  $$('#mode-seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === s.mode)));
  $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== s.mode; });
  if (document.activeElement !== $('#s-from')) $('#s-from').value = s.from;
  if (document.activeElement !== $('#s-to')) $('#s-to').value = s.to;
  $$('#factor-chips [data-f]').forEach(b => b.setAttribute('aria-pressed', String(!s.custom.trim() && +b.dataset.f === s.factor)));
  if (document.activeElement !== $('#f-custom')) $('#f-custom').value = s.custom;
  // Ingredient mode: lines with an amount.
  const withQty = lines().filter(l => l.qty != null);
  if (!withQty.find(l => l.raw === s.ingKey) && withQty.length) { s.ingKey = withQty[0].raw; }
  const sel = $('#i-line');
  sel.innerHTML = withQty.length ? withQty.map(l => `<option value="${esc(l.raw)}">${esc(l.raw)}</option>`).join('') : '<option value="">Add ingredients first</option>';
  sel.value = s.ingKey;
  const p = withQty.find(l => l.raw === s.ingKey);
  if (p && !s.haveUnit) s.haveUnit = p.unit && C.UNITS[p.unit].kind !== 'count' ? p.unit : (p.unit || 'count');
  $('#i-unit').innerHTML = `<option value="count">${p && p.unit && C.UNITS[p.unit].kind === 'count' ? 'none' : 'items (no unit)'}</option>` +
    ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'cup', 'tbsp', 'tsp'].map(k => `<option value="${k}">${C.UNITS[k].label}</option>`).join('') +
    (p && p.unit && C.UNITS[p.unit].kind === 'count' ? `<option value="${p.unit}">${C.UNITS[p.unit].label}</option>` : '');
  $('#i-unit').value = s.haveUnit || 'g';
  if (document.activeElement !== $('#i-have')) $('#i-have').value = s.have;
  if (!$('[data-pan] select')) renderPanBoxes();
  $$('#metric-seg button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.metric === '1') === settings.metric)));
  $('#cup-sel').value = settings.cup;
}

/* ---------- Recipe output ---------- */
function displayOpts(p) { return { metric: settings.metric, cup: settings.cup, densityId: p.densityId || null }; }

function lineHTML(p, idx, factor) {
  const d = C.displayLine(p, factor, displayOpts(p));
  const edit = `<button type="button" class="icon-btn plain sm" data-fix="${idx}" aria-label="Fix “${esc(p.raw)}”" title="Fix this line">${icon('edit')}</button>`;
  if (!d.scaled) {
    const head = /:\s*$/.test(p.raw);
    return `<li class="plain${head ? ' head' : ''}"><div class="body"><span class="nm">${esc(p.raw)}</span>${p.fixed ? ' <span class="alt fixed">fixed by hand</span>' : ''}</div>${edit}</li>`;
  }
  return `<li><div class="body"><span class="amt">${esc(d.amount)}</span><span class="nm">${esc(d.name)}</span>${d.alt || p.fixed ? `<span class="alt">${esc(d.alt)}${p.fixed ? `${d.alt ? ' · ' : ''}<span class="fixed">fixed by hand</span>` : ''}</span>` : ''}</div>${edit}</li>`;
}

function stepHTML(text, stepNo) {
  const marks = [
    ...C.findDurations(text).map(m => ({ ...m, t: 'dur' })),
    ...C.findTemps(text).map(m => ({ ...m, t: 'temp' })),
  ].sort((a, b) => a.index - b.index);
  let out = '', pos = 0;
  for (const m of marks) {
    if (m.index < pos) continue;
    out += esc(text.slice(pos, m.index));
    if (m.t === 'dur') {
      out += `<button type="button" class="t-btn" data-timer="${m.seconds}" data-step-no="${stepNo}" aria-label="Start a ${esc(C.fmtDurationShort(m.seconds))} timer for step ${stepNo}">${icon('timer')}${esc(m.text)}</button>`;
    } else {
      const o = C.oven(m.value, m.scale);
      let extra = '';
      if (o) extra = m.scale === 'c' ? `${o.f} °F, fan ${o.fan} °C` : m.scale === 'f' ? `${o.c} °C, fan ${o.fan} °C` : `${o.c} °C, fan ${o.fan} °C`;
      out += `<span class="temp">${esc(m.text)}${extra ? ` <small>(${extra})</small>` : ''}</span>`;
    }
    pos = m.index + m.length;
  }
  return out + esc(text.slice(pos));
}

let lastFactor = 1;
function renderRecipe() {
  const r = R(), ls = lines();
  const { factor, error } = currentScale();
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  lastFactor = f;
  $('#factor-out').textContent = C.fmtFactor(f);
  const servings = r.servings * f;
  $('#factor-sub').textContent = Number.isFinite(factor) ? `${C.fmtNum(servings, 1)} serving${Math.abs(servings - 1) < 1e-9 ? '' : 's'} (recipe makes ${C.fmtNum(r.servings, 1)})` : '';
  $('#scale-err').hidden = !error; $('#scale-err').textContent = error || '';
  const bar = $('#scale-bar');
  bar.hidden = ls.length === 0;
  $('#bar-f').textContent = C.fmtFactor(f);
  $('#bar-s').textContent = Number.isFinite(factor) ? `${C.fmtNum(servings, 1)} serving${Math.abs(servings - 1) < 1e-9 ? '' : 's'}` : (error || '');

  $('#ing-list').innerHTML = ls.map((p, i) => lineHTML(p, i, f)).join('');
  $('#ing-empty').hidden = ls.length > 0;
  $('#ing-actions').hidden = ls.length === 0;
  const n = ls.filter(l => l.qty != null).length;
  $('#ing-aside').textContent = ls.length ? `${C.fmtFactor(f)} · ${n} scaled` : '';

  const steps = r.steps.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  $('#steps-card').hidden = !steps.length;
  $('#steps-list').innerHTML = steps.map((s, i) => `<li><p>${stepHTML(s.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, ''), i + 1)}</p></li>`).join('');
  $('#notes-card').hidden = !r.notes.trim();
  $('#notes-out').textContent = r.notes;
  paintSave();
}

$('#ing-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fix]'); if (b) openFix(+b.dataset.fix);
});
$('#steps-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-timer]'); if (!b) return;
  const name = R().name.trim();
  const label = `${name ? name.slice(0, 24) + ' · ' : ''}step ${b.dataset.stepNo}`;
  addTimer(label, +b.dataset.timer);
  toast(`Timer started: ${C.fmtDurationShort(+b.dataset.timer)}`, 'View', () => showTab('timers'));
});

/* Fix a line */
let fixKey = null;
function openFix(i) {
  const p = lines()[i]; if (!p) return;
  fixKey = p.raw;
  $('#fix-raw').textContent = `“${p.raw}”`;
  $('#fx-qty').value = p.qty != null ? C.fmtNum(p.qty, 3) : '';
  $('#fx-qty2').value = p.qty2 != null ? C.fmtNum(p.qty2, 3) : '';
  $('#fx-unit').innerHTML = UNIT_OPTS(true); $('#fx-unit').value = p.unit || '';
  $('#fx-name').value = p.name;
  const auto = C.findDensity(p.name);
  $('#fx-dens').innerHTML = `<option value="">Automatic${auto ? ` (${esc(auto.name)})` : ' (not found)'}</option><option value="none">Don’t weigh it (keep ml)</option>` +
    [...C.DENSITIES].sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
  $('#fx-dens').value = p.densityId || '';
  $('#fix-reset').hidden = !R().overrides[p.raw];
  $('#fix-dlg').showModal();
  $('#fx-qty').focus();
}
$('#fx-name').addEventListener('input', () => {
  const auto = C.findDensity($('#fx-name').value);
  $('#fx-dens').options[0].textContent = `Automatic${auto ? ` (${auto.name})` : ' (not found)'}`;
});
$('#fix-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#fx-qty').value.trim(), q2 = $('#fx-qty2').value.trim();
  const qty = q ? C.parseNum(q) : null, qty2 = q2 ? C.parseNum(q2) : null;
  if (q && !(qty > 0)) { $('#fx-qty').classList.add('bad'); $('#fx-qty').focus(); return; }
  $('#fx-qty').classList.remove('bad');
  R().overrides[fixKey] = { qty, qty2: qty != null && qty2 > qty ? qty2 : null, unit: qty != null ? $('#fx-unit').value || null : null, name: $('#fx-name').value.trim(), densityId: $('#fx-dens').value || null };
  R().updated = Date.now(); saveDraft(); $('#fix-dlg').close(); renderScaleControls(); renderRecipe();
});
$('#fix-reset').addEventListener('click', () => {
  delete R().overrides[fixKey]; saveDraft(); $('#fix-dlg').close(); renderScaleControls(); renderRecipe(); toast('Line reset to how it was read');
});

/* Share / copy */
const listText = () => C.shareText(R(), lines(), lastFactor, { metric: settings.metric, cup: settings.cup });
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* no */ }
    ta.remove(); return ok;
  }
}
$('#copy-btn').addEventListener('click', async () => toast(await copyText(listText()) ? 'Ingredient list copied' : 'Couldn’t copy'));
$('#share-btn').addEventListener('click', async () => {
  const text = listText();
  if (navigator.share) {
    try { await navigator.share({ title: R().name || 'Recipe', text }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
  }
  toast(await copyText(text) ? 'Sharing isn’t available here, so the list was copied' : 'Couldn’t share');
});

/* ---------- Photos (IndexedDB, thumbnails only) ---------- */
const THUMB = 320;
const Photos = {
  dbp: null, urls: new Map(), ok: true,
  db() {
    this.dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open('recipe-scaler', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this.dbp;
  },
  async run(mode, fn) {
    const db = await this.db();
    return new Promise((res, rej) => {
      const tx = db.transaction('photos', mode), req = fn(tx.objectStore('photos'));
      tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
  },
  async init() {
    try {
      const all = await this.run('readonly', st => st.getAll());
      for (const p of all) this.cache(p);
    } catch { this.ok = false; }
  },
  cache(p) {
    const old = this.urls.get(p.id); if (old) URL.revokeObjectURL(old.url);
    this.urls.set(p.id, { url: URL.createObjectURL(p.blob), source: p.source, blob: p.blob });
  },
  get: (id) => Photos.urls.get(id) || null,
  async set(id, blob, source) {
    const rec = { id, blob, source, at: Date.now() };
    try { await this.run('readwrite', st => st.put(rec)); } catch { this.ok = false; toast('This browser isn’t letting the app keep photos'); return false; }
    this.cache(rec); return true;
  },
  async remove(id) {
    const old = this.urls.get(id); if (old) URL.revokeObjectURL(old.url);
    this.urls.delete(id);
    try { await this.run('readwrite', st => st.delete(id)); } catch { /* gone anyway */ }
  },
  /** Drop photos of recipes that no longer exist (kept until now so Undo after a delete still has them). */
  async cleanup() {
    const keep = new Set([...recipes.map(r => r.id), R().id]);
    for (const id of [...this.urls.keys()]) if (!keep.has(id)) await this.remove(id);
  },
  async exportMap(list) {
    const out = {};
    for (const r of list) {
      const p = this.get(r.id);
      if (p) out[r.id] = await blobToDataURL(p.blob);
    }
    return out;
  },
  async importMap(ids, photos) {
    for (const id of ids) {
      if (!photos[id]) continue;
      try { await this.set(id, await (await fetch(photos[id])).blob(), 'upload'); } catch { /* skip a bad one */ }
    }
  },
};
const blobToDataURL = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });

/** Square JPEG thumbnail, cropped to the centre. */
async function makeThumb(blob, crop = 'center') {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h);
    const sx = (w - side) / 2, sy = crop === 'top' ? 0 : (h - side) / 2;
    const c = Object.assign(document.createElement('canvas'), { width: THUMB, height: THUMB });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, sx, sy, side, side, 0, 0, THUMB, THUMB);
    return await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(url); }
}

const recipeById = (id) => (R().id === id ? R() : recipes.find(x => x.id === id));

/** A photo if there is one, otherwise a cover drawn from the recipe: a food emoji on a warm gradient. */
function thumbHTML(id, size = '', r = recipeById(id)) {
  const p = Photos.get(id);
  if (p) return `<span class="thumb ${size}" aria-hidden="true"><img src="${p.url}" alt="" loading="lazy"></span>`;
  const [c1, c2] = C.placeholderColors(r || { id });
  return `<span class="thumb cover ${size}" aria-hidden="true" style="--c1:${c1};--c2:${c2}"><span class="emoji">${r ? C.foodEmoji(r) : '🍽️'}</span></span>`;
}

function paintEditorPhoto() {
  const id = R().id, p = Photos.get(id);
  $('#ed-thumb').outerHTML = thumbHTML(id, 'lg').replace('class="thumb', 'id="ed-thumb" class="thumb');
  $('#photo-remove').hidden = !p;
  $('#photo-upload-lbl').textContent = p ? 'Change photo' : 'Upload photo';
  $('#sum-thumb').outerHTML = thumbHTML(id, 'xs').replace('class="thumb', 'id="sum-thumb" class="thumb');
}
function paintPhotos() { paintEditorPhoto(); renderSaved(); }

$('#photo-upload').addEventListener('click', () => $('#photo-file').click());
$('#photo-file').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const id = R().id;
  try {
    const ok = await Photos.set(id, await makeThumb(file, 'center'), 'upload');
    if (ok) { syncChanged(); toast(savedVersion() ? 'Photo added' : 'Photo added. Save the recipe to keep it'); }
  } catch { toast('That image couldn’t be read. Try a JPEG or PNG'); }
  paintPhotos();
});
$('#photo-remove').addEventListener('click', async () => {
  const id = R().id, p = Photos.get(id); if (!p) return;
  const { blob, source } = p;
  await Photos.remove(id); paintPhotos(); syncChanged();
  toast('Photo removed', 'Undo', async () => { await Photos.set(id, blob, source); paintPhotos(); syncChanged(); });
});

/* ---------- Saved recipes ---------- */
let expandedId = null;
const stepsOf = (r) => r.steps.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
function panelHTML(r) {
  const ing = r.ingredients.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const steps = stepsOf(r);
  return `<div class="rpanel" id="rp-${esc(r.id)}" role="region" aria-labelledby="ro-${esc(r.id)}">
    ${ing.length ? `<h3 class="rp-h">Ingredients <span class="hint small">for ${C.fmtNum(r.servings, 1)}</span></h3>
      <ul class="rp-ing">${ing.map(l => `<li${/:\s*$/.test(l) ? ' class="head"' : ''}>${esc(l)}</li>`).join('')}</ul>` : ''}
    ${steps.length ? `<h3 class="rp-h">Steps</h3><ol class="steps">${steps.map((x, i) => `<li><p>${stepHTML(x.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, ''), i + 1)}</p></li>`).join('')}</ol>` : ''}
    ${r.notes.trim() ? `<h3 class="rp-h">Notes</h3><p class="notes-text">${esc(r.notes)}</p>` : ''}
    ${!ing.length && !steps.length && !r.notes.trim() ? '<p class="hint">This recipe is empty.</p>' : ''}
    <div class="rp-acts"><button type="button" class="btn small primary" data-go="${esc(r.id)}">${icon('jug')}Scale this recipe</button></div>
  </div>`;
}
function renderSaved() {
  const q = $('#search').value;
  const list = C.searchRecipes([...recipes].sort((a, b) => b.updated - a.updated), q);
  if (expandedId && !list.some(r => r.id === expandedId)) expandedId = null;
  $('#r-list').innerHTML = list.map(r => {
    const n = C.parseIngredients(r.ingredients).length, open = r.id === expandedId, steps = stepsOf(r).length;
    return `<li class="rcard${open ? ' expanded' : ''}" data-id="${esc(r.id)}">
      <div class="rrow"><button type="button" class="open" id="ro-${esc(r.id)}" data-toggle="${esc(r.id)}" aria-expanded="${open}" aria-controls="rp-${esc(r.id)}">${thumbHTML(r.id)}<span class="txt"><span class="t">${esc(r.name || 'Untitled')}</span>
        <span class="d">Serves ${C.fmtNum(r.servings, 1)} · ${n} ingredient${n === 1 ? '' : 's'}${steps ? ` · ${steps} step${steps === 1 ? '' : 's'}` : ''}</span>
        ${r.tags.length ? `<span class="tags">${r.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</span>` : ''}</span><svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></button>
        <span class="acts"><button type="button" class="icon-btn plain sm" data-del="${esc(r.id)}" aria-label="Delete ${esc(r.name || 'recipe')}" title="Delete">${icon('trash')}</button></span></div>
      ${open ? panelHTML(r) : ''}</li>`;
  }).join('');
  $('#r-empty').hidden = list.length > 0;
  $('#r-empty-text').textContent = recipes.length ? 'No recipes match your search.' : 'No saved recipes yet. Paste one in the Recipe tab and tap Save.';
  $('#bk-count').textContent = recipes.length ? `${recipes.length} recipe${recipes.length === 1 ? '' : 's'}` : '';
  $('#export-btn').disabled = !recipes.length;
  $('#saved-badge').hidden = true;
}
$('#search').addEventListener('input', renderSaved);

/** Load a saved recipe into the Recipe tab and jump to its Scale card. */
function openRecipe(id) {
  const r = recipes.find(x => x.id === id); if (!r) return;
  const prev = clone(draft);
  draft = { recipe: clone(r), scale: defaultScale(r.servings) };
  saveDraft(true); fillEditor(); $('#editor').open = false; renderAll(); showTab('recipe');
  requestAnimationFrame(() => $('#scale-h').closest('.card').scrollIntoView({ block: 'start', behavior: 'smooth' }));
  if (!isEmptyDraftOf(prev.recipe) && prev.recipe.id !== r.id && !recipes.find(x => x.id === prev.recipe.id)) {
    toast(`Opened ${r.name || 'recipe'}`, 'Undo', () => { draft = prev; saveDraft(true); fillEditor(); renderAll(); });
  }
}

$('#r-list').addEventListener('click', (e) => {
  const tg = e.target.closest('[data-toggle]'), go = e.target.closest('[data-go]'), d = e.target.closest('[data-del]'), tm = e.target.closest('[data-timer]');
  if (tg) {
    const id = tg.dataset.toggle;
    expandedId = expandedId === id ? null : id;
    renderSaved();
    const btn = document.getElementById('ro-' + id);
    if (btn) { btn.focus({ preventScroll: true }); if (expandedId) btn.closest('li').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  } else if (go) {
    openRecipe(go.dataset.go);
  } else if (tm) {
    const r = recipes.find(x => x.id === tm.closest('li.rcard').dataset.id);
    const name = (r && r.name.trim()) || '';
    addTimer(`${name ? name.slice(0, 24) + ' · ' : ''}step ${tm.dataset.stepNo}`, +tm.dataset.timer);
    toast(`Timer started: ${C.fmtDurationShort(+tm.dataset.timer)}`, 'View', () => showTab('timers'));
  } else if (d) {
    const i = recipes.findIndex(x => x.id === d.dataset.del); if (i < 0) return;
    const [gone] = recipes.splice(i, 1); saveRecipes(); renderSaved(); paintSave();
    toast(`Deleted ${gone.name || 'recipe'}`, 'Undo', () => { recipes.splice(i, 0, gone); saveRecipes(); renderSaved(); paintSave(); });
  }
});
const isEmptyDraftOf = (r) => !r.name.trim() && !r.ingredients.trim() && !r.steps.trim();

$('#export-btn').addEventListener('click', async () => {
  const photos = await Photos.exportMap(recipes);
  const blob = new Blob([JSON.stringify(C.exportData(recipes, new Date(), photos), null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `recipe-scaler-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`${recipes.length} recipe${recipes.length === 1 ? '' : 's'} exported`);
});
let pendingImport = null, pendingPhotos = {};
$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  let text = '';
  try { text = await file.text(); } catch { /* unreadable */ }
  showImport(C.parseBackup(text), file.name);
});
function showImport(parsed, fileName) {
  const body = $('#import-body');
  pendingImport = parsed.recipes.length ? parsed.recipes : null;
  pendingPhotos = parsed.photos || {};
  $('#import-go').hidden = !pendingImport;
  if (!pendingImport) {
    body.innerHTML = `<p>${esc(fileName)} can’t be imported.</p><p class="err">${esc(parsed.errors.join(' '))}</p>`;
  } else {
    const plan = C.importPlan(recipes, pendingImport);
    body.innerHTML = `<p><strong>${esc(fileName)}</strong> has ${plan.total} recipe${plan.total === 1 ? '' : 's'}${parsed.exportedAt ? `, exported ${esc(new Date(parsed.exportedAt).toLocaleDateString('pt-PT'))}` : ''}:</p>
      <ul class="preview-list">${pendingImport.slice(0, 50).map(r => `<li>${esc(r.name || 'Untitled')}</li>`).join('')}${pendingImport.length > 50 ? `<li>…and ${pendingImport.length - 50} more</li>` : ''}</ul>
      <label class="radio"><input type="radio" name="im-mode" value="merge" checked><span><strong>Merge</strong><small>${plan.added} new, ${plan.updated} updated (newer copy wins), ${plan.same} already here. Nothing is deleted.</small></span></label>
      <label class="radio"><input type="radio" name="im-mode" value="replace"><span><strong>Replace everything</strong><small>Delete the ${recipes.length} recipe${recipes.length === 1 ? '' : 's'} on this device first, then import.</small></span></label>
      ${Object.keys(pendingPhotos).length ? `<p class="hint small" style="margin-top:10px">Includes ${Object.keys(pendingPhotos).length} photo${Object.keys(pendingPhotos).length === 1 ? '' : 's'}.</p>` : ''}`;
  }
  $('#import-dlg').showModal();
}
$('#import-go').addEventListener('click', () => {
  if (!pendingImport) return;
  const mode = $('input[name="im-mode"]:checked')?.value || 'merge';
  const prev = recipes;
  const winners = C.importWinners(recipes, pendingImport, mode), photos = pendingPhotos;
  recipes = C.applyImport(recipes, pendingImport, mode);
  saveRecipes(); renderSaved(); paintSave(); $('#import-dlg').close();
  Photos.importMap(winners, photos).then(async () => { if (mode === 'replace') await Photos.cleanup(); paintPhotos(); syncChanged(); });
  toast(mode === 'replace' ? `Replaced with ${recipes.length} recipes` : `Imported. You now have ${recipes.length} recipes`, 'Undo', () => { recipes = prev; saveRecipes(); renderSaved(); paintSave(); });
  pendingImport = null;
});

/* ---------- Quick converter and oven ---------- */
const QC_TO = ['auto', 'g', 'kg', 'ml', 'l', 'cup', 'tbsp', 'tsp', 'floz', 'oz', 'lb'];
$('#qc-to').innerHTML = QC_TO.map(k => `<option value="${k}">${k === 'auto' ? 'Best guess' : esc(C.UNITS[k].label)}</option>`).join('');
$('#qc-ing').innerHTML = `<option value="">From the text</option><option value="none">None (volume only)</option>` +
  [...C.DENSITIES].sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
const fmtIn = (x, k) => {
  if (['g', 'ml'].includes(k)) return C.fmtNum(x, x < 10 ? 1 : 0);
  if (['kg', 'l', 'oz', 'lb', 'floz'].includes(k)) return C.fmtNum(x, 2);
  return C.fmtFraction(x) + (Math.abs(x - Math.round(x * 8) / 8) > 0.02 && x < 10 ? ` (${C.fmtNum(x, 2)})` : '');
};
const unitName = (k, x) => (k === 'cup' ? (settings.cup === 'us' ? 'US ' : settings.cup === 'metric' ? 'metric ' : 'imperial ') + (x > 1 ? 'cups' : 'cup') : C.UNITS[k].label);
function renderConvert() {
  const raw = $('#qc-in').value;
  const p = C.parseLine(raw);
  const sel = $('#qc-ing').value;
  const density = sel === 'none' ? null : sel ? C.DENSITY_BY_ID[sel] : (p.qty != null ? C.findDensity(p.name) : null);
  const big = $('#qc-big'), sub = $('#qc-sub'), grid = $('#qc-grid');
  if (p.qty == null || !p.unit || C.UNITS[p.unit].kind === 'count') {
    big.textContent = '–';
    sub.textContent = raw.trim() ? 'Start with an amount and a unit, like “3/4 cup butter” or “200 g açúcar”.' : 'Try “3/4 cup butter”, “2 colheres de sopa de açúcar” or “8 oz”.';
    grid.innerHTML = ''; return;
  }
  const from = C.UNITS[p.unit];
  let to = $('#qc-to').value;
  if (to === 'auto') to = from.kind === 'volume' ? (density ? (density.liquid ? 'ml' : 'g') : 'ml') : (density ? 'cup' : ['g', 'kg', 'mg'].includes(p.unit) ? 'oz' : 'g');
  const opts = { cup: settings.cup, density };
  const v = C.convert(p.qty, p.unit, to, opts);
  const crosses = from.kind !== C.UNITS[to].kind;
  if (!Number.isFinite(v)) {
    big.textContent = '–';
    sub.textContent = `To turn ${from.kind === 'volume' ? 'a volume into a weight' : 'a weight into a volume'}, add the ingredient (e.g. “${raw.trim()} flour”) or pick one.`;
  } else {
    big.textContent = `${crosses ? '≈ ' : ''}${fmtIn(v, to)} ${unitName(to, v)}`;
    sub.textContent = `${C.fmtFraction(p.qty) === C.fmtNum(p.qty, 3) ? C.fmtNum(p.qty, 3) : C.fmtFraction(p.qty)} ${unitName(p.unit, p.qty)}${p.name ? ' ' + p.name : ''}` +
      (density && (crosses || from.kind !== 'mass') ? ` · ${density.name}, ${C.fmtNum(density.gPerMl, 2)} g/ml (${C.SOURCE_INFO[density.src].label})` : '');
  }
  const others = QC_TO.filter(k => k !== 'auto' && k !== to && k !== p.unit)
    .map(k => [k, C.convert(p.qty, p.unit, k, opts)])
    .filter(([k, x]) => Number.isFinite(x) && x >= 0.01 && x < 100000 &&
      !((k === 'kg' || k === 'l') && x < 0.5) && !(k === 'lb' && x < 0.25) && !(k === 'tsp' && x > 12) && !(k === 'tbsp' && x > 24) && !(k === 'cup' && x < 0.12));
  grid.innerHTML = others.map(([k, x]) => `<div class="eq"><b>${from.kind !== C.UNITS[k].kind ? '≈ ' : ''}${esc(fmtIn(x, k))}</b><span>${esc(unitName(k, x))}</span></div>`).join('');
}
['input', 'change'].forEach(ev => ['#qc-in', '#qc-to', '#qc-ing'].forEach(s => $(s).addEventListener(ev, renderConvert)));

function renderOven() {
  const raw = $('#ov-in').value, scale = settings.ovenScale;
  $$('#ov-seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scale === scale)));
  const v = C.parseNum(raw);
  const o = v > 0 ? C.oven(v, scale, $('#ov-fan').checked) : null;
  const box = (val, lbl) => `<div class="eq"><b>${val}</b><span>${lbl}</span></div>`;
  $('#ov-out').innerHTML = o && o.c >= 50 && o.c <= 320
    ? box(`${o.c} °C`, 'Conventional') + box(`${o.fan} °C`, 'Fan / convection') + box(`${o.f} °F`, 'Fahrenheit') + box(C.fmtGas(o.gas), 'Gas mark')
    : `<p class="hint" style="grid-column:1/-1">${raw.trim() ? (scale === 'gas' ? 'Gas marks go from ¼ to 10.' : 'That doesn’t look like an oven temperature.') : 'Type a temperature from a recipe.'}</p>`;
}
$('#ov-in').addEventListener('input', renderOven);
$('#ov-fan').addEventListener('change', renderOven);
$('#ov-seg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-scale]'); if (!b) return;
  settings.ovenScale = b.dataset.scale; saveSettings(); syncChanged(); renderOven();
});

function renderSpoonTable() {
  const c = C.CUPS;
  const rows = [
    ['1 teaspoon (tsp)', '5 ml', 'colher de chá'], ['1 dessert spoon', '10 ml', 'colher de sobremesa'],
    ['1 tablespoon (tbsp)', '15 ml = 3 tsp', 'colher de sopa'],
    ['1 fl oz', `${C.fmtNum(c.us.floz, 1)} ml US · ${C.fmtNum(c.imperial.floz, 1)} ml UK`, ''],
    ['1 cup', `${C.fmtNum(c.us.ml, 1)} ml US · 250 ml metric · ${C.fmtNum(c.imperial.ml, 0)} ml imperial`, 'chávena'],
    ['1 stick of butter', '½ US cup ≈ 113 g', ''], ['1 oz', `${C.fmtNum(28.3495, 2)} g`, 'onça'], ['1 lb', `${C.fmtNum(453.592, 1)} g = 16 oz`, 'libra'],
  ];
  $('#spoon-table').innerHTML = `<thead><tr><th>Measure</th><th>Equals</th></tr></thead><tbody>${rows.map(([a, b, pt]) => `<tr><td>${a}${pt ? `<small>${pt}</small>` : ''}</td><td>${b}</td></tr>`).join('')}</tbody>`;
}

/* ---------- Info sheet ---------- */
function renderInfo(filter = '') {
  const q = C.normName(filter).trim();
  const rows = C.DENSITIES.filter(d => !q || C.normName(d.name + ' ' + d.aliases.join(' ')).includes(q));
  const ptAliases = (d) => d.aliases.filter(a => /[ãçáéíóúâêô]|^(?:farinha|açúcar|acucar|leite|natas|manteiga|sal|mel|azeite|óleo|arroz|aveia|nozes|coco|pão|fermento|caldo|vinho|sumo|cacau|iogurte|queijo)/i.test(a)).slice(0, 3).join(', ');
  $('#info-rows').innerHTML = rows.map(d => `<tr><td>${esc(d.name)}${ptAliases(d) ? `<small>${esc(ptAliases(d))}</small>` : ''}</td>
    <td class="n">${C.fmtNum(Math.round(C.gramsPerUsCup(d)), 0)} g</td><td class="n">${C.fmtNum(d.gPerMl * 15, 1)} g</td><td>${d.src === 'W' ? '≈ water' : d.src}</td></tr>`).join('') ||
    '<tr><td colspan="4">No ingredient matches.</td></tr>';
}
$('#info-body').innerHTML = `
  <p>Amounts are read from each line as <strong>amount · unit · ingredient</strong>, in English or Portuguese: fractions (1 1/2, ½), comma or dot decimals, ranges (2-3, 2 a 3) and units such as cups, chávenas, tbsp, colheres de sopa, colheres de chá, g, ml, oz, lb and fl oz. Lines with no amount (“salt to taste”, “sal q.b.”) are never scaled. Tap the pencil next to a line to fix how it was read.</p>
  <h3>Cups and spoons</h3>
  <p>1 tsp = 5 ml, 1 tbsp = 15 ml, 1 dessert spoon = 10 ml. Pick the cup the recipe uses: US 236,6 ml (American recipes), metric 250 ml (UK, Australia, NZ, Canada) or imperial 284 ml (old British). Fluid ounces and pints follow it (US or UK).</p>
  <h3>Rounding</h3>
  <p>Weights and volumes are rounded the way you’d measure them: to 0,1 below 1, to 0,5 below 10, to 1 below 100, to 5 below 500 and to 10 above. 118,3 g shows as 120 g. Eggs round to whole eggs, or “+ ½ beaten” (a large egg is about 50 g without the shell). Cups and spoons show as the nearest ⅛ or ⅓.</p>
  <h3>Cups and spoons to grams</h3>
  <p>Turning a volume into a weight needs the ingredient’s density. Everything below is <strong>approximate</strong>: flour can vary by 20% depending on how you fill the cup. Liquids like milk, water and oil stay in ml. When an ingredient isn’t found, it stays in ml.</p>
  <label class="sr-only" for="info-filter">Filter ingredients</label>
  <input class="input" id="info-filter" type="search" placeholder="Filter, e.g. açúcar" autocomplete="off" style="margin-top:6px">
  <table class="dtable"><thead><tr><th>Ingredient <small>Portuguese names also work</small></th><th class="n">1 US cup</th><th class="n">1 tbsp</th><th>Source</th></tr></thead><tbody id="info-rows"></tbody></table>
  <h3>Sources</h3>
  <ul class="sources">
    <li><strong>KA</strong>: King Arthur Baking, <a href="${C.SOURCE_INFO.KA.url}" target="_blank" rel="noopener">Ingredient Weight Chart</a> (weights per cup or spoon, checked ${C.SOURCES_CHECKED}). Used for flours, sugars, butter, nuts, grains and most solids.</li>
    <li><strong>USDA</strong>: U.S. Department of Agriculture, <a href="${C.SOURCE_INFO.USDA.url}" target="_blank" rel="noopener">FoodData Central</a> (SR Legacy household portions, e.g. 1 cup whole milk = 244 g; checked ${C.SOURCES_CHECKED}). Used for milk, cream, oils, yogurt, lentils, couscous, chickpeas, cinnamon, soy sauce, vanilla and ketchup, where the King Arthur chart rounds liquids to 8 oz a cup.</li>
    <li><strong>≈ water</strong>: stock, wine, juice, vinegar and similar thin liquids are taken as 1 g per ml.</li>
    <li>Oven: °C = (°F − 32) × 5⁄9, rounded to 5 °C; fan ovens 20 °C lower; gas marks from the standard UK dial (mark 4 = 180 °C).</li>
  </ul>
  <h3>Photos</h3>
  <p>Photos are kept on this device as small square thumbnails and go into JSON backups. A recipe without a photo gets a cover drawn from its name and ingredients. The app never goes online.</p>`;
renderInfo();
$('#info-filter').addEventListener('input', (e) => renderInfo(e.target.value));
for (const id of ['#info-btn', '#info-btn-2']) $(id).addEventListener('click', () => { $('#info-dlg').showModal(); $('#info-dlg .dlg-body').scrollTop = 0; });

/* ---------- Sound, vibration, wake lock, notifications ---------- */
const Sound = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  /** Call from a user gesture: iOS only lets audio start inside one. */
  unlock() {
    const ctx = this.ensure(); if (!ctx) return;
    try { const src = ctx.createBufferSource(); src.buffer = ctx.createBuffer(1, 1, 22050); src.connect(ctx.destination); src.start(0); } catch { /* ignore */ }
  },
  tone(at, freq, dur, vol = 0.3) {
    const ctx = this.ctx, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'square'; osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    gain.gain.setValueAtTime(vol, at + Math.max(0.013, dur - 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain).connect(ctx.destination); osc.start(at); osc.stop(at + dur + 0.02);
  },
  alarm() {
    const ctx = this.ensure(); if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.02;
    for (let i = 0; i < 4; i++) this.tone(t + i * 0.16, i % 2 ? 1568 : 1175, 0.12);
  },
  chirp() { const ctx = this.ensure(); if (ctx && ctx.state === 'running') this.tone(ctx.currentTime + 0.01, 1175, 0.08, 0.15); },
};
addEventListener('pointerdown', () => Sound.unlock(), { once: true, capture: true });
const vibrate = (pattern) => {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
};

const Wake = {
  sentinel: null, wanted: false,
  async acquire() {
    this.wanted = true;
    if (!('wakeLock' in navigator) || this.sentinel || document.visibilityState !== 'visible') return;
    try { this.sentinel = await navigator.wakeLock.request('screen'); this.sentinel.addEventListener('release', () => { this.sentinel = null; }); } catch { /* not allowed */ }
  },
  release() { this.wanted = false; this.sentinel?.release().catch(() => {}); this.sentinel = null; },
};

function paintNotifBox() {
  const ok = 'Notification' in window && Notification.permission === 'default';
  $('#notif-box').hidden = !ok || !timers.length;
}
$('#notif-btn').addEventListener('click', async () => {
  try { await Notification.requestPermission(); } catch { /* old API */ }
  paintNotifBox();
  if (Notification.permission === 'granted') toast('You’ll get a notification when a timer ends');
});
async function notify(t) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = `${t.label} is done`, opts = { body: `${C.fmtDurationShort(t.total / 1000)} timer · Recipe Scaler`, tag: 'rs-' + t.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', requireInteraction: true, renotify: true, vibrate: [400, 200, 400, 200, 400] };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, opts); return; }
  } catch { /* fall back */ }
  try { new Notification(title, opts); } catch { /* Android needs the SW */ }
}

/* ---------- Timers ---------- */
const active = () => timers.filter(t => t.status === 'running' || t.status === 'done');
const ringing = () => timers.filter(t => t.status === 'done');

function addTimer(label, seconds) {
  Sound.unlock();
  const t = C.startTimer(C.newTimer(label, seconds), Date.now());
  timers.unshift(t); saveTimers(); renderTimers(); syncTimerSideEffects();
  announce(`${t.label} timer started, ${C.fmtDurationShort(seconds)}.`);
  return t;
}

function timerHTML(t, now) {
  const left = C.remaining(t, now);
  const pct = t.total ? Math.max(0, Math.min(100, (1 - left / t.total) * 100)) : 0;
  const main = t.status === 'done' ? `<button type="button" class="btn primary" data-act="stop">${icon('bell')}Stop</button>`
    : t.status === 'running' ? `<button type="button" class="btn" data-act="pause">${icon('pause')}Pause</button>`
    : `<button type="button" class="btn primary" data-act="start">${icon('play')}${t.status === 'paused' ? 'Resume' : 'Start'}</button>`;
  return `<li class="timer ${t.status}" data-id="${esc(t.id)}" aria-label="${esc(t.label)}">
    <div class="top"><span class="label">${esc(t.label)}</span><span class="hint small" data-state>${stateText(t)}</span>
      <button type="button" class="icon-btn plain sm" data-act="remove" aria-label="Remove ${esc(t.label)} timer" title="Remove">${icon('x')}</button></div>
    <div class="clock" data-clock role="timer" aria-label="${esc(t.label)} time left">${C.fmtClock(left)}</div>
    <div class="bar" aria-hidden="true"><i data-bar style="width:${pct}%"></i></div>
    <div class="ctrls">${main}
      <button type="button" class="btn" data-act="plus" aria-label="Add 1 minute to ${esc(t.label)}">+1 min</button>
      <button type="button" class="btn" data-act="reset" aria-label="Reset ${esc(t.label)}" title="Reset">${icon('reset')}</button></div></li>`;
}
const stateText = (t) => ({ ready: `${C.fmtDurationShort(t.total / 1000)} · ready`, running: 'running', paused: 'paused', done: 'done!' }[t.status]);

function renderTimers() {
  const now = Date.now();
  $('#t-list').innerHTML = timers.map(t => timerHTML(t, now)).join('');
  $('#t-empty').hidden = timers.length > 0;
  paintNotifBox();
  paintBadges();
  renderMini();
}
function paintBadges() {
  const n = active().length, b = $('#timer-badge');
  b.hidden = !n; b.textContent = n; b.classList.toggle('ring', ringing().length > 0);
}
function renderMini() {
  const el = $('#mini-timers');
  const live = timers.filter(t => t.status !== 'ready');
  if (settings.tab === 'timers' || !live.length) { el.hidden = true; return; }
  const now = Date.now();
  const ring = ringing();
  const first = ring[0] || [...live].filter(t => t.status === 'running').sort((a, b) => a.endAt - b.endAt)[0] || live[0];
  el.innerHTML = `${icon(ring.length ? 'bell' : 'timer')}<span>${esc(first.label)} · ${ring.length ? 'done!' : C.fmtClock(C.remaining(first, now))}${first.status === 'paused' ? ' (paused)' : ''}</span>${live.length > 1 ? `<span class="hint small">+${live.length - 1}</span>` : ''}`;
  el.setAttribute('aria-label', `Timers: ${first.label}, ${ring.length ? 'done' : C.fmtClock(C.remaining(first, now)) + ' left'}. Open timers.`);
  el.hidden = false;
}
$('#mini-timers').addEventListener('click', () => showTab('timers'));

function updateTimer(id, fn) {
  const i = timers.findIndex(t => t.id === id); if (i < 0) return null;
  timers[i] = fn(timers[i]); saveTimers(); return timers[i];
}
$('#t-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('[data-id]').dataset.id, now = Date.now();
  Sound.unlock();
  const act = b.dataset.act;
  let t;
  if (act === 'start') { t = updateTimer(id, x => C.startTimer(x, now)); announce(`${t.label} running, ${C.fmtClock(C.remaining(t, now))} left.`); }
  else if (act === 'pause') { t = updateTimer(id, x => C.pauseTimer(x, now)); announce(`${t.label} paused at ${C.fmtClock(C.remaining(t, now))}.`); }
  else if (act === 'plus') { t = updateTimer(id, x => C.addTime(x, now)); announce(`${t.label}: 1 minute added.`); }
  else if (act === 'reset') { t = updateTimer(id, x => C.resetTimer(x)); announce(`${t.label} reset.`); }
  else if (act === 'stop') { t = updateTimer(id, x => C.resetTimer(x)); announce(`${t.label} alarm stopped.`); }
  else if (act === 'remove') {
    const i = timers.findIndex(x => x.id === id), [gone] = timers.splice(i, 1); saveTimers();
    toast(`Removed ${gone.label}`, 'Undo', () => { timers.splice(i, 0, gone); saveTimers(); renderTimers(); syncTimerSideEffects(); });
  }
  renderTimers(); syncTimerSideEffects();
});
$('#t-len').addEventListener('input', () => { $('#t-err').textContent = ''; $('#t-len').removeAttribute('aria-invalid'); $('#t-len').classList.remove('bad'); });
$('#add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const sec = C.parseTimerInput($('#t-len').value);
  const err = $('#t-err');
  if (!(sec > 0) || sec > 48 * 3600) { err.textContent = 'Enter a time like 9, 9:30 or 1h30.'; $('#t-len').setAttribute('aria-invalid', 'true'); $('#t-len').classList.add('bad'); $('#t-len').focus(); return; }
  err.textContent = ''; $('#t-len').removeAttribute('aria-invalid'); $('#t-len').classList.remove('bad');
  addTimer($('#t-label').value.trim() || `Timer ${timers.length + 1}`, sec);
  $('#t-label').value = ''; $('#t-len').value = '';
});
$('#presets').innerHTML = C.TIMER_PRESETS.map(([n, s]) => `<button type="button" class="chip" data-preset="${s}" data-name="${esc(n)}">${esc(n)} <span class="hint small">${C.fmtDurationShort(s)}</span></button>`).join('');
$('#presets').addEventListener('click', (e) => { const b = e.target.closest('[data-preset]'); if (b) addTimer(b.dataset.name, +b.dataset.preset); });

/* Alarm */
let alarmLoop = 0;
function syncTimerSideEffects() {
  const ring = ringing();
  if (ring.length) {
    $('#alarm-names').textContent = ring.map(t => t.label).join(', ');
    const dlg = $('#alarm-dlg');
    if (!dlg.open) { try { dlg.showModal(); } catch { /* another modal */ } $('#alarm-stop').focus(); }
    if (!alarmLoop) {
      const ringOnce = () => { Sound.alarm(); vibrate([400, 150, 400]); };
      ringOnce(); alarmLoop = setInterval(ringOnce, 1200);
    }
  } else {
    clearInterval(alarmLoop); alarmLoop = 0;
    if ($('#alarm-dlg').open) $('#alarm-dlg').close();
    vibrate(0);
  }
  if (timers.some(t => t.status === 'running' || t.status === 'done')) Wake.acquire(); else Wake.release();
  paintBadges(); renderMini();
}
$('#alarm-stop').addEventListener('click', () => {
  const names = ringing().map(t => t.label);
  timers = timers.map(t => (t.status === 'done' ? C.resetTimer(t) : t)); saveTimers();
  renderTimers(); syncTimerSideEffects(); announce(`${names.join(', ')} alarm stopped.`);
});
$('#alarm-snooze').addEventListener('click', () => {
  const now = Date.now();
  timers = timers.map(t => (t.status === 'done' ? C.addTime(t, now) : t)); saveTimers();
  renderTimers(); syncTimerSideEffects(); announce('1 more minute.');
});
$('#alarm-dlg').addEventListener('cancel', (e) => e.preventDefault()); // Escape must not hide a ringing alarm silently

function tick() {
  const now = Date.now();
  const { timers: next, finished } = C.tickTimers(timers, now);
  if (finished.length) {
    timers = next; saveTimers();
    const done = timers.filter(t => finished.includes(t.id));
    announce(`${done.map(t => t.label).join(', ')} ${done.length > 1 ? 'are' : 'is'} done!`);
    if (document.visibilityState !== 'visible' || !document.hasFocus()) done.forEach(notify);
    renderTimers(); syncTimerSideEffects();
    return;
  }
  for (const li of $$('#t-list [data-id]')) {
    const t = timers.find(x => x.id === li.dataset.id); if (!t || t.status !== 'running') continue;
    const left = C.remaining(t, now);
    $('[data-clock]', li).textContent = C.fmtClock(left);
    $('[data-bar]', li).style.width = `${Math.max(0, Math.min(100, (1 - left / t.total) * 100))}%`;
  }
  if (timers.some(t => t.status === 'running')) renderMini();
}
setInterval(tick, 250);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { tick(); if (Wake.wanted) Wake.acquire(); }
});
addEventListener('storage', (e) => {
  if (e.key === K.timers) { timers = C.normalizeTimers(lsJSON(K.timers)); renderTimers(); syncTimerSideEffects(); }
});

/* ---------- Boot ---------- */
function renderAll() { renderScaleControls(); renderRecipe(); renderSaved(); paintEditorPhoto(); }
fillEditor();
if (R().ingredients.trim() && R().name.trim()) $('#editor').open = !savedVersion();
if (draft.scale.from === undefined || draft.scale.from === '') draft.scale.from = String(R().servings);
renderAll();
renderSpoonTable();
renderConvert();
renderOven();
tick();
renderTimers();
syncTimerSideEffects();
showTab(settings.tab);
$('#storage-banner').hidden = storageOk;

Photos.init().then(async () => { await Photos.cleanup(); paintPhotos(); registerSync(); });

/* ---------- Drive sync (Tuna Sync) ----------
   Synced: the saved recipes (as in the backup file), each saved recipe's photo as a Blob, and the unit
   settings (metric, cup, oven scale). Tuna Sync stores every Blob once in Drive, keyed by its SHA-256,
   so editing a recipe uploads only the small JSON. The working draft and kitchen timers stay on each device. */
const SYNC_SETTINGS = ['metric', 'cup', 'ovenScale'];
function syncExport() {
  // Photos load from IndexedDB at start-up; sync is registered after that. If the photo store is broken,
  // refuse to export rather than push a copy without photos (which would delete them from Drive).
  if (!Photos.ok) throw new Error('This browser isn’t letting the app keep photos, so sync is paused');
  const photos = {};
  for (const r of recipes) { const p = Photos.get(r.id); if (p) photos[r.id] = p.blob; }
  return { app: C.APP_ID, version: C.DATA_VERSION, recipes, settings: Object.fromEntries(SYNC_SETTINGS.map(k => [k, settings[k]])), photos };
}
async function syncImport(d) {
  if (d && d.app !== C.APP_ID) throw new Error('Not a Recipe Scaler copy'); // keep local data untouched
  const next = C.normalizeRecipes(d && d.recipes);
  const blobs = d && d.photos && typeof d.photos === 'object' ? d.photos : {};
  const ids = new Set(next.map(r => r.id));
  for (const id of [...Photos.urls.keys()]) if ((ids.has(id) && !(blobs[id] instanceof Blob)) || (!ids.has(id) && id !== R().id)) await Photos.remove(id);
  for (const r of next) if (blobs[r.id] instanceof Blob && Photos.get(r.id)?.blob !== blobs[r.id]) await Photos.set(r.id, blobs[r.id], 'upload');
  const s = d && d.settings && typeof d.settings === 'object' ? d.settings : {};
  if (typeof s.metric === 'boolean') settings.metric = s.metric;
  if (C.CUPS[s.cup]) settings.cup = s.cup;
  if (['f', 'c', 'gas'].includes(s.ovenScale)) settings.ovenScale = s.ovenScale;
  saveSettings();
  recipes = next;
  lsSet(K.recipes, JSON.stringify(recipes));
  if ($('#import-dlg').open) $('#import-dlg').close();
  pendingImport = null;
  if (expandedId && !ids.has(expandedId)) expandedId = null;
  renderAll(); renderConvert(); renderOven(); paintSave();
}
function registerSync() {
  const ts = window.TunaSync;
  if (!ts || !ts.register) return; // the shared script didn't load (offline first visit, blocked): the app works as before
  ts.register({
    app: 'recipe-scaler', title: 'Recipe Scaler', schemaVersion: C.DATA_VERSION,
    exportData: syncExport,
    importData: syncImport,
    isEmpty: d => !d || !Array.isArray(d.recipes) || d.recipes.length === 0,
    summarize: d => {
      const n = Array.isArray(d.recipes) ? d.recipes.length : 0, ph = d.photos ? Object.keys(d.photos).length : 0;
      return `${n} recipe${n === 1 ? '' : 's'}${ph ? ` · ${ph} photo${ph === 1 ? '' : 's'}` : ''}`;
    },
  });
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
