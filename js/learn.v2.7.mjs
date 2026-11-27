/**
 * Roofwise — "How it works" page controller (v2.7)
 *
 * Small script for learn.html: language toggle (shares the saved choice with the
 * calculator page) and the footer year. No calculations run on this page.
 */

// ─── Imports ──────────────────────────────────────────────────────────────────
import { translate, installTranslations, applyTranslations } from './i18n.v2.7.mjs';

const $ = (id) => document.getElementById(id);
const PAGE_TITLE = 'Roofwise | How rooftop solar works';

// ─── Language ─────────────────────────────────────────────────────────────────

/** Saved language choice, otherwise the browser's language, otherwise English. */
function browserLanguage() {
  try {
    const saved = localStorage.getItem('roofwise-language');
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {}
  return navigator.language?.startsWith('ar') ? 'ar' : 'en';
}

/** Apply a language to the page and remember it for the calculator page too. */
function setLanguage(lang) {
  const current = lang === 'ar' ? 'ar' : 'en';
  try { localStorage.setItem('roofwise-language', current); } catch {}
  applyTranslations(current);
  document.title = translate(PAGE_TITLE, current);
  for (const k of ['en', 'ar']) {
    const b = $('lang' + (k === 'en' ? 'En' : 'Ar'));
    b?.classList.toggle('active', current === k);
    b?.setAttribute('aria-pressed', String(current === k));
  }
}

// ─── Start-up ─────────────────────────────────────────────────────────────────

installTranslations();
setLanguage(browserLanguage());
$('langEn').addEventListener('click', () => setLanguage('en'));
$('langAr').addEventListener('click', () => setLanguage('ar'));
$('copyrightYear').textContent = new Date().getFullYear();