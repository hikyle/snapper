const $ = id => document.getElementById(id);
let confirming = false;

const catKey = text => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const cleanTag = v => {
  const tag = v.trim().replace(/^#/, '').toLowerCase();
  return /^[\p{L}\p{M}\p{N}]+$/u.test(tag) ? tag : null;
};
const cleanCategory = v => (catKey(v) && v.length <= 100 ? v.trim() : null);

async function renderChips(key, box) {
  const list = (await chrome.storage.local.get({ [key]: [] }))[key];
  $(box).replaceChildren(...list.map(value => {
    const btn = document.createElement('button');
    btn.textContent = `${value} ✕`;
    btn.setAttribute('aria-label', `Show ${value} again`);
    btn.title = 'Show again';
    btn.onclick = async () => {
      const now = (await chrome.storage.local.get({ [key]: [] }))[key];
      await chrome.storage.local.set({ [key]: now.filter(v => v !== value) });
    };
    return btn;
  }));
}
const renderFilters = () => { renderChips('hiddenTags', 'tags'); renderChips('hiddenCategories', 'categories'); };

function bindFilter(form, input, key, clean) {
  $(form).onsubmit = async e => {
    e.preventDefault();
    const value = clean($(input).value);
    if (!value) return $(input).select();
    const list = (await chrome.storage.local.get({ [key]: [] }))[key];
    if (!list.some(v => catKey(v) === catKey(value))) await chrome.storage.local.set({ [key]: [...list, value] });
    $(input).value = '';
  };
}
bindFilter('addTag', 'tag', 'hiddenTags', cleanTag);
bindFilter('addCategory', 'category', 'hiddenCategories', cleanCategory);

async function render() {
  const { hidden, snapMode } = await chrome.storage.local.get({ hidden: {}, snapMode: false });
  $('mode').textContent = snapMode ? 'Stop snapping' : 'Start snapping';
  $('mode').setAttribute('aria-pressed', snapMode);
  const all = Object.entries(hidden).sort((a, b) => b[1].hiddenAt - a[1].hiddenAt);
  const q = $('search').value.toLowerCase();
  const shown = all.filter(([login, c]) => login.includes(q));
  $('count').textContent = `Hidden channels: ${all.length}`;
  $('search').hidden = $('all').hidden = !all.length;
  $('empty').textContent = !all.length ? 'Start snapping, then click a stream on Twitch.'
    : !shown.length ? 'No hidden channel matches that search.' : '';
  $('all').textContent = confirming ? 'Click again to show all' : 'Show all again';
  $('list').replaceChildren(...shown.map(([login, c]) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = c.displayName.toLowerCase() === login ? c.displayName : login;
    const btn = document.createElement('button');
    btn.textContent = 'Show again';
    btn.onclick = async () => {
      const data = await chrome.storage.local.get({ hidden: {} });
      delete data.hidden[login];
      await chrome.storage.local.set({ hidden: data.hidden });
    };
    li.append(name, btn);
    return li;
  }));
}

$('mode').onclick = async () => {
  const { snapMode } = await chrome.storage.local.get({ snapMode: false });
  await chrome.storage.local.set({ snapMode: !snapMode });
  if (!snapMode) window.close();
};
$('all').onclick = () => {
  if (!confirming) { confirming = true; return render(); }
  confirming = false;
  chrome.storage.local.set({ hidden: {} });
};

function parseChannel(value) {
  const typed = value.trim()
    .replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0];
  const reserved = ['directory', 'videos', 'settings', 'search', 'downloads', 'following', 'popout', 'subscriptions', 'inventory', 'drops', 'wallet'];
  return /^\w{2,25}$/.test(typed) && !reserved.includes(typed.toLowerCase()) ? typed : null;
}

function bindAdd(form, input, message, target, other, done) {
  $(form).onsubmit = async e => {
    e.preventDefault();
    const typed = parseChannel($(input).value);
    if (!typed) return ($(message).textContent = 'Enter a channel username or its Twitch link.');
    const login = typed.toLowerCase();
    const data = await chrome.storage.local.get({ hidden: {}, allowed: {} });
    if (target === 'hidden' && data.allowed[login]) {
      return ($(message).textContent = `${typed} is whitelisted. Remove them from the whitelist first.`);
    }
    data[target][login] = { displayName: typed, hiddenAt: Date.now() };
    delete data[other][login];
    await chrome.storage.local.set(data);
    $(input).value = '';
    $(message).textContent = `${typed} ${done}`;
  };
}
bindAdd('add', 'name', 'message', 'hidden', 'allowed', 'is now hidden.');
bindAdd('allow', 'allowName', 'allowMessage', 'allowed', 'hidden', 'will always show.');

async function renderAllowed() {
  const { allowed } = await chrome.storage.local.get({ allowed: {} });
  $('allowList').replaceChildren(...Object.entries(allowed).map(([login, c]) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = c.displayName;
    const btn = document.createElement('button');
    btn.textContent = 'Remove';
    btn.onclick = async () => {
      const data = await chrome.storage.local.get({ allowed: {} });
      delete data.allowed[login];
      await chrome.storage.local.set(data);
    };
    li.append(name, btn);
    return li;
  }));
}

async function renderTheme() {
  const { theme } = await chrome.storage.local.get({ theme: 'rosepine' });
  document.documentElement.dataset.snapTheme = $('theme').value = theme;
}
$('theme').onchange = () => chrome.storage.local.set({ theme: $('theme').value });
chrome.storage.onChanged.addListener(renderTheme);
renderTheme();
$('search').oninput = render;
chrome.storage.onChanged.addListener(() => { render(); renderFilters(); renderAllowed(); });
render();
renderFilters();
renderAllowed();

const EMPTY = { hidden: {}, allowed: {}, hiddenTags: [], hiddenCategories: [] };

$('export').onclick = async () => {
  const d = await chrome.storage.local.get(EMPTY);
  const list = { channels: Object.keys(d.hidden), tags: d.hiddenTags,
    categories: d.hiddenCategories, whitelist: Object.keys(d.allowed) };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }));
  a.download = 'snap-filter-list.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  try {
    const list = JSON.parse(await file.text());
    if (!['channels', 'tags', 'categories', 'whitelist'].some(k => Array.isArray(list[k]))) throw new Error();
    const d = await chrome.storage.local.get(EMPTY);
    let added = 0;
    const channels = (names, target, other) => (names || []).forEach(n => {
      const login = typeof n === 'string' && /^\w{2,25}$/.test(n) && n.toLowerCase();
      if (!login || d[target][login] || d[other][login]) return;
      d[target][login] = { displayName: login, hiddenAt: Date.now() };
      added++;
    });
    const filters = (values, key, clean) => (values || []).forEach(v => {
      const value = typeof v === 'string' && clean(v);
      if (!value || d[key].some(x => catKey(x) === catKey(value))) return;
      d[key].push(value);
      added++;
    });
    channels(list.whitelist, 'allowed', 'hidden');
    channels(list.channels, 'hidden', 'allowed');
    filters(list.tags, 'hiddenTags', cleanTag);
    filters(list.categories, 'hiddenCategories', cleanCategory);
    await chrome.storage.local.set(d);
    $('backupMessage').textContent = `Imported ${added} new ${added === 1 ? 'entry' : 'entries'}.`;
  } catch {
    $('backupMessage').textContent = 'That file isn’t a Snap filter list.';
  }
  $('file').value = '';
};
