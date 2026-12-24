/* Boot: load data, wire global events, register the service worker. Load this file last. */
'use strict';

/* ======================= Boot ======================= */

async function boot() {
  try {
    await start();
  } catch (e) {
    console.error(e);
    bootFailed();
  }
  watchForUpdates();       // also when it failed: the next version may be the cure
}

/** Better than a blank page, which looks like everything is gone. */
function bootFailed() {
  const page = $('#view-dashboard');
  page.innerHTML = '';
  page.append(el('div', { class: 'empty' }, [
    el('span', { class: 'big', text: '⚠️' }),
    el('p', { style: 'margin-bottom:14px;line-height:1.5',
      text: tr('The app couldn’t open your data. Nothing has been deleted.') }),
    el('button', { class: 'btn primary', text: tr('Try again'), onclick: () => location.reload() })
  ]));
}

/** A write that didn't reach the disk (DB.onFail). The sheet that asked for it stays open,
    because the error also stops its handler. An action of several steps may have saved the
    first ones, so the message only speaks of this one. */
function saveFailed(e) {
  if (DB.connectionLost(e)) {
    U.toastAction(tr('Not saved: the connection to your data was lost.'), tr('Reload'),
      () => location.reload(), 20000);
  } else {
    toast(tr('Not saved: this phone may be out of space.'), 6000);
  }
}

async function start() {
  DB.onFail = saveFailed;
  applyLanguage();                    // the phone's language, so a new install starts in it
  await DB.init();
  applyLanguage(DB.state.meta.language);
  await repairAfterwards();  // heal any raw/mis-imported records before first render
  focusLatestData();   // don't open onto an empty current month when data is elsewhere

  // Autosave: snapshot after changes and whenever the app is backgrounded/closed.
  await restoreFileHandle();
  DB.onWrite = scheduleAutosave;
  applyPrivacy();
  initPrivacyPeek();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      runAutosave('hidden');
      // Re-hide amounts when the app goes to the background, if asked to
      if (privacyCfg().auto && !privacyCfg().on) setPrivacy({ on: true }).then(render);
    }
  });
  window.addEventListener('pagehide', () => { runAutosave('close'); });
  $$('.tabbar [data-tab]').forEach((b) =>
    b.addEventListener('click', () => show(b.dataset.tab)));
  $('#fab').addEventListener('click', () => openTxSheet(null));
  // Re-render charts when the system theme flips
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => render());
  }
  show('dashboard');

  // Deep link: ?action=add opens straight into a new transaction (used by the
  // Home/Lock Screen Shortcut). Clear the param so a refresh doesn't re-open it.
  const launched = handleLaunchAction();
  if (!launched) maybeRemindBackup();
  document.addEventListener('keydown', escCloses);
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (refreshToday()) render();      // a new day started while suspended
      if (!handleLaunchAction()) maybeRemindBackup();
    }
  });
}

function watchForUpdates() {
  if (!('serviceWorker' in navigator) ||
      !(location.protocol === 'https:' || location.hostname === 'localhost' ||
        location.hostname === '127.0.0.1')) return;
  const sw = navigator.serviceWorker;
  let installed = !!sw.controller;       // false the very first time: nothing to update from
  let reloading = false;
  /* When a new worker takes over, reload once so the running page isn't half old code
     and half new. */
  sw.addEventListener('controllerchange', () => {
    if (!installed) { installed = true; return; }
    if (reloading) return;
    reloading = true;
    whenIdle(() => location.reload());
  });
  sw.register('./sw.js').then((reg) => {
    /* An installed PWA can stay resident for days, so registration alone never
       notices a new release. Re-check whenever the app comes back to the front. */
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('SW registration failed:', e));
}

/** Run `fn` when reloading the page would take nothing away: no sheet open, no Undo on
    screen, no field you're typing in, and no write in the last two seconds (an import is
    many, one after the other). */
function whenIdle(fn) {
  const busy = openSheets.size || $('#toast-action') || typingIn(document.body) || DB.quietFor() < 2000;
  if (busy) setTimeout(() => whenIdle(fn), 1000); else fn();
}

function handleLaunchAction() {
  const params = new URLSearchParams(location.search);
  if (params.get('action') === 'add') {
    history.replaceState(null, '', location.pathname);
    if (!document.querySelector('.sheet')) setTimeout(() => openTxSheet(null), 250);
    return true;
  }
  return false;
}

document.addEventListener('DOMContentLoaded', boot);
