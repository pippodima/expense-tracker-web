/* The interface language: English, or Italian from js/i18n-it.js.

     tr('Move {n} to {name}', { n: 3, name })    one text, with named params
     trn(n, '{n} day', '{n} days', { … })        singular or plural; {n} is filled in

   The English text is the key, so an entry missing from the Italian list simply shows
   in English. Keep whole sentences together, with params for the moving parts: Italian
   puts them in another order. Where one English word needs two Italian ones, add a
   context after a bar: tr('None|group'). English never shows it.

   Only translate while drawing, never in a top-level constant: those are read before
   boot() knows the language. Categories, accounts and notes are the user's own words and
   are never translated, and neither are stored values or import ids.

   It's tr() and not t() because `t` is a transaction almost everywhere in js/app/. */
'use strict';

const I18N = {
  lang: 'en',                // the language on screen: 'en' | 'it'
  IT: {},                    // English → Italian, filled by js/i18n-it.js

  /** choice: 'en', 'it', or anything else for Automatic (the phone's language). */
  use(choice) {
    const phone = String((typeof navigator !== 'undefined' && navigator.language) || '');
    I18N.lang = choice === 'en' || choice === 'it' ? choice
      : /^it\b/i.test(phone) ? 'it' : 'en';
  },

  text(en) {
    if (I18N.lang === 'it' && Object.prototype.hasOwnProperty.call(I18N.IT, en)) return I18N.IT[en];
    const bar = en.indexOf('|');
    return bar < 0 ? en : en.slice(0, bar);
  }
};

function tr(en, params) {
  const s = I18N.text(en);
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (all, k) => (params[k] === undefined ? all : String(params[k])));
}

function trn(n, one, many, params) {
  return tr(n === 1 ? one : many, Object.assign({ n }, params));
}

/** Switch the page to a language: <html lang>, the texts written in index.html, and the
    name and manifest an install would use. The views are redrawn by the caller. */
function applyLanguage(choice) {
  I18N.use(choice);
  document.documentElement.lang = I18N.lang;
  document.title = tr('Expense Tracker');
  document.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = tr(n.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach((n) =>
    n.setAttribute('aria-label', tr(n.dataset.i18nLabel)));
  const name = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (name) name.content = tr('Expenses|app name');
  const manifest = document.querySelector('link[rel="manifest"]');
  const file = I18N.lang === 'it' ? 'manifest.it.webmanifest' : 'manifest.webmanifest';
  if (manifest && manifest.getAttribute('href') !== file) manifest.setAttribute('href', file);
}
