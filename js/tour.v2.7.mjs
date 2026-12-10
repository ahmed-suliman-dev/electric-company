/**
 * Roofwise — guided 3D tour controller (v2.7)
 *
 * Six simple steps for a customer who knows nothing about electricity:
 *   intro → city → last 3 bills (SAR) → panels on the roof → the sun at work → result
 * Uses the same engine as the calculator: bills → kWh, the other 9 months estimated from the
 * bills and the city's temperatures, automatic tilt / direction / size, 25-year finance.
 */

// ─── Imports ──────────────────────────────────────────────────────────────────
import { calculate, optimizeDesign, estimateMonths, kwhFromBill, paidBill } from './engine.v2.7.mjs';
import { CITIES } from './cities.v2.7.mjs';
import { cityLabel, monthLabel } from './i18n.v2.7.mjs';
import { createTourScene } from './tour-scene.v2.7.mjs';
import { showCharts } from './tour-charts.v2.7.mjs';

// ─── Text (Arabic / English) ──────────────────────────────────────────────────

const TEXT = {
  ar: {
    title: 'Roofwise | جولة ثلاثية الأبعاد', normal: 'الشكل العادي', next: 'التالي', back: 'رجوع',
    start: 'يلا نبدأ', seeResult: 'شوف النتيجة', again: 'ابدأ من جديد',
    introK: 'جولة سريعة · 6 خطوات', introT: 'كم توفّر لو ركّبت ألواح شمسية على سطح بيتك؟',
    introX: 'ما تحتاج تفهم في الكهرباء. نسألك سؤالين بس: <strong>وين ساكن</strong> و<strong>كم تدفع فاتورة</strong>، والباقي علينا.',
    house: 'بيتك',
    cityK: 'الخطوة 1', cityT: 'وين ساكن؟', cityX: 'الشمس تختلف من مدينة لمدينة، فنحتاج نعرف مدينتك عشان نحسب صح.',
    cityPick: 'اختر مدينتك…', cityLabel: 'المدينة',
    billsK: 'الخطوة 2', billsT: 'كم دفعت كهرباء؟',
    billsX: 'اكتب مبلغ آخر 3 فواتير بالريال. لو ما تذكر بالضبط، اكتب تقريباً. وتقدر تضيف أشهر أكثر لو تبي.',
    sar: 'ريال', yearBill: 'فاتورتك بالسنة تقريباً',
    yearHint: (n) => `${n} أشهر من فواتيرك، والـ${12 - n} الباقية قدّرناها من فواتيرك وحرارة مدينتك. كل ما أضفت أشهر أكثر (خصوصاً الصيف) صار الحساب أدق.`,
    yearHintAll: 'حسبنا على فواتيرك الـ12 كلها، بدون أي تقدير.',
    addMonth: '+ أضف شهر', removeMonth: 'احذف أقدم شهر', countNote: (n) => `${n} من 12 شهر`,
    where: 'تلقى مبلغ الفاتورة في رسالة الفاتورة أو في تطبيق شركة الكهرباء.',
    meter: (v) => `فاتورتك ≈ ${v} ريال بالسنة`,
    roofK: 'الخطوة 3', roofT: 'نركّب الألواح على سطحك',
    roofX: (n, kw, dir, tilt) => `اخترنا لك <strong>${n} لوح</strong> (نظام ${kw} كيلوواط). موجّهة نحو <strong>${dir}</strong> وميلها <strong>${tilt}°</strong>، عشان تاخذ أكثر شمس طول السنة.`,
    goalQ: 'وش يهمك أكثر؟', budget: 'أقل تكلفة', budgetS: 'تدفع أقل الحين', balanced: 'متوازن', balancedS: 'مقترح لك', max: 'أكبر توفير', maxS: 'ربح أعلى',
    panelsTag: (n) => `${n} لوح شمسي`, working: 'نحسب أفضل تصميم لسطحك…', drawNote: (n) => `الرسمة توضيحية وتعرض ${n} لوح.`,
    sunK: 'الخطوة 4', sunT: 'الشمس تشتغل لك',
    sunX: (gen) => `الألواح تنتج تقريباً <strong>${gen} كيلوواط ساعة</strong> بالسنة. البيت يستخدمها أول، والزايد يروح للشبكة وتاخذ عليه رصيد.`,
    covered: 'من كهرباء بيتك تجي من الشمس', solarPart: 'من الشمس', gridPart: 'من الشبكة',
    sunTag: 'الشمس ☀', gridTag: 'الزايد يروح للشبكة',
    resK: 'النتيجة', resT: 'هذا اللي بتكسبه',
    profit: 'ربحك بعد 25 سنة', pay: 'تدفع مرة وحدة', save: 'توفّر كل سنة', back_: 'ترجع فلوسك خلال',
    monthly: 'فاتورتك الشهرية تصير', instead: (v) => `بدل ${v} ريال`, years: 'سنة', notReached: 'ما ترجع خلال 25 سنة',
    good: (p) => `مشروع مربح. الألواح ترجّع قيمتها خلال ${p} سنة تقريباً، وبعدها التوفير كله لك.`,
    bad: 'بأسعار التركيب الحالية، الألواح ما تغطي تكلفتها على بيتك. جرّب «أقل تكلفة» أو كلّم شركة تركيب عن سعر أقل.',
    charts: 'شوف كل الرسومات', share: 'مشاركة عبر واتساب', details: 'شوف التفاصيل في الشكل العادي',
    note: 'تقدير إرشادي مبني على تعرفة 2027 وسعر تركيب تقريبي 2,000 ريال لكل كيلوواط. الأسعار الفعلية تختلف من شركة لشركة.',
    loading: 'نحمّل بيانات الشمس لمدينتك…', loadErr: 'ما قدرنا نحمّل بيانات المدينة. تأكد إن الموقع يشتغل من سيرفر وجرب مرة ثانية.',
    dirs: { s: 'الجنوب', sw: 'الجنوب الغربي', se: 'الجنوب الشرقي', w: 'الغرب', e: 'الشرق' },
    shareTitle: 'Roofwise – تقدير الطاقة الشمسية لسطح منزلي',
  },
  en: {
    title: 'Roofwise | 3D tour', normal: 'Normal layout', next: 'Next', back: 'Back',
    start: "Let's start", seeResult: 'See the result', again: 'Start again',
    introK: 'Quick tour · 6 steps', introT: 'How much would solar panels on your roof save you?',
    introX: "No electricity knowledge needed. We only ask two things: <strong>where you live</strong> and <strong>what you pay</strong>. We'll do the rest.",
    house: 'Your home',
    cityK: 'Step 1', cityT: 'Where do you live?', cityX: 'Sunshine differs from city to city, so we need your city to get it right.',
    cityPick: 'Choose your city…', cityLabel: 'City',
    billsK: 'Step 2', billsT: 'What did you pay for electricity?',
    billsX: "Type the amount of your last 3 bills in SAR. If you don't remember exactly, a rough number is fine. You can add more months if you like.",
    sar: 'SAR', yearBill: 'Your yearly bill, roughly',
    yearHint: (n) => `${n} months from your bills; we estimated the other ${12 - n} from them and your city's temperatures. The more months you add (especially summer), the more accurate it gets.`,
    yearHintAll: 'Based on all 12 of your bills, nothing estimated.',
    addMonth: '+ Add a month', removeMonth: 'Remove oldest month', countNote: (n) => `${n} of 12 months`,
    where: 'You can find the bill amount in the bill text message or the electricity company app.',
    meter: (v) => `Bills ≈ ${v} SAR a year`,
    roofK: 'Step 3', roofT: 'Putting panels on your roof',
    roofX: (n, kw, dir, tilt) => `We picked <strong>${n} panels</strong> (a ${kw} kW system), facing <strong>${dir}</strong> at <strong>${tilt}°</strong> to catch the most sun all year.`,
    goalQ: 'What matters most to you?', budget: 'Lowest cost', budgetS: 'Pay less now', balanced: 'Balanced', balancedS: 'Recommended', max: 'Biggest saving', maxS: 'Most profit',
    panelsTag: (n) => `${n} solar panels`, working: 'Working out the best design for your roof…', drawNote: (n) => `The drawing is illustrative and shows ${n} panels.`,
    sunK: 'Step 4', sunT: 'The sun goes to work',
    sunX: (gen) => `The panels make about <strong>${gen} kWh</strong> a year. Your home uses it first; the extra goes to the grid and earns you a credit.`,
    covered: "of your home's electricity comes from the sun", solarPart: 'From the sun', gridPart: 'From the grid',
    sunTag: 'The sun ☀', gridTag: 'Extra goes to the grid',
    resK: 'Result', resT: "Here's what you get",
    profit: 'Your profit after 25 years', pay: 'You pay once', save: 'You save every year', back_: 'Your money back in',
    monthly: 'Your monthly bill becomes', instead: (v) => `instead of ${v} SAR`, years: 'years', notReached: 'Not within 25 years',
    good: (p) => `A profitable project. The panels pay for themselves in about ${p} years, and every riyal saved after that is yours.`,
    bad: "At today's installation prices the panels don't cover their cost for your home. Try “Lowest cost” or ask an installer for a lower price.",
    charts: 'See all the charts', share: 'Share on WhatsApp', details: 'See the details in the normal layout',
    note: 'Indicative estimate based on the 2027 tariff and a typical installation price of 2,000 SAR per kW. Real prices vary between installers.',
    loading: 'Loading sunshine data for your city…', loadErr: 'Could not load the city data. Make sure the site runs from a web server and try again.',
    dirs: { s: 'south', sw: 'south-west', se: 'south-east', w: 'west', e: 'east' },
    shareTitle: 'Roofwise – my rooftop solar estimate',
  },
};

// ─── State ────────────────────────────────────────────────────────────────────

const STEPS = ['intro', 'city', 'bills', 'roof', 'sun', 'result'];
const COST_PER_KWP = 2000, PANEL_KW = 0.55;
/** The last three full months before today (e.g. 10 Dec → Sep, Oct, Nov); more can be added. */
const LAST_MONTHS = (() => {
  const m = new Date().getMonth();
  return [3, 2, 1].map((k) => (m - k + 12) % 12);
})();
const MIN_BILLS = 3, MAX_BILL = 50000;

const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('en-US');
const fmt = (n) => nf.format(Math.round(n));
let lang = 'ar';
let step = 0;
// months: entered month indexes, oldest first; bills: month index → amount typed (SAR)
const tour = { city: '', months: [...LAST_MONTHS], bills: {}, goal: 'balanced', weather: null, weatherFor: '', loading: false, error: false, year: null, design: null, result: null };
const T = () => TEXT[lang];
let scene = null;

// ─── Calculations ─────────────────────────────────────────────────────────────

const billsValid = () => tour.months.every((m) => Number(tour.bills[m]) > 0 && Number(tour.bills[m]) <= MAX_BILL);
/** Full-year kWh from the three bills (other months estimated). */
function yearOfUse() {
  const monthly = new Array(12).fill(0);
  tour.months.forEach((m) => (monthly[m] = kwhFromBill(Number(tour.bills[m]))));
  return estimateMonths(monthly, tour.months.length, tour.weather, tour.months);
}
function settings() {
  return { monthly: tour.year.monthly, monthCount: 12, cost: COST_PER_KWP, pvShare: 50, tilt: 0, azimuth: 0 };
}
/** Optimise tilt/direction once per city + bills; sizes for the three goals come with it. */
function runDesign() {
  const city = CITIES.find((c) => c.id === tour.city);
  tour.year = yearOfUse();
  tour.design = optimizeDesign(tour.weather, settings(), Math.min(90, Math.max(10, Math.ceil(city.lat + 15))));
  applyGoal();
}
function applyGoal() {
  const d = tour.design, o = d.options[tour.goal];
  tour.result = calculate(tour.weather, { ...settings(), tilt: d.tilt, azimuth: d.azimuth, pvShare: o.pvShare });
}
const panelCount = () => Math.max(1, Math.round(tour.result.size / PANEL_KW));
function direction(az) {
  const d = T().dirs;
  if (az > 60) return d.w;
  if (az < -60) return d.e;
  if (az > 8) return d.sw;
  if (az < -8) return d.se;
  return d.s;
}

// ─── Weather ──────────────────────────────────────────────────────────────────

async function loadWeather() {
  const city = CITIES.find((c) => c.id === tour.city);
  if (!city || tour.weatherFor === city.id) return;
  tour.loading = true;
  tour.error = false;
  const want = city.id;
  try {
    const res = await fetch(city.data, { cache: 'force-cache' });
    if (!res.ok) throw Error(String(res.status));
    const w = await res.json();
    if (tour.city !== want) return;
    tour.weather = w;
    tour.weatherFor = want;
  } catch {
    if (tour.city === want) tour.error = true;
  } finally {
    if (tour.city === want) tour.loading = false;
    render();
  }
}

// ─── Steps ────────────────────────────────────────────────────────────────────

const head = (k, t, x) => `<p class="step-kicker">${k}</p><h1 class="step-title">${t}</h1>${x ? `<p class="step-text">${x}</p>` : ''}`;

const VIEW = {
  intro() {
    scene.tag('house', T().house);
    return head(T().introK, T().introT, T().introX);
  },
  city() {
    const opts = CITIES.map((c) => ({ id: c.id, label: cityLabel(c.name, lang) }))
      .sort((a, b) => a.label.localeCompare(b.label, lang))
      .map((c) => `<option value="${c.id}"${c.id === tour.city ? ' selected' : ''}>${c.label}</option>`)
      .join('');
    return (
      head(T().cityK, T().cityT, T().cityX) +
      `<label class="tour-field"><span>${T().cityLabel}</span><select class="tour-select" id="citySelect"><option value="" disabled${tour.city ? '' : ' selected'}>${T().cityPick}</option>${opts}</select></label>` +
      (tour.loading ? `<p class="tour-loading">${T().loading}</p>` : '') +
      (tour.error ? `<p class="tour-error">${T().loadErr}</p>` : '')
    );
  },
  bills() {
    const x = T(), n = tour.months.length;
    const boxes = tour.months.map(
      (m) => `<label class="tour-field bill-box"><span>${monthLabel(m, lang)}</span><input class="tour-input" type="number" inputmode="numeric" min="1" max="${MAX_BILL}" step="1" placeholder="—" data-bill="${m}" value="${tour.bills[m] ?? ''}" aria-label="${monthLabel(m, lang)} – ${x.sar}" /><em>${x.sar}</em></label>`,
    ).join('');
    const tools =
      `<div class="bill-tools"><button type="button" class="bill-add" id="addMonth"${n >= 12 ? ' hidden' : ''}>${x.addMonth}</button>` +
      `<button type="button" class="bill-remove" id="removeMonth"${n <= MIN_BILLS ? ' hidden' : ''}>${x.removeMonth}</button>` +
      `<span class="bill-count">${x.countNote(n)}</span></div>`;
    return (
      head(x.billsK, x.billsT, x.billsX) + `<div class="bill-row">${boxes}</div>${tools}` +
      `<div id="yearBox"></div><p class="tour-hint" id="billWhere">${x.where}</p>`
    );
  },
  roof() {
    if (!tour.result) return head(T().roofK, T().roofT) + `<p class="tour-loading">${T().working}</p>`;
    const r = tour.result, n = panelCount(), shown = scene.placePanels(n, r.tilt, r.azimuth);
    scene.tag('panels', T().panelsTag(n));
    const chips = ['budget', 'balanced', 'max']
      .map((g) => `<button type="button" class="goal-chip${tour.goal === g ? ' active' : ''}" data-goal="${g}">${T()[g]}<small>${T()[g + 'S']}</small></button>`)
      .join('');
    return (
      head(T().roofK, T().roofT, T().roofX(n, r.size.toFixed(1), direction(r.azimuth), Math.round(r.tilt))) +
      `<p class="step-text"><strong>${T().goalQ}</strong></p><div class="goal-chips">${chips}</div>` +
      (shown < n ? `<p class="tour-note">${T().drawNote(shown)}</p>` : '')
    );
  },
  sun() {
    const c = tour.result.current, demand = c.self + c.imp, pct = demand > 0 ? Math.round((100 * c.self) / demand) : 0;
    scene.tag('sun', T().sunTag, 'sun');
    scene.tag('grid', T().gridTag, 'grid');
    return (
      head(T().sunK, T().sunT, T().sunX(fmt(c.gen))) +
      `<div class="big-figure"><small>${T().covered}</small><strong>${pct}%</strong>` +
      `<div class="bar-split"><i class="b-sun" id="barSun"></i><i class="b-grid" id="barGrid"></i></div>` +
      `<div class="legend"><span>☀ ${T().solarPart}</span><span>${T().gridPart}</span></div></div>`
    );
  },
  result() {
    const r = tour.result, c = r.current, x = T();
    const payback = r.payback === null ? x.notReached : `${r.payback.toFixed(1)} ${x.years}`;
    const verdict = r.npv > 0 && r.payback !== null ? x.good(r.payback.toFixed(1)) : x.bad;
    return (
      head(x.resK, x.resT) +
      `<div class="result-grid">` +
      `<div class="result-card hero"><small>${x.profit}</small><strong>${fmt(r.npv)} ${x.sar}</strong></div>` +
      `<div class="result-card"><small>${x.pay}</small><strong>${fmt(r.capex)} ${x.sar}</strong></div>` +
      `<div class="result-card"><small>${x.save}</small><strong>${fmt(r.annualSaved)} ${x.sar}</strong></div>` +
      `<div class="result-card"><small>${x.back_}</small><strong>${payback}</strong></div>` +
      `<div class="result-card"><small>${x.monthly}</small><strong>${fmt(Math.max(0, c.annualAfter) / 12)} ${x.sar}</strong><em>${x.instead(fmt(c.annualBefore / 12))}</em></div>` +
      `</div><p class="result-verdict">${verdict}</p>` +
      `<div class="result-links"><a class="r-whatsapp" id="shareBtn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText())}">${x.share}</a>` +
      `<button type="button" class="r-charts" id="openCharts">📊 ${x.charts}</button>` +
      `<a class="r-details" href="${detailsLink()}">${x.details}</a></div><p class="tour-note">${x.note}</p>`
    );
  },
};

function shareText() {
  const r = tour.result, x = T(), city = CITIES.find((c) => c.id === tour.city);
  const payback = r.payback === null ? x.notReached : `${r.payback.toFixed(1)} ${x.years}`;
  return [
    x.shareTitle, `${x.cityLabel}: ${cityLabel(city.name, lang)}`, `${x.pay}: ${fmt(r.capex)} ${x.sar}`,
    `${x.save}: ${fmt(r.annualSaved)} ${x.sar}`, `${x.back_}: ${payback}`, `${x.profit}: ${fmt(r.npv)} ${x.sar}`,
    new URL('tour.html', location.href).href,
  ].join('\n');
}
/** Open the normal layout with the same city and the full year of bills (entered + estimated). */
function detailsLink() {
  const bills = tour.year.monthly.map((k) => Math.round(paidBill(k)));
  return `index.html?city=${encodeURIComponent(tour.city)}&bills=${bills.join(',')}&goal=${tour.goal}`;
}

// ─── Rendering & navigation ───────────────────────────────────────────────────

function updateYearBox() {
  const box = $('yearBox');
  if (!box) return;
  if (!billsValid() || !tour.weather) {
    box.innerHTML = '';
    $('billWhere').hidden = false;
    scene.tag('meter', null);
    return;
  }
  tour.year = yearOfUse();
  const paid = tour.year.monthly.reduce((s, k) => s + paidBill(k), 0);
  const n = tour.months.length, hint = n >= 12 ? T().yearHintAll : T().yearHint(n);
  box.innerHTML = `<div class="big-figure"><small>${T().yearBill}</small><strong>${fmt(paid)} ${T().sar}</strong></div><p class="tour-hint">${hint}</p>`;
  $('billWhere').hidden = true;
  scene.tag('meter', T().meter(fmt(paid)));
}

function canGoNext() {
  const name = STEPS[step];
  if (name === 'city') return !!tour.city && tour.weatherFor === tour.city;
  if (name === 'bills') return billsValid() && !!tour.weather;
  if (name === 'roof') return !!tour.result;
  return true;
}

function render() {
  const name = STEPS[step], x = T();
  for (const id of ['house', 'meter', 'panels', 'sun', 'grid']) scene.tag(id, null);
  $('stepBody').innerHTML = VIEW[name]();
  $('progress').innerHTML = STEPS.map((_, i) => `<li class="${i < step ? 'done' : i === step ? 'now' : ''}"></li>`).join('');
  const next = $('nextBtn'), back = $('backBtn');
  back.textContent = x.back;
  back.hidden = step === 0;
  next.textContent = name === 'intro' ? x.start : name === 'sun' ? x.seeResult : name === 'result' ? x.again : x.next;
  next.disabled = !canGoNext();
  if (name === 'bills') updateYearBox();
  if (name === 'sun') {
    const c = tour.result.current, demand = c.self + c.imp, pct = demand > 0 ? (100 * c.self) / demand : 0;
    requestAnimationFrame(() => {
      $('barSun').style.width = pct + '%';
      $('barGrid').style.width = 100 - pct + '%';
    });
  }
  bindStep(name);
}

function bindStep(name) {
  if (name === 'city') {
    $('citySelect').addEventListener('change', (e) => {
      tour.city = e.target.value;
      tour.design = tour.result = null;
      loadWeather();
      render();
    });
  }
  if (name === 'bills') {
    for (const input of document.querySelectorAll('[data-bill]')) {
      input.addEventListener('input', () => {
        tour.bills[Number(input.dataset.bill)] = input.value.trim();
        tour.design = tour.result = null;
        $('nextBtn').disabled = !canGoNext();
        updateYearBox();
      });
    }
    // Add the month before the oldest one (up to 12), or drop the oldest added month.
    $('addMonth').addEventListener('click', () => {
      if (tour.months.length >= 12) return;
      const m = (tour.months[0] + 11) % 12;
      tour.months.unshift(m);
      tour.design = tour.result = null;
      render();
      document.querySelector(`[data-bill="${m}"]`)?.focus();
    });
    $('removeMonth').addEventListener('click', () => {
      if (tour.months.length <= MIN_BILLS) return;
      delete tour.bills[tour.months.shift()];
      tour.design = tour.result = null;
      render();
    });
  }
  if (name === 'result') $('openCharts').addEventListener('click', openCharts);
  if (name === 'roof') {
    for (const chip of document.querySelectorAll('[data-goal]')) {
      chip.addEventListener('click', () => {
        tour.goal = chip.dataset.goal;
        applyGoal();
        render();
      });
    }
  }
}

function go(n) {
  step = Math.max(0, Math.min(STEPS.length - 1, n));
  const name = STEPS[step];
  scene.view(name);
  scene.sunDay(name === 'sun');
  if (name !== 'roof' && name !== 'sun' && name !== 'result') scene.placePanels(0, 0, 0);
  if (name === 'roof' && !tour.result) {
    render();
    // Let the "working" message paint before the optimiser runs (~0.5 s).
    setTimeout(() => {
      runDesign();
      render();
    }, 60);
    return;
  }
  if ((name === 'sun' || name === 'result') && tour.result) {
    const r = tour.result;
    scene.placePanels(panelCount(), r.tilt, r.azimuth);
  }
  render();
}

// ─── All charts ───────────────────────────────────────────────────────────────

let chartsApi = null, chartsOpener = null;
function openCharts() {
  const view = $('chartsView');
  chartsOpener = document.activeElement;
  view.hidden = false; // visible first: the charts size themselves to the screen
  chartsApi = showCharts($('chartsBody'), tour.result, { lang, estimated: tour.year.estimated });
  $('chartsTitle').textContent = chartsApi.text.title;
  $('chartsTable').textContent = chartsApi.text.table;
  $('chartsClose').textContent = chartsApi.text.close;
  view.hidden = false;
  $('chartsBody').scrollTop = 0;
  $('chartsClose').focus();
}
function closeCharts() {
  $('chartsView').hidden = true;
  chartsOpener?.focus?.();
}

// ─── Language ─────────────────────────────────────────────────────────────────

function setLanguage(l) {
  lang = l === 'en' ? 'en' : 'ar';
  try { localStorage.setItem('roofwise-language', lang); } catch {}
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = T().title;
  $('normalLink').textContent = T().normal;
  $('langAr').classList.toggle('active', lang === 'ar');
  $('langEn').classList.toggle('active', lang === 'en');
  scene.resize();
  render();
  if (!$('chartsView').hidden) openCharts();
}
function savedLanguage() {
  try {
    const s = localStorage.getItem('roofwise-language');
    if (s === 'ar' || s === 'en') return s;
  } catch {}
  return navigator.language?.startsWith('en') ? 'en' : 'ar';
}

// ─── Start-up ─────────────────────────────────────────────────────────────────

scene = createTourScene($('scene'), $('tags'));
$('nextBtn').addEventListener('click', () => (STEPS[step] === 'result' ? go(0) : go(step + 1)));
$('backBtn').addEventListener('click', () => go(step - 1));
$('langAr').addEventListener('click', () => setLanguage('ar'));
$('langEn').addEventListener('click', () => setLanguage('en'));
$('chartsClose').addEventListener('click', closeCharts);
$('chartsTable').addEventListener('click', () => ($('chartsTable').textContent = chartsApi.toggleTable()));
addEventListener('keydown', (e) => e.key === 'Escape' && !$('chartsView').hidden && closeCharts());
// Redraw the charts at the new width when the window is resized (e.g. phone rotated).
let chartsWidth = 0;
addEventListener('resize', () => {
  if ($('chartsView').hidden || Math.abs(innerWidth - chartsWidth) < 40) return;
  chartsWidth = innerWidth;
  openCharts();
});
lang = savedLanguage();
setLanguage(lang);
go(0);
