/* Categories and rules: lookup helpers, the category picker, and the category / rule edit sheets. */
'use strict';

/* ---- The two categories the app itself uses ----
   Imported rows with no match wait in "Uncategorized", and "Other" takes what a deleted
   category leaves behind. They're found by `role`, saved on the category, never by name:
   the name is yours to change, and depends on the language it was made in. */

const roleCat = (role) => DB.state.categories.find((c) => c.role === role) || null;
const uncategorizedCat = () => roleCat('uncategorized');

/** The role a name stands for, in either language: for files and older backups, which
    only carry names. */
const BUILTIN_NAMES = {
  uncategorized: ['uncategorized', 'senza categoria'],
  other: ['other', 'altro']
};
const builtinRole = (name) => {
  const k = String(name || '').trim().toLowerCase();
  return Object.keys(BUILTIN_NAMES).find((r) => BUILTIN_NAMES[r].includes(k)) || null;
};

/** Data from before roles existed: mark the categories that had them by name. Once a
    role is taken, a second category with that name is just a category. */
async function tagBuiltinCategories() {
  const tagged = [];
  for (const role of Object.keys(BUILTIN_NAMES)) {
    if (roleCat(role)) continue;
    const c = DB.state.categories.find((x) => !x.role && builtinRole(x.name) === role);
    if (c) tagged.push({ ...c, role });
  }
  if (tagged.length) await DB.bulkPut('categories', tagged);
}

/** Where imported rows wait for a category; made the first time one is needed. */
async function ensureUncategorized() {
  await tagBuiltinCategories();
  return uncategorizedCat() || DB.put('categories',
    { id: null, name: tr('Uncategorized'), icon: '❓', color: 'blue', role: 'uncategorized' });
}

/** Category order for pickers: the last few you chose, then the most used.
    Keeps today's context at your fingertips without reshuffling constantly. */
function orderedCategories() {
  const recent = DB.state.meta.recentCategories || [];
  const counts = new Map();
  DB.state.transactions.forEach((t) => {
    if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);
  });
  const rest = DB.state.categories
    .filter((c) => !recent.includes(c.id))
    .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0));
  const head = recent.map((id) => DB.state.categories.find((c) => c.id === id)).filter(Boolean);
  return [...head, ...rest];
}

/** The full catalogue, searchable — for whoever outgrew the chips.
    Matching runs through catKey, so accents and case don't matter. */
function openCategoryPickSheet(currentId, onPick) {
  openSheet(tr('Pick a category'), (body, api) => {
    const input = el('input', { class: 'searchbox', type: 'search',
      placeholder: tr('Search categories…'), autocomplete: 'off' });
    const grid = el('div', { class: 'cat-grid' });
    const none = el('p', { class: 'muted', text: tr('No category matches') });
    const draw = () => {
      grid.innerHTML = '';
      const q = catKey(input.value);
      // Search finds a category by its group too: "casa" lists everything in Casa
      orderedCategories()
        .filter((c) => !q || catKey(c.name).includes(q) ||
          (groupOf(c) && catKey(groupOf(c).name).includes(q)))
        .forEach((c) => grid.append(el('button', {
          class: 'cat-cell' + (c.id === currentId ? ' selected' : ''),
          onclick: () => { api.close(); onPick(c); }
        }, [
          el('span', { class: 'cat-cell-icon', text: c.icon,
            style: 'background:' + U.tintOf(c.color) }),
          el('span', { class: 'cat-cell-main' }, [
            el('span', { class: 'cat-cell-name', text: c.name }),
            groupOf(c) ? el('span', { class: 'cat-cell-count', text: groupOf(c).name }) : null
          ])
        ])));
      none.hidden = grid.children.length > 0;
    };
    input.addEventListener('input', draw);
    body.append(el('div', { class: 'field' }, [input]), grid, none);
    draw();
  }, { tall: true });
}

async function rememberCategoryPick(catId) {
  const prev = (DB.state.meta.recentCategories || []).filter((id) => id !== catId);
  await DB.setMeta('recentCategories', [catId, ...prev].slice(0, 4));
}

/** A palette color's name, read out by screen readers. */
const colorName = (key) => ({ blue: tr('blue'), green: tr('green'), magenta: tr('magenta'),
  yellow: tr('yellow'), aqua: tr('aqua'), orange: tr('orange'), violet: tr('violet'),
  red: tr('red') }[key] || key);

function openCategorySheet(existing) {
  const draft = existing ? { ...existing } :
    { id: null, name: '', icon: '🛒', color: 'blue' };
  openSheet(existing ? tr('Edit category') : tr('New category'), (body, api) => {
    const name = el('input', { type: 'text', placeholder: tr('e.g. Groceries'), value: draft.name });

    const emojiGrid = emojiPicker(draft.icon, EMOJI, (e) => { draft.icon = e; });

    const swatches = el('div', { class: 'swatches' });
    const drawSwatches = () => {
      swatches.innerHTML = '';
      U.PALETTE_ORDER.forEach((key) => swatches.append(el('button', {
        class: 'swatch' + (draft.color === key ? ' active' : ''),
        style: 'background:' + U.colorOf(key), 'aria-label': colorName(key),
        onclick: () => { draft.color = key; drawSwatches(); }
      })));
    };
    drawSwatches();

    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('Name') }), name]),
      el('div', { class: 'field' }, [el('label', { text: tr('Icon') }), emojiGrid]),
      el('div', { class: 'field' }, [el('label', { text: tr('Color') }), swatches]),
      groupPickField(draft),     // only once a group exists (groups.js)
      el('button', {
        class: 'btn block primary', text: existing ? tr('Save changes') : tr('Add category'),
        onclick: async () => {
          if (!name.value.trim()) return toast(tr('Enter a name'));
          draft.name = name.value.trim();
          await DB.put('categories', draft);
          api.close(); render();
        }
      })
    );
    if (existing) {
      const used = DB.state.transactions.filter((t) => t.categoryId === existing.id);
      body.append(
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn block danger', text: tr('Delete category'),
          onclick: async () => {
            if (DB.state.categories.length <= 1) return toast(tr('Keep at least one category'));
            const other = roleCat('other');
            const fallback = other && other.id !== existing.id ? other
              : DB.state.categories.find((c) => c.id !== existing.id);
            const msg = used.length > 0
              ? trn(used.length,
                'Delete "{name}"? Its {n} transaction will move to "{other}".',
                'Delete "{name}"? Its {n} transactions will move to "{other}".',
                { name: existing.name, other: fallback.name })
              : tr('Delete "{name}"?', { name: existing.name });
            if (!(await confirmSheet(msg, tr('Delete'), true))) return;
            if (used.length) {
              await DB.bulkPut('transactions',
                used.map((t) => ({ ...t, categoryId: fallback.id })));
            }
            await DB.bulkDel('rules',
              DB.state.rules.filter((rl) => rl.categoryId === existing.id).map((rl) => rl.id));
            await DB.del('categories', existing.id);
            api.close(); render();
          }
        })
      );
    }
  });
}

function openRuleSheet(existing) {
  const draft = existing ? { ...existing } :
    { id: null, keyword: '', categoryId: DB.state.categories[0] ? DB.state.categories[0].id : '' };
  openSheet(existing ? tr('Edit rule') : tr('New rule'), (body, api) => {
    const kw = el('input', {
      type: 'text', placeholder: tr('e.g. ESSELUNGA'), value: draft.keyword,
      autocapitalize: 'characters'
    });
    const rx = el('input', { type: 'checkbox' });
    rx.checked = !!draft.regex;
    const cat = el('select', {}, DB.state.categories.map((c) =>
      el('option', { value: c.id, text: c.icon + ' ' + c.name })));
    if (draft.categoryId) cat.value = draft.categoryId;
    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('If the note contains…') }), kw]),
      el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:14px' },
        [rx, el('span', { text: tr('Treat as regular expression (e.g. ^POS.*MILANO)') })]),
      el('div', { class: 'field' }, [el('label', { text: tr('Suggest category') }), cat]),
      el('button', {
        class: 'btn block primary', text: existing ? tr('Save changes') : tr('Add rule'),
        onclick: async () => {
          if (!kw.value.trim()) return toast(tr('Enter a keyword'));
          if (rx.checked) {
            try { new RegExp(kw.value.trim()); } catch { return toast(tr('Invalid regular expression')); }
          }
          draft.keyword = kw.value.trim();
          draft.regex = rx.checked || undefined;
          draft.categoryId = cat.value;
          await DB.put('rules', draft);
          api.close();
          await offerApplyRuleToPast(draft);
          render();
        }
      })
    );
    if (existing) {
      body.append(
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn block danger', text: tr('Delete rule'),
          onclick: async () => {
            await DB.del('rules', existing.id);
            api.close(); render();
          }
        })
      );
    }
  });
}
