/**
 * Roofwise — main page controller (v2.7)
 *
 * Wires the page together: reads the user's inputs, loads the selected city's
 * weather file, runs the engine and draws every result card and chart.
 * All numbers come from engine.v2.7.mjs; this file only handles UI.
 */

// ─── Imports ──────────────────────────────────────────────────────────────────
import { CITIES } from './cities.v2.7.mjs';
import { ensureEnergySummary, setText, setWidth } from './ui-compat.v2.7.mjs';
import {
  calculate, optimizeDesign, estimateMonths, kwhFromBill, paidBill, MONTHS, META,
} from './engine.v2.7.mjs';
import { translate, cityLabel, monthLabel, installTranslations, applyTranslations } from './i18n.v2.7.mjs';


// ─── Page state ───────────────────────────────────────────────────────────────

/** Short alias for document.getElementById. */
const $ = (id) => document.getElementById(id);
/** Sample monthly bills (SAR paid, Jan→Dec) shown on first visit and after reset. */
const EXAMPLE_BILLS = [560, 540, 640, 790, 970, 1210, 1420, 1380, 1180, 1040, 770, 600];
/** Highest monthly bill accepted (SAR). */
const MAX_BILL = 50000;
/** Fewest monthly bills the user must enter (always starting from January). */
const MIN_MONTHS = 3;
/** Every visit starts with no city (the user must pick one) and the first 3 months. */
/** Everything the user can change. Saved to localStorage on each edit. */
const state = {
  city: '', bills: [...EXAMPLE_BILLS], monthCount: MIN_MONTHS, pvShare: 50, cost: 2000,
  tilt: null, azimuth: 0, season: 'summer',
  estimate: true, // fill the months not entered from the entered bills + city temperatures
  mode: 'auto', // 'auto' = we choose tilt, direction and size | 'manual' = user sets every slider
  goal: 'balanced', // auto mode: 'budget' | 'balanced' | 'max'
};
/** Runtime-only values: loaded weather, last result, request counter, debounce timer. */
let currentWeather = null, current = null, weatherRequest = 0, timer = null;
/** Wizard step currently shown: 1 = inputs & design, 2 = results. Not saved. */
let step = 1;
/** Automatic design: last optimizer result, and the angle search cached per city + bills. */
let autoResult = null, autoCache = { key: '', orientation: null };
/** Monthly kWh used by the engine: { monthly[12], estimated[12], count }. See derive(). */
let derived = null;
/** Set when opened from the 3D tour: jump to the results once they are ready. */
let openResults = false;

// ─── Language & units ─────────────────────────────────────────────────────────

let currentLang = 'en';
/** Translate a UI string into the current language. */
const t = (key) => translate(key, currentLang);
/** Localised unit label (kW, kWp, kWh, SAR, years). */
const unit = (type) =>
  currentLang === 'ar'
    ? { kw: 'كيلوواط', kwp: 'ك.و.ذ', kwh: 'ك.و.س', sar: 'ر.س', year: 'سنة' }[type]
    : { kw: 'kW', kwp: 'kWp', kwh: 'kWh', sar: 'SAR', year: 'yrs' }[type];
const cityText = (city) => cityLabel(city.name, currentLang);
/** Saved language choice, otherwise the browser's language, otherwise English. */
function browserLanguage() {
  try {
    return localStorage.getItem('roofwise-language') === 'ar'
      ? 'ar'
      : localStorage.getItem('roofwise-language') === 'en'
        ? 'en'
        : navigator.language?.startsWith('ar')
          ? 'ar'
          : 'en';
  } catch {
    return navigator.language?.startsWith('ar') ? 'ar' : 'en';
  }
}
/** Switch EN ↔ AR and redraw everything that contains text. */
function switchLanguage(lang) {
  currentLang = lang === 'ar' ? 'ar' : 'en';
  try {
    localStorage.setItem('roofwise-language', currentLang);
  } catch {}
  applyTranslations(currentLang);
  for (const k of ['en', 'ar']) {
    const b = $('lang' + (k === 'en' ? 'En' : 'Ar'));
    b?.classList.toggle('active', currentLang === k);
    b?.setAttribute('aria-pressed', String(currentLang === k));
  }
  optionList();
  monthFields();
  fieldValues();
  $('copySummary').textContent = t('Copy summary');
  if (current) render(current);
  updateCoverageNote();
  if (!hasCity()) setStatus(t('Choose your city to start.'), 'info');
  else if (!currentWeather)
    setStatus(currentLang === 'ar' ? 'جارٍ تحميل البيانات الشمسية…' : 'Loading local solar data…');
  else setStatus(t('Analysis ready'), 'ready');
}

// ─── Number formatting helpers ────────────────────────────────────────────────

const nf = new Intl.NumberFormat('en-SA', { maximumFractionDigits: 0 });
const fmt = (n) => nf.format(Math.round(n));
const money = (n) => (Number(n) < 0 ? '−' : '') + fmt(Math.abs(n)) + ' ' + unit('sar');
const smallMoney = (n) =>
  Math.abs(n) >= 1000000
    ? (n / 1000000).toFixed(2) + 'M'
    : Math.abs(n) >= 1000
      ? (n / 1000).toFixed(1) + 'k'
      : Math.round(n).toString();
const annualSavingsThousands = (n) =>
  `${new Intl.NumberFormat('en-SA', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(n) / 1000)} ${currentLang === 'ar' ? 'ألف ريال' : 'thousand SAR'}`;
const pct = (n) => (Number.isFinite(n) ? (n * 100).toFixed(1) + '%' : '—');
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// ─── Status banner ────────────────────────────────────────────────────────────

/** Show a loading / error / ready message above the results. */
function setStatus(text, type = 'loading') {
  const el = $('status');
  // type: 'loading' (spinner) | 'info' (message only) | 'error' | 'ready' (hidden)
  el.className = 'status' + (type === 'error' ? ' error' : type === 'ready' ? ' ready' : '');
  el.replaceChildren();
  if (type === 'loading') {
    const s = document.createElement('span');
    s.className = 'status-spinner';
    el.appendChild(s);
  }
  const t = document.createElement('span');
  t.textContent = text;
  el.appendChild(t);
}

// ─── Saving & restoring the user's project ────────────────────────────────────

function persist() {
  try {
    localStorage.setItem('roofwise-project-v2', JSON.stringify({ version: 3, ...state }));
  } catch (e) {
    /* private mode */
  }
}
/** Load the saved project (v2, or the older v1 key) and sanitise its values. */
function restore() {
  try {
    const raw = localStorage.getItem('roofwise-project-v2') || localStorage.getItem('roofwise-project-v1');
    const o = JSON.parse(raw || 'null');
    if (o?.version >= 1) {
      // City and number of months are not restored: each visit starts at step 1 with them.
      for (const k of ['pvShare', 'cost', 'tilt', 'azimuth', 'season'])
        if (o[k] !== undefined) state[k] = o[k];
      if (o.mode === 'manual') state.mode = 'manual';
      if (['budget', 'balanced', 'max'].includes(o.goal)) state.goal = o.goal;
      if (o.estimate === false) state.estimate = false;
      // v3 saves bills in SAR; older versions saved kWh, converted here to what was paid.
      if (Array.isArray(o.bills) && o.bills.length === 12)
        state.bills = o.bills.map((v) => clamp(+v || 0, 0, MAX_BILL));
      else if (Array.isArray(o.monthly) && o.monthly.length === 12)
        state.bills = o.monthly.map((v) => Math.round(paidBill(clamp(+v || 0, 0, 150000))));
      state.pvShare = clamp(Number(state.pvShare) || 50, 10, 150);
      if (!['summer', 'winter'].includes(state.season)) state.season = 'summer';
    }
  } catch (e) {
    /* use defaults */
  }
}

// ─── Input fields ─────────────────────────────────────────────────────────────

/** True once the user has picked a city from the list. */
const hasCity = () => CITIES.some((x) => x.id === state.city);
/** The selected city's definition, falling back to Riyadh (used for the default tilt). */
function cityDef() {
  return CITIES.find((x) => x.id === state.city) || CITIES.find((x) => x.id === 'riyadh-ksu') || CITIES[0];
}
/** Set the tilt slider range for the city and default the tilt to latitude − 15°. */
function applyTiltDefault() {
  const s = cityDef(), old = state.tilt;
  const max = clamp(Math.ceil(s.lat + 15), 10, 90);
  $('tilt').max = max;
  $('tiltMaxLabel').textContent = `${max}°`;
  const recommended = clamp(Math.round(s.lat - 15), 0, max);
  state.tilt = clamp(old === null || old === undefined ? recommended : Number(old), 0, max);
  $('tilt').value = state.tilt;
}
/** Fill the city dropdown in the current language. */
function optionList() {
  const sel = $('city'), frag = document.createDocumentFragment();
  for (const city of CITIES) {
    const opt = document.createElement('option');
    opt.value = city.id;
    opt.textContent = cityText(city);
    frag.appendChild(opt);
  }
  // Placeholder first, so the user has to choose a city.
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.disabled = true;
  placeholder.textContent = t('Select your city…');
  frag.prepend(placeholder);
  sel.replaceChildren(frag);
  if (!hasCity()) state.city = '';
  sel.value = state.city;
}
/** Build the monthly bill inputs (SAR). Estimated months are shown read-only after the entered ones. */
function monthFields() {
  const root = $('monthFields'), ar = currentLang === 'ar';
  const shown = state.estimate ? 12 : state.monthCount;
  root.replaceChildren();
  MONTHS.slice(0, shown).forEach((name, i) => {
    const label = document.createElement('label'), x = document.createElement('span');
    const input = document.createElement('input'), est = i >= state.monthCount;
    x.textContent = monthLabel(i, currentLang) + (est ? (ar ? ' · تقديري' : ' · est.') : '');
    label.className = (i >= 4 && i <= 9 ? 'summer-month' : '') + (est ? ' estimated-month' : '');
    Object.assign(input, {
      type: 'number', min: '0', max: String(MAX_BILL), step: '1', inputMode: 'numeric',
    });
    input.dataset.month = String(i);
    if (est) {
      input.disabled = true;
      input.placeholder = '…';
      input.setAttribute(
        'aria-label',
        ar ? `فاتورة ${monthLabel(i, currentLang)} التقديرية بالريال` : `${name} estimated bill in SAR`,
      );
      label.append(x, input);
      root.appendChild(label);
      return;
    }
    input.value = Math.round(state.bills[i]);
    input.setAttribute(
      'aria-label',
      ar ? `فاتورة ${monthLabel(i, currentLang)} بالريال` : `${name} electricity bill in SAR`,
    );
    input.addEventListener('input', () => {
      const v = Number(input.value);
      if (input.value.trim() === '' || !Number.isFinite(v) || v < 0 || v > MAX_BILL) {
        input.setCustomValidity(
          ar ? 'اكتب مبلغ الفاتورة بالريال (من صفر إلى 50,000).' : 'Enter the bill amount in SAR (0 to 50,000).',
        );
        return;
      }
      input.setCustomValidity('');
      state.bills[i] = v;
      queueCalc();
    });
    input.addEventListener('blur', () => {
      if (!input.value.trim()) {
        input.value = '0';
        state.bills[i] = 0;
        queueCalc();
      }
      input.reportValidity();
    });
    label.append(x, input);
    root.appendChild(label);
  });
}
/** Turn the entered bills into kWh and, when switched on, estimate the remaining months. */
function derive() {
  const entered = state.bills.map((v, m) => (m < state.monthCount ? kwhFromBill(v) : 0));
  if (state.estimate && state.monthCount < 12 && currentWeather)
    return { ...estimateMonths(entered, state.monthCount, currentWeather), count: 12 };
  return { monthly: entered, estimated: Array(12).fill(false), count: state.monthCount };
}
/** Season shown in the daily charts: winter until a May–Oct month is entered or estimated. */
const season = () => (derived && derived.count > 4 ? state.season : 'winter');
/** Engine settings: the state with the derived kWh in place of the bills. */
const calcSettings = () => ({ ...state, monthly: derived.monthly, monthCount: derived.count });
/** Copy state into every input and its value label. */
function fieldValues() {
  $('city').value = state.city;
  $('pvShare').value = state.pvShare;
  $('cost').value = state.cost;
  $('azimuth').value = state.azimuth;
  if (state.tilt !== null) $('tilt').value = state.tilt;
  $('pvShareValue').textContent =
    state.pvShare + '% ' + (currentLang === 'ar' ? 'من الحمل الأقصى السنوي' : 'of annual peak');
  $('costValue').textContent = fmt(state.cost) + ' ' + unit('sar');
  $('tiltValue').textContent = state.tilt + '°';
  $('azimuthValue').textContent =
    state.azimuth === 0
      ? `0° · ${t('South')}`
      : `${state.azimuth > 0 ? '+' : ''}${state.azimuth}° · ${t(state.azimuth < 0 ? 'South-East' : 'South-West')}`;
  renderOrientation();
  if (current) {
    $('pvKwPreview').textContent = current.size.toFixed(2) + ' ' + unit('kwp');
    $('annualPeak').textContent = current.peak.toFixed(2) + ' ' + unit('kw');
  }
  derived = derive();
  const ar = currentLang === 'ar', withEst = derived.count > state.monthCount;
  const used = derived.monthly.slice(0, derived.count);
  const paid = used.reduce((s, v) => s + paidBill(v), 0), kwh = used.reduce((s, v) => s + v, 0);
  $('totalLabel').textContent = withEst
    ? (ar ? 'فواتير السنة (مع التقدير)' : 'Yearly bills (incl. estimated)')
    : (ar ? 'مجموع فواتيرك' : 'Your bills in total');
  $('annualBills').textContent = `${fmt(paid)} ${unit('sar')}`;
  $('annualConsumption').textContent = `${fmt(kwh)} ${unit('kwh')}`;
  document.querySelectorAll('#monthFields input').forEach((el, i) => {
    if (el.disabled) el.value = derived.estimated[i] ? Math.round(paidBill(derived.monthly[i])) : '';
    else if (document.activeElement !== el) el.value = Math.round(state.bills[i]);
  });
  $('estimateToggle').checked = state.estimate;
  $('estimateRow').hidden = state.monthCount >= 12;
  $('designPanel').dataset.mode = state.mode;
  $('modeAuto').classList.toggle('active', state.mode === 'auto');
  $('modeManual').classList.toggle('active', state.mode === 'manual');
  $('modeAuto').setAttribute('aria-pressed', String(state.mode === 'auto'));
  $('modeManual').setAttribute('aria-pressed', String(state.mode === 'manual'));
  $('addMonth').hidden = state.monthCount >= 12;
  $('removeMonth').hidden = state.monthCount <= MIN_MONTHS;
  $('monthCountNote').textContent = currentLang === 'ar'
    ? `${state.monthCount} من 12 شهر (الحد الأدنى ${MIN_MONTHS})`
    : `${state.monthCount} of 12 months (minimum ${MIN_MONTHS})`;
  // The summer chart needs at least one entered month between May and October.
  const hasSummer = derived.count > 4;
  $('summerTab').disabled = !hasSummer;
  $('summerTab').classList.toggle('active', season() === 'summer');
  $('winterTab').classList.toggle('active', season() === 'winter');
}

// ─── Loading data & recalculating ─────────────────────────────────────────────

/** Save, then recalculate after a short pause (debounces slider drags). */
function queueCalc() {
  persist();
  clearTimeout(timer);
  // Automatic mode also prices every system size, so wait a little longer between slider moves.
  timer = setTimeout(recalc, state.mode === 'auto' ? 250 : 130);
}
/** Fetch the selected city's hourly weather file; ignores stale responses. */
async function loadWeather() {
  const my = ++weatherRequest, station = cityDef();
  if (!hasCity()) {
    currentWeather = null;
    current = null;
    setStatus(t('Choose your city to start.'), 'info');
    return;
  }
  setStatus(
    currentLang === 'ar'
      ? `جارٍ تحميل بيانات الطاقة الشمسية لمدينة ${cityText(station)}…`
      : 'Loading solar data for ' + cityText(station) + '…',
  );
  try {
    const res = await fetch(station.data, { cache: 'force-cache' });
    if (!res.ok) throw Error('Weather file unavailable (' + res.status + ').');
    const w = await res.json();
    if (my !== weatherRequest) return;
    currentWeather = w;
    recalc();
  } catch (e) {
    if (my === weatherRequest) {
      currentWeather = null;
      setStatus(
        currentLang === 'ar'
          ? `تعذّر تحميل بيانات ${cityText(station)}. تحقق من اتصالك بالموقع ثم أعد المحاولة.`
          : `Could not load ${cityText(station)}: ${e.message}. Please use a web server or Cloudflare Pages.`,
        'error',
      );
    }
  }
}
/** Run the engine on the current inputs and refresh the page. */
function recalc() {
  if (!currentWeather) return;
  let n;
  try {
    derived = derive();
    if (state.mode === 'auto') applyAutoDesign();
    n = calculate(currentWeather, calcSettings());
  } catch (e) {
    setStatus(
      currentLang === 'ar'
        ? `يرجى مراجعة المدخلات: ${e.message.includes('Enter electricity consumption') ? 'أدخل استهلاكاً لا يقل عن شهر واحد.' : e.message.includes('Invalid') ? 'بعض المدخلات غير صالحة.' : 'تأكد من قيم الاستهلاك وحجم الألواح واتجاهها.'}`
        : `Please review inputs: ${e.message}`,
      'error',
    );
    console.error('Calculation error', e);
    return;
  }
  current = n;
  try {
    ensureEnergySummary();
    fieldValues();
    render(n);
    if (openResults) {
      openResults = false;
      goStep(2, false);
    }
    setStatus(t('Analysis ready'), 'ready');
  } catch (e) {
    setStatus(
      currentLang === 'ar'
        ? 'اكتملت الحسابات، لكن تعذّر تحديث عرض النتائج. يرجى إعادة تحميل الصفحة.'
        : 'The results are calculated, but the display could not refresh. Please reload the page.',
      'error',
    );
    console.error('Display error', e);
  }
}

// ─── Automatic design ─────────────────────────────────────────────────────────

/** Run the optimizer (angle search is cached) and copy its choice into state. */
function applyAutoDesign() {
  const key = [state.city, derived.count, ...derived.monthly.map(Math.round)].join('|');
  const cached = autoCache.key === key ? autoCache.orientation : null;
  autoResult = optimizeDesign(currentWeather, calcSettings(), Number($('tilt').max), cached);
  autoCache = { key, orientation: { tilt: autoResult.tilt, azimuth: autoResult.azimuth } };
  const choice = autoResult.options[state.goal] || autoResult.options.balanced;
  Object.assign(state, { tilt: autoResult.tilt, azimuth: autoResult.azimuth, pvShare: choice.pvShare });
}

/** Plain-language direction, e.g. "south-west (+35°)". */
function directionText(az) {
  if (az === 0) return t('South');
  return `${t(az < 0 ? 'South-East' : 'South-West')} (${az > 0 ? '+' : ''}${az}°)`;
}

/** Draw the three goal cards and the line explaining the automatic choice. */
function renderGoals() {
  const root = $('goalCards');
  if (state.mode !== 'auto' || !autoResult) return;
  const ar = currentLang === 'ar';
  const goals = [
    ['budget', ar ? 'ميزانية أقل' : 'Smaller budget', ar ? 'أقل مبلغ تدفعه الآن' : 'Pay less today'],
    ['balanced', ar ? 'متوازن' : 'Balanced', ar ? 'أفضل توازن بين التكلفة والتوفير' : 'Best mix of cost and savings'],
    ['max', ar ? 'أكبر توفير' : 'Maximum savings', ar ? 'أعلى ربح على 25 سنة' : 'Highest 25-year profit'],
  ];
  root.replaceChildren();
  for (const [key, title, sub] of goals) {
    const o = autoResult.options[key], on = state.goal === key;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'goal-card' + (on ? ' active' : '');
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(on));
    const head = document.createElement('span');
    head.className = 'goal-card-title';
    head.textContent = title;
    if (key === 'balanced') {
      const badge = document.createElement('span');
      badge.className = 'goal-badge';
      badge.textContent = ar ? 'مقترح' : 'Recommended';
      head.append(' ', badge);
    }
    const lines = [
      ['goal-card-sub', sub],
      ['goal-card-size', `${o.size.toFixed(1)} ${unit('kwp')}`],
      ['', `${ar ? 'تدفع الآن' : 'Upfront'}: ${money(o.capex)}`],
      ['', o.payback === null ? t('Not reached') : `${ar ? 'يسترد تكلفته خلال' : 'Pays back in'} ${o.payback.toFixed(1)} ${unit('year')}`],
      ['', `${ar ? 'ربحك بعد 25 سنة' : '25-year profit'}: ${money(o.npv)}`],
    ];
    card.append(head);
    for (const [cls, text] of lines) {
      const el = document.createElement('span');
      if (cls) el.className = cls;
      el.textContent = text;
      card.append(el);
    }
    card.addEventListener('click', () => {
      state.goal = key;
      queueCalc();
      renderGoals();
    });
    root.append(card);
  }
  const city = cityText(cityDef());
  $('autoSummary').textContent = ar
    ? `اخترنا لك أفضل وضع للألواح في ${city}: ميل ${autoResult.tilt}° باتجاه ${directionText(autoResult.azimuth)}. لو تبي تغيّرها، اختر "يدوي".`
    : `Best panel position for ${city}: tilted ${autoResult.tilt}° facing ${directionText(autoResult.azimuth).toLowerCase()}. Choose Manual to change it.`;
  const note = $('goalNote');
  const tips = [];
  if (!autoResult.profitable)
    tips.push(ar ? 'بهذا السعر، النظام لا يسترد تكلفته خلال 25 سنة. جرّب سعراً أقل من شركة تركيب أخرى.' : 'At this price the system does not pay for itself within 25 years. Try a lower installer price.');
  if (state.monthCount < 6 && derived.count === 12)
    tips.push(ar ? 'أشهر الصيف مقدّرة من فواتير الشتاء. لو أضفت فاتورة صيف (مايو – أكتوبر) تصير النتيجة أدق.' : 'Summer months are estimated from your winter bills. Adding a summer bill (May – Oct) makes the result more accurate.');
  else if (state.monthCount < 6)
    tips.push(ar ? 'نصيحة: أضف أشهر الصيف (مايو – أكتوبر)، لأن الحساب على فواتير الشتاء فقط يعطي نظاماً أصغر من حاجتك.' : 'Tip: add the summer months (May – Oct). Sizing on winter bills alone gives a system that is too small.');
  note.hidden = tips.length === 0;
  note.textContent = tips.join(' ');
}

/** Switch between automatic and manual design. */
function setMode(mode) {
  state.mode = mode === 'manual' ? 'manual' : 'auto';
  fieldValues();
  queueCalc();
}

// ─── Steps (1 = inputs & design, 2 = results) ─────────────────────────────────

/** True when a city is chosen and every visible month has a valid number; otherwise shows the browser hint. */
function monthsValid() {
  if (!hasCity()) {
    $('city').reportValidity();
    $('city').focus();
    return false;
  }
  for (const input of $('monthFields').querySelectorAll('input:not(:disabled)')) {
    if (input.value.trim() === '' || !input.checkValidity()) {
      input.reportValidity();
      input.focus();
      return false;
    }
  }
  return true;
}

/** Show step 1 or 2. Going to step 2 needs valid months and a finished calculation. */
function goStep(n, scroll = true) {
  if (n === 2 && (!monthsValid() || !current)) return;
  step = n;
  $('workspace').dataset.step = String(n);
  $('stepTab1').classList.toggle('active', n === 1);
  $('stepTab2').classList.toggle('active', n === 2);
  $('stepTab1').setAttribute('aria-current', n === 1 ? 'step' : 'false');
  $('stepTab2').setAttribute('aria-current', n === 2 ? 'step' : 'false');
  updateCoverageNote();
  if (scroll) $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Explain on the results step which months come from bills and which are estimated or left out. */
function updateCoverageNote() {
  const note = $('coverageNote'), n = state.monthCount, ar = currentLang === 'ar';
  note.hidden = n >= 12;
  if (n >= 12) return;
  const range = `${monthLabel(0, currentLang)} – ${monthLabel(n - 1, currentLang)}`;
  if (state.estimate) {
    const city = hasCity() ? cityText(cityDef()) : '';
    note.textContent = ar
      ? `النتائج تغطي السنة كاملة: ${n} أشهر من فواتيرك (${range})، والـ${12 - n} الباقية مقدّرة من فواتيرك ودرجات حرارة ${city}. كل ما أضفت فواتير حقيقية أكثر صارت النتيجة أدق.`
      : `Results cover the full year: ${n} months from your bills (${range}); the other ${12 - n} are estimated from them and ${city}'s temperatures. Adding more real bills makes it more accurate.`;
    return;
  }
  note.textContent = ar
    ? `النتائج مبنية على ${n} أشهر فقط (${range}). الأشهر غير المدخلة لا تدخل في الحساب، لذلك التوفير السنوي وفترة الاسترداد والتوقعات المالية تشمل هذه الأشهر فقط.`
    : `Results are based on ${n} months only (${range}). Months you did not enter are left out, so yearly savings, payback and the 25-year outlook cover these months only.`;
}

// ─── Event listeners ──────────────────────────────────────────────────────────

function bind() {
  $('langEn').addEventListener('click', () => switchLanguage('en'));
  $('langAr').addEventListener('click', () => switchLanguage('ar'));
  $('city').addEventListener('change', () => {
    state.city = $('city').value;
    state.tilt = null;
    applyTiltDefault();
    fieldValues();
    persist();
    loadWeather();
  });
  for (const id of ['pvShare', 'tilt', 'azimuth', 'cost'])
    $(id).addEventListener('input', () => {
      state[id] = Number($(id).value);
      fieldValues();
      queueCalc();
    });
  $('angleSummer').addEventListener('click', () => setAngle(cityDef().lat - 15));
  $('angleLat').addEventListener('click', () => setAngle(cityDef().lat));
  $('angleWinter').addEventListener('click', () => setAngle(cityDef().lat + 15));
  function setAngle(v) {
    state.tilt = clamp(Math.round(v), 0, +$('tilt').max);
    fieldValues();
    queueCalc();
  }
  for (const s of ['summer', 'winter'])
    $(s + 'Tab').addEventListener('click', () => {
      state.season = s;
      fieldValues();
      if (current) renderDay(current);
    });
  $('downloadCsv').addEventListener('click', downloadCashflow);
  const printPdf = () => {
    if (current) goStep(2, false); // the PDF shows the results step
    window.print();
  };
  $('printBtn').addEventListener('click', printPdf);
  $('sharePdf').addEventListener('click', printPdf);
  $('copySummary').addEventListener('click', copySummary);
  $('addMonth').addEventListener('click', () => {
    if (state.monthCount >= 12) return;
    // Start the new month from its estimate, so the customer only corrects it.
    const m = state.monthCount;
    if (derived?.estimated[m]) state.bills[m] = Math.round(paidBill(derived.monthly[m]));
    state.monthCount++;
    monthFields();
    fieldValues();
    queueCalc();
    $('monthFields').querySelectorAll('input')[state.monthCount - 1]?.focus();
  });
  $('removeMonth').addEventListener('click', () => {
    if (state.monthCount <= MIN_MONTHS) return;
    state.monthCount--;
    monthFields();
    fieldValues();
    queueCalc();
  });
  $('estimateToggle').addEventListener('change', () => {
    state.estimate = $('estimateToggle').checked;
    monthFields();
    fieldValues();
    updateCoverageNote();
    queueCalc();
  });
  $('modeAuto').addEventListener('click', () => setMode('auto'));
  $('modeManual').addEventListener('click', () => setMode('manual'));
  $('nextBtn').addEventListener('click', () => goStep(2));
  $('stepTab2').addEventListener('click', () => goStep(2));
  $('backBtn').addEventListener('click', () => goStep(1));
  $('stepTab1').addEventListener('click', () => goStep(1));
  $('resetBtn').addEventListener('click', () => {
    Object.assign(state, {
      bills: [...EXAMPLE_BILLS], monthCount: MIN_MONTHS, pvShare: 50, cost: 2000, tilt: null,
      azimuth: 0, mode: 'auto', goal: 'balanced', season: 'summer', estimate: true,
    });
    $('city').value = state.city;
    applyTiltDefault();
    monthFields();
    fieldValues();
    queueCalc();
  });
}

// ─── Rendering: orientation preview (side view + compass) ─────────────────────

function renderOrientation() {
  const root = $('orientationPreview');
  if (!root) return;
  const tilt = Number(state.tilt) || 0, az = Number(state.azimuth) || 0;
  const dir = az === 0 ? t('South') : az < 0 ? `${t('South-East')} (${az}°)` : `${t('South-West')} (+${az}°)`;
  const W = 520, H = 214;
  const cx = 395, cy = 104, r = 58;
  // Directional arrow: 0° points SOUTH; negative offsets point EAST; positive WEST.
  const angleRad = ((-90 - az) * Math.PI) / 180;
  const ax = cx + r * Math.cos(angleRad), ay = cy - r * Math.sin(angleRad);
  const arrowX = cx + (r - 7) * Math.cos(angleRad), arrowY = cy - (r - 7) * Math.sin(angleRad);
  const sideCx = 138, baseY = 162, sideLen = 84, tiltRad = (tilt * Math.PI) / 180;
  const x2 = sideCx + sideLen * Math.cos(tiltRad), y2 = baseY - sideLen * Math.sin(tiltRad);
  const midX = (sideCx + x2) / 2, midY = (baseY + y2) / 2;
  const arcEndX = sideCx + 34 * Math.cos(tiltRad), arcEndY = baseY - 34 * Math.sin(tiltRad);
  const azLabel = az === 0 ? '0°' : `${az > 0 ? '+' : ''}${az}°`;
  const largeArc = tilt > 45 ? 1 : 0;
  root.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
   <rect class="orientation-card" x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="14"/>
   <line class="orientation-grid" x1="258" x2="258" y1="18" y2="196"/>
   <g transform="translate(0 0)">
     <text class="orientation-title" x="32" y="24">${t('Side view · tilt')}</text>
     <text class="orientation-caption" x="32" y="39">${t('Array pitch from horizontal')}</text>
     <rect class="orientation-house" x="40" y="119" width="88" height="47" rx="7"/>
     <path class="orientation-roof" d="M32 121 L83 92 L140 121 Z"/>
     <rect class="orientation-module" x="79" y="97" width="38" height="16" rx="2" transform="rotate(${-Math.min(35, tilt)} 98 105)"/>
     <line class="orientation-base" x1="76" y1="${baseY}" x2="208" y2="${baseY}"/>
     <line class="orientation-array" x1="${sideCx}" y1="${baseY}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>
     <path class="orientation-arc" d="M ${sideCx + 30} ${baseY} A 30 30 0 ${largeArc} 0 ${arcEndX.toFixed(2)} ${arcEndY.toFixed(2)}"/>
     <text class="orientation-em" x="${midX.toFixed(2)}" y="${(midY - 10).toFixed(2)}">${tilt}° ${currentLang === 'ar' ? 'ميل' : 'tilt'}</text>
     <text class="orientation-muted" x="76" y="180">${t('Recommended default: latitude − 15°')}</text>
   </g>
   <g transform="translate(0 0)">
     <text class="orientation-title" x="290" y="24">${t('Top view · azimuth')}</text>
     <text class="orientation-caption" x="290" y="39">${t('Rotation from direct south')}</text>
     <circle class="orientation-ring" cx="${cx}" cy="${cy}" r="${r + 18}"/>
     <circle class="orientation-ring" cx="${cx}" cy="${cy}" r="${r}"/>
     <line class="orientation-grid" x1="${cx - r - 10}" x2="${cx + r + 10}" y1="${cy}" y2="${cy}"/>
     <line class="orientation-grid" x1="${cx}" x2="${cx}" y1="${cy - r - 10}" y2="${cy + r + 10}"/>
     <text class="orientation-dir" x="${cx}" y="${cy - r - 21}" text-anchor="middle">${currentLang === 'ar' ? 'ش' : 'N'}</text>
     <text class="orientation-dir" x="${cx + r + 24}" y="${cy + 4}" text-anchor="middle">${currentLang === 'ar' ? 'ق' : 'E'}</text>
     <text class="orientation-dir" x="${cx}" y="${cy + r + 31}" text-anchor="middle">${currentLang === 'ar' ? 'ج' : 'S'}</text>
     <text class="orientation-dir" x="${cx - r - 24}" y="${cy + 4}" text-anchor="middle">${currentLang === 'ar' ? 'غ' : 'W'}</text>
     <line class="orientation-base" x1="${cx}" y1="${cy}" x2="${cx}" y2="${(cy + r).toFixed(2)}"/>
     <path class="orientation-arrow" d="M ${cx} ${cy} L ${arrowX.toFixed(2)} ${arrowY.toFixed(2)} M ${arrowX.toFixed(2)} ${arrowY.toFixed(2)} L ${(arrowX - 8 * Math.cos(angleRad - Math.PI / 7)).toFixed(2)} ${(arrowY + 8 * Math.sin(angleRad - Math.PI / 7)).toFixed(2)} M ${arrowX.toFixed(2)} ${arrowY.toFixed(2)} L ${(arrowX - 8 * Math.cos(angleRad + Math.PI / 7)).toFixed(2)} ${(arrowY + 8 * Math.sin(angleRad + Math.PI / 7)).toFixed(2)}"/>
     <circle cx="${cx}" cy="${cy}" r="3.2" fill="#244e57"/>
     <text class="orientation-em" x="${cx}" y="182" text-anchor="middle">${azLabel} ${currentLang === 'ar' ? 'الاتجاه' : 'azimuth'} · ${dir}</text>
     <text class="orientation-muted" x="${cx}" y="196" text-anchor="middle">${t('0° = direct south · −45° = south-east · +45° = south-west')}</text>
   </g>
 </svg>`;
}

// ─── Rendering: result cards & summary ────────────────────────────────────────

/** Fill every result card, then draw all charts and the table. */
function render(r) {
  renderGoals();
  $('metricNpv').textContent = smallMoney(r.npv) + ' ' + unit('sar');
  $('metricNpv').style.color = r.npv < 0 ? '#b36b34' : '#16866f';
  $('metricNpvSub').textContent =
    currentLang === 'ar'
      ? r.npv >= 0
        ? 'صافي قيمة حالية موجب خلال 25 سنة'
        : 'صافي قيمة حالية سالب خلال 25 سنة'
      : (r.npv >= 0 ? 'Positive' : 'Negative') + ' project NPV over 25 years';
  $('metricPayback').textContent =
    r.payback === null ? t('Not reached') : r.payback.toFixed(1) + ' ' + unit('year');
  $('metricSavings').textContent = annualSavingsThousands(r.annualSaved);
  $('metricPv').textContent = r.size.toFixed(1) + ' ' + unit('kwp');
  $('metricPvSub').textContent =
    r.acPower.toFixed(1) +
    ' ' +
    unit('kw') +
    (currentLang === 'ar' ? ' عاكس متردد · بلا بطاريات' : ' AC inverter · no battery');
  const selfShare = r.current.gen > 0 ? r.current.self / r.current.gen : 0;
  const exportShare = r.current.gen > 0 ? r.current.exp / r.current.gen : 0;
  setText('metricSelfKwh', fmt(r.current.self) + ' ' + unit('kwh'));
  setText('metricExportKwh', fmt(r.current.exp) + ' ' + unit('kwh'));
  setText(
    'metricSelfPercent',
    (selfShare * 100).toFixed(1) +
      '% ' +
      (currentLang === 'ar' ? 'من إجمالي الإنتاج الشمسي' : 'of solar production'),
  );
  setText(
    'metricExportPercent',
    (exportShare * 100).toFixed(1) +
      '% ' +
      (currentLang === 'ar' ? 'من إجمالي الإنتاج الشمسي' : 'of solar production'),
  );
  setWidth('metricSelfBar', (selfShare * 100).toFixed(3) + '%');
  setWidth('metricExportBar', (exportShare * 100).toFixed(3) + '%');
  $('summaryCapex').textContent = money(r.capex);
  $('summaryGeneration').textContent = fmt(r.current.gen) + ' ' + unit('kwh');
  $('summarySelf').textContent = pct(r.selfRatio);
  $('summaryExports').textContent = fmt(r.current.exp) + ' ' + unit('kwh');
  $('summaryRoi').textContent = r.roi.toFixed(1) + '%';
  $('summaryLcoe').textContent = r.lcoe.toFixed(3) + ' ' + unit('sar') + '/' + unit('kwh');
  $('insight').textContent =
    currentLang === 'ar'
      ? r.npv >= 0
        ? `وفق افتراضات النموذج، يحقق هذا النظام صافي قيمة حالية موجباً بقيمة ${money(r.npv)} خلال 25 سنة.`
        : 'وفق افتراضات النموذج، صافي القيمة الحالية سالب. جرّب خفض تكلفة التركيب أو تغيير حجم النظام.'
      : r.npv >= 0
        ? `At this design size, the modeled investment creates ${money(r.npv)} in discounted net value over 25 years.`
        : `At this size and price, the modeled investment has a negative NPV. Try reducing installation cost or resizing PV.`;
  renderDay(r);
  renderMonthly(r);
  renderCash(r);
  renderTable(r);
  $('shareWhatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(shareText(r));
  $('copyrightYear').textContent = new Date().getFullYear();
}

// ─── Chart helpers ────────────────────────────────────────────────────────────

function numberGrid(max, count = 4) {
  const step = max / count;
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}
/** SVG path string ('M x y L x y …') for a series of points. */
function linePath(arr, x, y) {
  return arr.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2)).join(' ');
}
/** Average hourly load and solar output for one month, split weekday / weekend. */
function typicalHour(r, month) {
  const groups = [
    { load: new Float64Array(24), solar: new Float64Array(24), n: new Uint16Array(24) },
    { load: new Float64Array(24), solar: new Float64Array(24), n: new Uint16Array(24) },
  ];
  for (let i = 0; i < 8760; i++) {
    const meta = META[i];
    if (meta.month !== month) continue;
    const g = groups[meta.weekend ? 1 : 0];
    g.load[meta.h] += r.cons.load[i];
    g.solar[meta.h] += r.current.solar[i];
    g.n[meta.h]++;
  }
  for (const g of groups)
    for (let h = 0; h < 24; h++) {
      g.load[h] /= Math.max(1, g.n[h]);
      g.solar[h] /= Math.max(1, g.n[h]);
    }
  return groups;
}
/** Horizontal grid lines + y-axis labels; returns the y-scale and the SVG markup. */
function chartGrid(max, min, W, H, ml, mr, mt, mb, places = 1) {
  const ih = H - mt - mb, y = (v) => mt + (ih * (max - v)) / (max - min);
  const grids = Array.from({ length: 5 }, (_, i) => {
    const v = min + ((max - min) * i) / 4;
    return `<line class="chart-grid" x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}"/><text class="axis-label" x="${ml - 9}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(places)}</text>`;
  }).join('');
  return { y, grids };
}
/** 00:00 … 23:00 labels along the x-axis. */
function hourLabels(x, H) {
  return [0, 3, 6, 9, 12, 15, 18, 21, 23]
    .map(
      (h) =>
        `<text class="axis-label" x="${x(h)}" y="${H - 7}" text-anchor="middle">${String(h).padStart(2, '0')}:00</text>`,
    )
    .join('');
}

// ─── Rendering: charts ────────────────────────────────────────────────────────

/** Daily load curve (zoomed axis) and solar vs. demand (zero baseline). */
function renderDay(r) {
  // Summer: July, or the latest entered summer month when July is not entered yet.
  const idx = season() === 'summer' ? Math.min(6, derived.count - 1) : 0,
    [week, weekend] = typicalHour(r, idx);
  const a = Array.from(week.load), b = Array.from(weekend.load), pv = Array.from(week.solar);
  const minLoad = Math.min(...a, ...b), peakLoad = Math.max(...a, ...b),
    span = Math.max(0.01, peakLoad - minLoad);
  // The load chart uses an explicitly labeled zoomed axis, preserving the reference curve's peak-to-valley structure.
  const lower = Math.max(0, minLoad - span * 0.16), upper = peakLoad + span * 0.15;
  const W = 820, H = 250, ml = 50, mr = 16, mt = 14, mb = 34, iw = W - ml - mr;
  const x = (i) => ml + (i / 23) * iw,
    { y, grids } = chartGrid(upper, lower, W, H, ml, mr, mt, mb, 2);
  const loads = `<path d="${linePath(a, x, y)}" fill="none" stroke="#269a6a" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><path d="${linePath(b, x, y)}" fill="none" stroke="#c46635" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  const morn = 5 + a.slice(5, 10).indexOf(Math.min(...a.slice(5, 10)));
  const eveMax = Math.max(...a.slice(13, 21)), eve = 13 + a.slice(13, 21).indexOf(eveMax);
  const valley = a[morn], peak = a[eve], delta = valley > 0 ? (peak / valley - 1) * 100 : 0;
  const marks = `<circle cx="${x(morn)}" cy="${y(valley)}" r="4" fill="#269a6a" stroke="#fff" stroke-width="2"/><circle cx="${x(eve)}" cy="${y(peak)}" r="4" fill="#269a6a" stroke="#fff" stroke-width="2"/><text class="peak-point-label" x="${x(morn)}" y="${Math.min(H - 43, y(valley) + 17)}" text-anchor="middle">${t('Valley')}</text><text class="peak-point-label" x="${x(eve)}" y="${Math.max(12, y(peak) - 11)}" text-anchor="middle">${t('Peak')}</text>`;
  $('dailyChart').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grids}<text class="axis-label" x="${ml}" y="9">${t('Demand · kW (detail scale)')}</text>${loads}${marks}${hourLabels(x, H)}</svg>`;
  $('dayStats').innerHTML =
    `<div>${t('Morning valley')} <strong>${valley.toFixed(2)} kW · ${String(morn).padStart(2, '0')}:00</strong></div><div>${t('Evening peak')} <strong>${peak.toFixed(2)} kW · ${String(eve).padStart(2, '0')}:00</strong></div><div class="load-delta">${t('Peak vs. valley')} <strong>+${delta.toFixed(0)}%</strong></div>`;
  // Separate plot shares a true zero baseline with PV, avoiding a misleading combined scale in the detailed load chart.
  const solarMax = Math.max(1, ...a, ...pv) * 1.1,
    py = (v) => mt + (H - mt - mb) * (1 - v / solarMax),
    pg = chartGrid(solarMax, 0, W, H, ml, mr, mt, mb, 1);
  const area = linePath(pv, x, py) + ` L${x(23)} ${py(0)} L${x(0)} ${py(0)} Z`;
  $('pvDayChart').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="daySunArea" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#44b796" stop-opacity=".24"/><stop offset="1" stop-color="#44b796" stop-opacity="0"/></linearGradient></defs>${pg.grids}<text class="axis-label" x="${ml}" y="9">${t('Power · kW (zero baseline)')}</text><path d="${area}" fill="url(#daySunArea)"/><path d="${linePath(a, x, py)}" fill="none" stroke="#d39b42" stroke-width="3" stroke-linecap="round"/><path d="${linePath(pv, x, py)}" fill="none" stroke="#269a87" stroke-width="3.2" stroke-linecap="round"/>${hourLabels(x, H)}</svg>`;
  $('pvDayStats').innerHTML =
    `<div>${currentLang === 'ar' ? `يوم عمل نموذجي في ${season() === 'summer' ? 'الصيف' : 'الشتاء'}` : `Typical ${season()} weekday`}</div><div>${t('Solar peak')} <strong>${Math.max(...pv).toFixed(2)} kW</strong></div><div>${t('Home demand peak')} <strong>${Math.max(...a).toFixed(2)} kW</strong></div>`;
}
/** Monthly bars: self-consumed + exported solar vs. grid imports. */
function renderMonthly(r) {
  const W = 660, H = 252, ml = 42, mr = 15, mt = 14, mb = 34, iw = W - ml - mr, ih = H - mt - mb;
  const m = r.current.monthly.slice(0, derived.count), max = Math.max(1, ...m.map((a) => Math.max(a.pv, a.import))) * 1.14,
    y = (v) => mt + ih * (1 - v / max), base = y(0);
  const grid = numberGrid(max, 4)
    .map(
      (v) =>
        `<line class="chart-grid" x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}"/><text class="axis-label" x="${ml - 7}" y="${y(v) + 4}" text-anchor="end">${Math.round((v / 1000) * 10) / 10}k</text>`,
    )
    .join('');
  const bars = m
    .map((a, i) => {
      const cx = ml + (iw * (i + 0.5)) / m.length, bar = 13, space = 3;
      return `<rect x="${cx - bar - space}" y="${y(a.self)}" width="${bar}" height="${base - y(a.self)}" fill="#2b9889" rx="2"><title>${monthLabel(i, currentLang)} ${t('Self-consumed')}: ${fmt(a.self)} kWh</title></rect><rect x="${cx - bar - space}" y="${y(a.pv)}" width="${bar}" height="${y(a.self) - y(a.pv)}" fill="#8dc8a0"><title>${monthLabel(i, currentLang)} ${t('Exported')}: ${fmt(a.export)} kWh</title></rect><rect x="${cx + space}" y="${y(a.import)}" width="${bar}" height="${base - y(a.import)}" fill="#d7e5e0" rx="2"><title>${monthLabel(i, currentLang)} ${t('Imported')}: ${fmt(a.import)} kWh</title></rect><text class="axis-label" text-anchor="middle" x="${cx}" y="${H - 6}">${monthLabel(i, currentLang)}${derived.estimated[i] ? '*' : ''}</text>`;
    })
    .join('');
  $('monthlyChart').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grid}<text class="axis-label" x="${ml}" y="9">${t('MWh')}</text>${bars}</svg>`;
}
/** 25-year chart: yearly net cash flow bars + cumulative discounted line. */
function renderCash(r) {
  const data = r.cashflows, W = 820, H = 260, ml = 57, mr = 65, mt = 16, mb = 37, iw = W - ml - mr,
    ih = H - mt - mb;
  const netMax = Math.max(1, ...data.map((d) => Math.abs(d.net))) * 1.25,
    balanceMin = Math.min(-1, ...data.map((d) => d.cumulative), -r.capex) * 1.15,
    balanceMax = Math.max(1, ...data.map((d) => d.cumulative)) * 1.15;
  const maxY = Math.max(netMax, 1000), yAnnual = (n) => mt + ih * (1 - n / maxY),
    yBal = (n) => mt + ih * (1 - (n - balanceMin) / (balanceMax - balanceMin));
  const x = (i) => ml + ((i + 0.5) / 25) * iw, cashWidth = (iw / 25) * 0.56;
  const bars = data
    .map(
      (d, i) =>
        `<rect x="${x(i) - cashWidth / 2}" y="${Math.min(yAnnual(d.net), yAnnual(0))}" width="${cashWidth}" height="${Math.max(1, Math.abs(yAnnual(0) - yAnnual(d.net)))}" rx="2" fill="#b5c8bf"><title>${t('Year')} ${d.year}: ${money(d.net)}</title></rect>`,
    )
    .join('');
  const bal = linePath(data.map((d) => d.cumulative), x, yBal,);
  const grids = Array.from({ length: 5 }, (_, i) => {
    const f = i / 4, v = balanceMax - (balanceMax - balanceMin) * f, yy = mt + ih * f;
    return `<line class="chart-grid" x1="${ml}" x2="${W - mr}" y1="${yy}" y2="${yy}"/><text class="axis-label" x="${W - mr + 9}" y="${yy + 4}">${smallMoney(v)}</text>`;
  }).join('');
  const ax = [0, 4, 9, 14, 19, 24]
    .map(
      (i) =>
        `<text class="axis-label" x="${x(i)}" y="${H - 10}" text-anchor="middle">${currentLang === 'ar' ? 'س' : 'Y'}${i + 1}</text>`,
    )
    .join('');
  $('cashChart').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grids}<text class="axis-label" x="${ml}" y="10">${t('Annual SAR')}</text><text class="axis-label" x="${W - mr + 4}" y="10">${t('Cumulative SAR')}</text><line x1="${ml}" x2="${W - mr}" y1="${yAnnual(0)}" y2="${yAnnual(0)}" stroke="#c8d7d0" stroke-dasharray="5 5"/>${bars}<path d="${bal}" stroke="#319c85" fill="none" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>${data.map((v, i) => (i % 4 === 0 || i === 24 ? `<circle cx="${x(i)}" cy="${yBal(v.cumulative)}" r="3.8" stroke="#fff" stroke-width="1.6" fill="#319c85"><title>${t('Year')} ${v.year} ${currentLang === 'ar' ? 'العائد المخصوم التراكمي' : 'cumulative discounted value'}: ${money(v.cumulative)}</title></circle>` : '')).join('')}${ax}</svg>`;
}
/** Year-by-year cash flow table. */
function renderTable(r) {
  const root = $('cashTable');
  root.replaceChildren();
  for (const x of r.cashflows) {
    const tr = document.createElement('tr');
    for (const v of [
      x.year, fmt(x.production), fmt(x.avoidedImport), fmt(x.exportCredit), fmt(x.net),
      fmt(x.discounted), fmt(x.cumulative),
    ]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    root.appendChild(tr);
  }
}

// ─── Sharing ──────────────────────────────────────────────────────────────────

/** Short plain-text summary of the result, for WhatsApp or the clipboard. */
function shareText(r) {
  const ar = currentLang === 'ar', est = derived.count - state.monthCount;
  const months = ar
    ? `${state.monthCount} أشهر من الفواتير${est > 0 ? ` + ${est} مقدّرة` : ''}`
    : `${state.monthCount} months from bills${est > 0 ? ` + ${est} estimated` : ''}`;
  const payback = r.payback === null ? t('Not reached') : `${r.payback.toFixed(1)} ${unit('year')}`;
  const rows = ar
    ? [
        'Roofwise – تقدير الطاقة الشمسية لسطح منزلي', `المدينة: ${cityText(cityDef())}`,
        `الفواتير: ${months}`, `حجم النظام: ${r.size.toFixed(1)} ${unit('kwp')}`,
        `التكلفة: ${money(r.capex)}`, `التوفير في السنة: ${money(r.annualSaved)}`,
        `يسترد تكلفته خلال: ${payback}`, `الربح بعد 25 سنة: ${money(r.npv)}`,
        'تقدير إرشادي فقط.',
      ]
    : [
        'Roofwise – my rooftop solar estimate', `City: ${cityText(cityDef())}`, `Bills: ${months}`,
        `System size: ${r.size.toFixed(1)} ${unit('kwp')}`, `Cost: ${money(r.capex)}`,
        `Saved per year: ${money(r.annualSaved)}`, `Pays for itself in: ${payback}`,
        `Profit after 25 years: ${money(r.npv)}`, 'Indicative estimate only.',
      ];
  return rows.join('\n') + '\n' + new URL('./', location.href).href;
}
/** Copy the summary; the button briefly confirms. Falls back to a hidden textarea. */
async function copySummary() {
  if (!current) return;
  const text = shareText(current), btn = $('copySummary');
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  btn.textContent = currentLang === 'ar' ? 'تم النسخ ✓' : 'Copied ✓';
  setTimeout(() => (btn.textContent = t('Copy summary')), 1800);
}

// ─── CSV export ───────────────────────────────────────────────────────────────

/** Download the 25-year cash flow as CSV (UTF-8 with BOM so Excel shows Arabic). */
function downloadCashflow() {
  if (!current) return;
  const rows = [
    [
      'Year', 'PV generation (kWh)', 'Avoided grid-bill cost (SAR)', 'Export credits (SAR)',
      'Net cashflow (SAR)', 'Discounted cashflow (SAR)', 'Cumulative discounted value (SAR)',
    ].map(t),
  ];
  for (const y of current.cashflows)
    rows.push(
      [y.year, y.production, y.avoidedImport, y.exportCredit, y.net, y.discounted, y.cumulative].map((v) =>
        typeof v === 'number' ? v.toFixed(2) : v,
      ),
    );
  const data = rows.map((r) => r.join(',')).join('\r\n');
  const blob = new Blob(['\ufeff' + data], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'roofwise-25yr-cashflow-' + state.city + '-' + currentLang + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Opened from the 3D tour (?city=…&bills=12 values&goal=…): load the same inputs. */
function fromTour() {
  const q = new URLSearchParams(location.search);
  if (!q.has('city')) return;
  if (CITIES.some((c) => c.id === q.get('city'))) state.city = q.get('city');
  const bills = (q.get('bills') || '').split(',').map(Number);
  if (bills.length === 12 && bills.every((v) => Number.isFinite(v) && v >= 0 && v <= MAX_BILL)) {
    state.bills = bills;
    state.monthCount = 12;
  }
  if (['budget', 'balanced', 'max'].includes(q.get('goal'))) state.goal = q.get('goal');
  state.mode = 'auto';
  openResults = true;
  history.replaceState(null, '', location.pathname);
}

// ─── Start-up ─────────────────────────────────────────────────────────────────

restore();
fromTour();
currentLang = browserLanguage();
ensureEnergySummary();
installTranslations();
applyTranslations(currentLang);
optionList();
applyTiltDefault();
monthFields();
fieldValues();
bind();
for (const k of ['en', 'ar']) {
  const b = $('lang' + (k === 'en' ? 'En' : 'Ar'));
  b.classList.toggle('active', currentLang === k);
  b.setAttribute('aria-pressed', String(currentLang === k));
}
goStep(1, false);
loadWeather();
