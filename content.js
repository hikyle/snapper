(() => {
  const RESERVED = new Set(['directory', 'videos', 'settings', 'subscriptions', 'inventory', 'drops',
    'wallet', 'search', 'downloads', 'jobs', 'turbo', 'p', 'friends', 'following', 'popout',
    'moderator', 'prime', 'store', 'u', 'team', 'login', 'signup']);
  let hidden = {};
  let tags = new Set();
  let categories = new Set();
  let allowed = {};
  let snapMode = false;
  const snapping = new Set();

  function channelFromPath(path, anySubpage) {
    const [name, sub, ...rest] = path.split('/').filter(Boolean);
    if (!name || !/^\w{2,25}$/.test(name) || RESERVED.has(name.toLowerCase())) return null;
    if (!anySubpage && (rest.length || (sub && !['home', 'videos', 'about', 'schedule', 'clips'].includes(sub)))) return null;
    return name.toLowerCase();
  }

  const channelFromLink = a => {
    try {
      const url = new URL(a.getAttribute('href'), location.origin);
      return url.hostname.endsWith('twitch.tv') ? channelFromPath(url.pathname) : null;
    } catch { return null; }
  };

  function cardInfo(card) {
    const preferred = card.querySelectorAll(
      'a[data-a-target="preview-card-channel-link"], a[data-a-target="preview-card-image-link"]');
    for (const a of [...preferred, ...card.querySelectorAll('a[href]'), card]) {
      const login = a.matches('a[href]') && channelFromLink(a);
      if (!login) continue;
      return { login };
    }
    return null;
  }

  function wrapper(el) {
    let p = el.parentElement;
    while (p && p.children.length === 1 && !p.matches('main, nav, body, #root')) {
      el = p;
      p = el.parentElement;
    }
    return el;
  }

  const TAG = 'a[href*="/tags/"], a.tw-tag, button.tw-tag';

  function tagNames(el) {
    let slug = el.getAttribute('href')?.match(/\/tags\/([^/?#]+)/)?.[1] || '';
    try { slug = decodeURIComponent(slug); } catch {}
    return [slug, el.textContent.trim()].filter(Boolean).map(t => t.toLowerCase());
  }

  const seenTags = new Map();
  function hasHiddenTag(card, login) {
    const known = seenTags.get(login || card) || new Set();
    for (const el of card.querySelectorAll(TAG)) tagNames(el).forEach(tag => known.add(tag));
    seenTags.set(login || card, known);
    return [...tags].some(tag => known.has(tag));
  }

  const CATEGORY = 'a[href*="/directory/category/"], a[href*="/directory/game/"]';
  const catKey = text => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

  function slugOf(path) {
    const slug = path?.match(/\/directory\/(?:category|game)\/([^/?#]+)/)?.[1] || '';
    try { return decodeURIComponent(slug); } catch { return slug; }
  }
  const categoryKeys = a => [slugOf(a.getAttribute('href')), a.textContent].map(catKey).filter(Boolean);

  const seenCategory = new Map();
  function inHiddenCategory(card, login) {
    const found = [...card.querySelectorAll(CATEGORY)].flatMap(categoryKeys);
    const side = catKey(card.querySelector('[data-a-target="side-nav-game-title"]')?.textContent || '');
    if (side) found.push(side);
    if (found.length) seenCategory.set(login || card, found);
    return (seenCategory.get(login || card) || []).some(key => categories.has(key));
  }

  const streamCard = el => {
    const card = el.closest('article, .side-nav-card');
    return card && cardInfo(card) ? card : null;
  };

  function tileOf(a) {
    const slug = slugOf(a.getAttribute('href'));
    let el = a;
    for (let p = a.parentElement; p && !p.matches('main, body, #root') && !p.querySelector('h1, input') &&
        [...p.querySelectorAll(CATEGORY)].every(x => slugOf(x.getAttribute('href')) === slug); p = p.parentElement) el = p;
    return el.querySelector('img') ? el : null;
  }

  const findCards = () => document.querySelectorAll('article, .side-nav-card');

  function apply() {
    const targets = new Map();
    const pageHidden = categories.has(catKey(slugOf(location.pathname)));
    for (const card of findCards()) {
      const login = cardInfo(card)?.login;
      if (snapping.has(login || card) || allowed[login]) continue;
      if ((login && (hidden[login] || (pageHidden && card.matches('article')))) ||
          hasHiddenTag(card, login) || (login && inHiddenCategory(card, login))) targets.set(wrapper(card), login || 'filter');
    }

    if (location.pathname.startsWith('/directory')) {
      for (const a of document.querySelectorAll(CATEGORY)) {
        if (streamCard(a) || !categoryKeys(a).some(key => categories.has(key))) continue;
        const tile = tileOf(a);
        if (tile && !snapping.has(tile)) targets.set(tile, 'category');
      }
    }
    document.querySelectorAll('[data-snapped]').forEach(el => {
      if (!targets.has(el)) el.removeAttribute('data-snapped');
    });
    targets.forEach((login, el) => el.setAttribute('data-snapped', login));
    blockChannelPage();
  }

  let blocked = null;
  function blockChannelPage() {
    if (!document.body) return;
    const login = channelFromPath(location.pathname, true);
    const shouldBlock = login && hidden[login] && !snapping.has(login);
    let screen = document.getElementById('snap-void');
    if (!shouldBlock) {
      screen?.remove();
      if (blocked && blocked === location.pathname) location.reload();
      blocked = null;
      return;
    }
    blocked = location.pathname;
    document.querySelectorAll('video').forEach(v => { v.muted = true; v.pause(); });
    if (screen) return;
    screen = document.createElement('div');
    screen.id = 'snap-void';
    const text = document.createElement('p');
    text.textContent = 'There’s nothing here.';
    const home = document.createElement('button');
    home.textContent = 'Go to home page';
    home.onclick = () => location.assign('/');
    screen.append(text, home);
    document.body.append(screen);
  }

  let timer;
  const schedule = () => { timer ??= setTimeout(() => { timer = null; apply(); }, 60); };

  function setSnapMode(on) {
    snapMode = on;
    document.documentElement.classList.toggle('snap-mode', on);
  }

  function dust(card) {
    const img = card.querySelector('a[data-a-target="preview-card-image-link"] img, img.tw-image[src*="previews"]')
      || [...card.querySelectorAll('img')].sort((a, b) => b.width - a.width)[0];
    if (!img || !img.complete || !img.naturalWidth) return Promise.resolve();
    const r = img.getBoundingClientRect();
    const pad = 220, scale = Math.min(devicePixelRatio, 2), size = Math.max(3, Math.round(r.width / 90));
    const canvas = document.createElement('canvas');
    canvas.className = 'snap-dust';
    const w = r.width + pad * 2, h = r.height + pad * 2;
    canvas.width = w * scale;
    canvas.height = h * scale;
    Object.assign(canvas.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${w}px`, height: `${h}px` });
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const grains = [];
    for (let y = 0; y < r.height; y += size) {
      for (let x = 0; x < r.width; x += size) {
        grains.push({
          x, y,
          delay: (1 - x / r.width) * 800 + Math.random() * 350,
          dx: 30 + Math.random() * 160,
          dy: -20 - Math.random() * 140,
          wobble: Math.random() * 6.28
        });
      }
    }
    const kx = img.naturalWidth / r.width, ky = img.naturalHeight / r.height;
    document.body.append(canvas);
    card.classList.add('snap-going');
    return new Promise(done => {
      const start = performance.now();
      function frame(now) {
        const t = now - start;
        ctx.clearRect(0, 0, w, h);
        for (const g of grains) {
          const p = Math.min(Math.max((t - g.delay) / 1100, 0), 1);
          if (p === 1) continue;
          const s = size * (1 - p * 0.7);
          ctx.globalAlpha = 1 - p * p;
          ctx.drawImage(img, g.x * kx, g.y * ky, size * kx, size * ky,
            pad + g.x + g.dx * p * p + Math.sin(g.wobble + p * 7) * 8 * p,
            pad + g.y + g.dy * p * p, s, s);
        }
        if (t < 2250) return requestAnimationFrame(frame);
        canvas.remove();
        done();
      }
      requestAnimationFrame(frame);
    });
  }

  async function snap(card, info) {
    if (snapping.has(info.login)) return;
    snapping.add(info.login);
    const displayName = [...card.querySelectorAll('a, p, span, div')]
      .map(el => el.textContent.trim())
      .find(text => text.toLowerCase() === info.login) || info.login;
    const save = (async () => {
      const data = await chrome.storage.local.get({ hidden: {} });
      data.hidden[info.login] = { displayName, hiddenAt: Date.now() };
      await chrome.storage.local.set(data);
    })();
    try {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await dust(card);
      await save;
    } finally {
      snapping.delete(info.login);
      card.classList.remove('snap-going');
      apply();
    }
  }

  function notice(message) {
    document.querySelector('.snap-notice')?.remove();
    const el = document.createElement('div');
    el.className = 'snap-notice';
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.append(el);
    setTimeout(() => el.remove(), 3500);
  }

  async function snapFilter(key, value, card, kind) {
    const login = card && cardInfo(card)?.login;
    const id = login || card;
    if (id && snapping.has(id)) return;
    const dusting = card && !allowed[login];
    if (dusting) snapping.add(id);
    try {
      if (dusting && !matchMedia('(prefers-reduced-motion: reduce)').matches) await dust(card);
      const list = (await chrome.storage.local.get({ [key]: [] }))[key];
      if (!list.some(v => catKey(v) === catKey(value))) await chrome.storage.local.set({ [key]: [...list, value] });
      if (kind === 'tag') tags.add(value); else categories.add(catKey(value));
      notice(`Now hiding the ${value} ${kind}. You can undo this in the extension.`);
    } finally {
      if (dusting) snapping.delete(id);
      apply();
      card?.classList.remove('snap-going');
    }
  }

  window.addEventListener('click', e => {
    if (!snapMode) return;
    const card = e.target.closest?.('article, .side-nav-card');
    const pill = e.target.closest?.(TAG);
    if (pill && tagNames(pill).length) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return snapFilter('hiddenTags', tagNames(pill)[0], card, 'tag');
    }
    const link = e.target.closest?.(CATEGORY);
    const slug = link && slugOf(link.getAttribute('href'));
    if (slug) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const named = [...(card || document).querySelectorAll(CATEGORY)]
        .find(a => slugOf(a.getAttribute('href')) === slug && a.textContent.trim());
      const name = link.textContent.trim() || named?.textContent.trim() || slug.replace(/-/g, ' ');
      const tile = streamCard(link) || (location.pathname.startsWith('/directory') ? tileOf(link) : null);
      return snapFilter('hiddenCategories', name, tile, 'category');
    }
    const info = card && cardInfo(card);
    if (!info) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (allowed[info.login]) return notice(`${info.login} is whitelisted. Remove them from the whitelist to hide them.`);
    snap(card, info);
  }, true);

  window.addEventListener('keydown', e => {
    if (snapMode && e.key === 'Escape') chrome.storage.local.set({ snapMode: false });
  }, true);

  document.addEventListener('play', e => {
    if (document.getElementById('snap-void')) { e.target.muted = true; e.target.pause(); }
  }, true);

  chrome.storage.local.get({ hidden: {}, hiddenTags: [], hiddenCategories: [], allowed: {}, snapMode: false, theme: 'rosepine' }, d => {
    document.documentElement.dataset.snapTheme = d.theme;
    allowed = d.allowed;
    hidden = d.hidden;
    tags = new Set(d.hiddenTags);
    categories = new Set(d.hiddenCategories.map(catKey));
    setSnapMode(d.snapMode);
    new MutationObserver(schedule).observe(document.documentElement,
      { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
    apply();
  });

  chrome.storage.onChanged.addListener(c => {
    if (c.hidden) hidden = c.hidden.newValue || {};
    if (c.hiddenTags) tags = new Set(c.hiddenTags.newValue || []);
    if (c.allowed) allowed = c.allowed.newValue || {};
    if (c.theme) document.documentElement.dataset.snapTheme = c.theme.newValue;
    if (c.hiddenCategories) categories = new Set((c.hiddenCategories.newValue || []).map(catKey));
    if (c.snapMode) setSnapMode(c.snapMode.newValue);
    apply();
  });
})();
