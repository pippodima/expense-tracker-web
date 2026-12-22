/* Category groups, strictly opt-in: Casa › Condominio, Trasporti › Autostrada.

   A group is a named bucket of categories, nothing more. Transactions still point
   at a category, budgets and limits stay per category, and the quick chips in the
   add sheet don't change. Groups only add a level for *reading*: Settings lists
   categories by group, the full picker names each one's group, and Stats can
   total by group.

     meta.categoryGroups = [{ id, name, icon, color }]   (array order = display order)
     category.groupId    = a group's id, or absent

   With no group in use, hasGroups() is false and every view renders exactly as it
   did before groups existed. See docs/design/annual-overview.md §3. */
'use strict';

const categoryGroups = () => DB.state.meta.categoryGroups || [];

function groupById(id) {
  return id ? categoryGroups().find((g) => g.id === id) || null : null;
}

/** The group a category belongs to, if that group still exists. */
const groupOf = (cat) => (cat ? groupById(cat.groupId) : null);

/** Groups are in use: at least one exists and holds a category. Views that offer a
    group level check this, so nobody who never made a group sees anything new. */
function hasGroups() {
  return categoryGroups().length > 0 && DB.state.categories.some((c) => groupOf(c));
}

/** Categories split by group, in group order; ungrouped ones last (group: null).
    Empty groups are left out unless `withEmpty`. */
function groupSections(cats, withEmpty) {
  const out = categoryGroups().map((g) => ({ group: g, cats: [] }));
  const byId = new Map(out.map((s) => [s.group.id, s]));
  const loose = { group: null, cats: [] };
  for (const c of cats) {
    const s = c.groupId && byId.get(c.groupId);
    (s || loose).cats.push(c);
  }
  return out.filter((s) => withEmpty || s.cats.length).concat(loose.cats.length ? [loose] : []);
}

/** Groups and the categories in them, managed from Settings → Categories. */
function openGroupsSheet() {
  openSheet(tr('Category groups'), (body, api) => {
    const list = el('div');
    const draw = () => {
      list.innerHTML = '';
      const groups = categoryGroups();
      if (!groups.length) {
        list.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
          tr('Optional. A group gathers categories under one heading, like Casa for Affitto, ' +
          'Condominio and Bollette. Stats can then total by group. Nothing else changes: ' +
          'you still pick a category when adding, and limits stay per category.') }));
      }
      groups.forEach((g, i) => {
        const n = DB.state.categories.filter((c) => c.groupId === g.id).length;
        const move = async (d) => {
          const next = [...groups];
          [next[i], next[i + d]] = [next[i + d], next[i]];
          await DB.setMeta('categoryGroups', next);
          draw(); render();
        };
        list.append(el('div', { class: 'group-row' }, [
          el('button', { class: 'group-row-main', onclick: () => openGroupSheet(g, draw) }, [
            el('span', { class: 'cat-cell-icon', text: g.icon,
              style: 'background:' + U.tintOf(g.color) }),
            el('span', { class: 'cat-cell-main' }, [
              el('span', { class: 'cat-cell-name', text: g.name }),
              el('span', { class: 'cat-cell-count', text: trn(n, '{n} category', '{n} categories') })
            ])
          ]),
          el('button', { class: 'btn small ghost', text: '↑', 'aria-label': tr('Move up'),
            onclick: () => i > 0 && move(-1) }),
          el('button', { class: 'btn small ghost', text: '↓', 'aria-label': tr('Move down'),
            onclick: () => i < groups.length - 1 && move(1) })
        ]));
      });
    };
    draw();
    body.append(list, el('div', { class: 'spacer' }),
      el('button', { class: 'btn block', text: tr('+ New group'),
        onclick: () => openGroupSheet(null, draw) }));
  }, { tall: true });
}

/** One group: name, icon, color, and which categories it holds. Membership is
    edited here too, because that's where you think "Casa is these five". */
function openGroupSheet(existing, onDone) {
  const draft = existing ? { ...existing } : { id: null, name: '', icon: '📁', color: 'blue' };
  openSheet(existing ? tr('Edit group') : tr('New group'), (body, api) => {
    const name = el('input', { type: 'text', placeholder: tr('e.g. Casa'), value: draft.name });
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

    // Which categories belong here. One belonging to another group says so, and
    // ticking it moves it: a category sits in at most one group.
    const members = new Set(DB.state.categories
      .filter((c) => existing && c.groupId === existing.id).map((c) => c.id));
    const checks = el('div');
    [...DB.state.categories].sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = members.has(c.id);
      cb.addEventListener('change', () => { if (cb.checked) members.add(c.id); else members.delete(c.id); });
      const other = groupOf(c);
      checks.append(el('label', { class: 'switch-row' }, [
        el('span', { class: 'cat-cell-icon', text: c.icon, style: 'background:' + U.tintOf(c.color) }),
        el('span', { class: 's-main' }, [
          el('span', { text: c.name }),
          other && (!existing || other.id !== existing.id)
            ? el('span', { class: 'muted', style: 'font-size:0.75rem', text: '  ' + tr('· in {group}', { group: other.name }) })
            : null
        ]),
        cb
      ]));
    });

    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('Name') }), name]),
      el('div', { class: 'field' }, [el('label', { text: tr('Icon') }), emojiGrid]),
      el('div', { class: 'field' }, [el('label', { text: tr('Color') }), swatches]),
      el('div', { class: 'field' }, [el('label', { text: tr('Categories in this group') }), checks]),
      el('button', {
        class: 'btn block primary', text: existing ? tr('Save changes') : tr('Add group'),
        onclick: async () => {
          const nm = name.value.trim();
          if (!nm) return toast(tr('Enter a name'));
          const clash = categoryGroups().find((g) => g.id !== draft.id &&
            g.name.toLowerCase() === nm.toLowerCase());
          if (clash) return toast(tr('There is already a group called {name}', { name: clash.name }));
          draft.name = nm;
          if (!draft.id) draft.id = U.uid();
          const groups = categoryGroups();
          await DB.setMeta('categoryGroups', existing
            ? groups.map((g) => (g.id === draft.id ? draft : g))
            : [...groups, draft]);
          const changed = DB.state.categories.filter((c) =>
            members.has(c.id) ? c.groupId !== draft.id : c.groupId === draft.id
          ).map((c) => {
            const o = { ...c };
            if (members.has(c.id)) o.groupId = draft.id; else delete o.groupId;
            return o;
          });
          if (changed.length) await DB.bulkPut('categories', changed);
          api.close(); toast(existing ? tr('Group saved') : tr('Group added'));
          if (onDone) onDone();
          render();
        }
      })
    );

    if (existing) {
      body.append(el('div', { class: 'spacer' }), el('button', {
        class: 'btn block danger', text: tr('Delete group'),
        onclick: async () => {
          const inside = DB.state.categories.filter((c) => c.groupId === existing.id);
          const msg = inside.length
            ? trn(inside.length, 'Delete "{name}"? Its {n} category stays, just ungrouped.',
              'Delete "{name}"? Its {n} categories stay, just ungrouped.', { name: existing.name })
            : tr('Delete "{name}"?', { name: existing.name });
          if (!(await confirmSheet(msg, tr('Delete'), true))) return;
          await DB.setMeta('categoryGroups', categoryGroups().filter((g) => g.id !== existing.id));
          if (inside.length) {
            await DB.bulkPut('categories', inside.map((c) => {
              const o = { ...c }; delete o.groupId; return o;
            }));
          }
          api.close(); toast(tr('Group deleted'));
          if (onDone) onDone();
          render();
        }
      }));
    }
  }, { tall: true });
}

/** Group chips for the category sheet. Shown only once a group exists. */
function groupPickField(draft) {
  const groups = categoryGroups();
  if (!groups.length) return null;
  const chips = el('div', { class: 'chips wrap' });
  const draw = () => {
    chips.innerHTML = '';
    chips.append(el('button', { class: 'chip' + (!groupById(draft.groupId) ? ' active' : ''),
      text: tr('None|group'), onclick: () => { delete draft.groupId; draw(); } }));
    groups.forEach((g) => chips.append(el('button', {
      class: 'chip' + (draft.groupId === g.id ? ' active' : ''), text: g.icon + ' ' + g.name,
      onclick: () => { draft.groupId = g.id; draw(); }
    })));
  };
  draw();
  return el('div', { class: 'field' }, [el('label', { text: tr('Group') }), chips]);
}
