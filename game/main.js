// View: a hand-drawn paper map, a clipboard, route cards on the world and a newspaper result.
(() => {
  let T;
  let K;
  let t;
  let FAST = false;
  let reduceMotion = false;
  const params = new URLSearchParams(location.search);
  const DAY_COUNT = 6;
  const SAVE_KEY = 'map-courier.save.v1';
  const SHOP_ITEMS = [
    { id: 'bell', price: 12 },
    { id: 'basket', price: 18 },
    { id: 'scarf', price: 14 },
    { id: 'badge', price: 20 },
    { id: 'bag', price: 24 },
    { id: 'frame', price: 30 }
  ];
  const DEFAULT_META = {
    version: 2,
    coins: 0,
    stars: {},
    stamps: [],
    cards: [],
    fragments: 0,
    best: {},
    unlockedDay: 1,
    lastDay: 1,
    rank: 1,
    settings: { sound: true, auto: false },
    seen: {},
    plays: 0,
    newspapers: {},
    ghosts: {},
    shop: [],
    outfit: 'none'
  };
  let meta;
  const view = {
    ready: false,
    selected: null,
    pendingCoins: 0,
    perfect: new Set(),
    pendingDeliveries: [],
    justDelivered: null,
    lastAction: null,
    pose: 'idle',
    poseRevision: 0,
    poseUntil: 0,
    walkRaf: 0,
    resultTimer: 0,
    ceremonyTimer: 0,
    deliveryTimer: 0,
    resultShown: false,
    overlay: false,
    lastFocus: null,
    dayStart: 1
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const pad = (n) => String(n).padStart(2, '0');
  const fmtClock = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  const fmtDuration = (minutes) => {
    const m = Math.max(0, Math.round(minutes));
    if (m < 60) return t('misc.minutes', { n: m });
    const h = Math.floor(m / 60), r = m % 60;
    if (!r) return t('misc.hours', { n: h });
    return t('misc.hourMin', { h, m: r });
  };
  const fmtRouteTime = (minutes) => t('route.minutes', { minutes: Math.max(0, Math.round(minutes)) });
  const node = (id) => K.def.meta.NODES.find((n) => n.id === id);
  const edge = (id) => K.def.meta.EDGES.find((e) => e.id === id);
  const state = () => K.S;
  const status = () => K.api.status();
  meta = loadMeta();

  function loadMeta() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return clone(DEFAULT_META);
      const merged = {
        ...clone(DEFAULT_META), ...raw,
        version: 2,
        settings: { ...DEFAULT_META.settings, ...(raw.settings || {}) },
        stars: raw.stars || {}, best: raw.best || {}, seen: raw.seen || {},
        newspapers: raw.newspapers || {}, ghosts: raw.ghosts || {},
        shop: Array.isArray(raw.shop) ? raw.shop : [],
        outfit: typeof raw.outfit === 'string' ? raw.outfit : 'none'
      };
      return merged;
    } catch {
      return clone(DEFAULT_META);
    }
  }
  function saveMeta() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(meta)); } catch { /* device storage is optional */ }
  }
  function shopItem(id) { return SHOP_ITEMS.find((item) => item.id === id); }
  function ownsItem(id) { return meta.shop.includes(id); }
  function applyOutfit() {
    const courier = $('#courier');
    const frame = $('#map-frame');
    if (!courier) return;
    for (const item of SHOP_ITEMS) courier.classList.remove(`outfit-${item.id}`);
    if (meta.outfit && meta.outfit !== 'none') courier.classList.add(`outfit-${meta.outfit}`);
    if (frame) frame.classList.toggle('outfit-frame', meta.outfit === 'frame');
  }

  /* ————— tiny synthesized sound ————— */
  const Sound = (() => {
    let ctx = null, master = null, rainSource = null, rainGain = null, wanted = false;
    let enabled = true;
    function ensure() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? .32 : 0;
      master.connect(ctx.destination);
      if (wanted) startRain();
    }
    function tone(freq, dur, type = 'sine', gain = .12, delay = 0, slide = 0) {
      if (!ctx) return;
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, start);
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), start + dur);
      g.gain.setValueAtTime(.0001, start);
      g.gain.exponentialRampToValueAtTime(gain, start + .012);
      g.gain.exponentialRampToValueAtTime(.0001, start + dur);
      osc.connect(g); g.connect(master);
      osc.start(start); osc.stop(start + dur + .03);
    }
    function noise(dur = .12, gain = .16, low = 1200, delay = 0) {
      if (!ctx) return;
      const start = ctx.currentTime + delay;
      const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = low;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(filter); filter.connect(g); g.connect(master);
      src.start(start);
    }
    function bell() { tone(1046, .16, 'sine', .10); tone(1318, .22, 'sine', .08, .07); }
    function click() { tone(520, .04, 'triangle', .035); }
    function paper() { noise(.10, .07, 1800); }
    function stamp() { noise(.16, .24, 700); tone(96, .18, 'sine', .18, 0, -30); }
    function coin() { tone(1318, .08, 'triangle', .09); tone(1760, .12, 'triangle', .08, .06); }
    function star() { [784, 988, 1318].forEach((f, i) => tone(f, .22, 'sine', .08, i * .09)); }
    function error() { tone(220, .16, 'sawtooth', .06, 0, -60); }
    function startRain() {
      if (!ctx || rainSource) return;
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * .35;
      rainSource = ctx.createBufferSource(); rainSource.buffer = buffer; rainSource.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1800; filter.Q.value = .4;
      rainGain = ctx.createGain(); rainGain.gain.value = .028;
      rainSource.connect(filter); filter.connect(rainGain); rainGain.connect(master);
      rainSource.start();
    }
    function stopRain() {
      if (!rainSource) return;
      try { rainSource.stop(); } catch { /* already stopped */ }
      rainSource.disconnect(); rainSource = null; rainGain = null;
    }
    return {
      ensure,
      setEnabled(value) {
        enabled = !!value;
        if (master) master.gain.setTargetAtTime(enabled ? .32 : 0, ctx.currentTime, .02);
        if (!enabled) stopRain();
        else if (wanted) startRain();
      },
      rain(on) {
        wanted = !!on;
        if (!on) stopRain();
        else if (ctx && enabled) startRain();
      },
      bell, click, paper, stamp, coin, star, error
    };
  })();

  /* ————— SVG helpers ————— */
  const C = {
    wall: '#f8eccf', roofRed: '#b95b45', roofBlue: '#5c8f9a', roofGreen: '#7c8f5a',
    roofGold: '#c98b3e', ink: '#4a3a2a', inkSoft: '#6b5a3e', red: '#9e3b2b', cream: '#fbf2db'
  };
  function buildingBlock(w, h, roof, sign) {
    const x = -w / 2;
    return `<rect class="b-wall" x="${x}" y="${-h}" width="${w}" height="${h}" rx="2"/>
      <path class="b-roof" style="fill:${roof}" d="M${x - 7} ${-h} L0 ${-h - 18} L${w / 2 + 7} ${-h} Z"/>
      <rect class="b-ink" x="${x + 6}" y="${-h + 8}" width="${Math.max(8, w - 12)}" height="9" rx="1.5" fill="${C.cream}" stroke-width="1.1"/>
      ${sign || ''}`;
  }
  function iconNode(kind) {
    switch (kind) {
      case 'depot':
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="36" ry="8"/>
          <rect class="b-wall" x="-28" y="-42" width="56" height="42" rx="2"/>
          <path class="b-roof" style="fill:${C.roofRed}" d="M-36 -42 L0 -64 L36 -42 Z"/>
          <rect class="b-ink" x="-20" y="-30" width="16" height="14" fill="${C.blue}" stroke-width="1.2"/>
          <rect class="b-ink" x="4" y="-30" width="16" height="14" fill="${C.blue}" stroke-width="1.2"/>
          <path class="b-ink" d="M-26 -8h52" stroke-width="2"/>
          <circle class="b-ink" cx="-14" cy="-3" r="7" fill="none" stroke-width="2"/>
          <circle class="b-ink" cx="14" cy="-3" r="7" fill="none" stroke-width="2"/>
          <path class="b-ink" d="M-14 -3l9-10h9l5 10M5 -13h7" stroke-width="2"/>
          <rect class="b-sign" x="-16" y="-58" width="32" height="9" rx="1" fill="${C.cream}" stroke="${C.ink}" stroke-width="1"/>`;
      case 'library':
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="31" ry="7"/>
          ${buildingBlock(50, 44, C.roofBlue)}
          <path class="b-ink" d="M-14 -24h28v14h-28z M-8 -24v14M0 -24v14M8 -24v14" fill="${C.cream}" stroke-width="1.2"/>
          <path class="b-ink" d="M-24 -4v-34M-24 -38h-5M-24 -38h5" stroke-width="1.4"/>`;
      case 'hill':
        return `<ellipse class="node-shadow" cx="0" cy="5" rx="38" ry="8"/>
          <path d="M-44 4c8-16 22-24 44-24s36 8 44 24z" fill="#a9b97c" opacity=".8"/>
          <path class="b-wall" d="M-18 -8h36v-22h-36z"/>
          <path class="b-roof" style="fill:${C.roofGreen}" d="M-25 -30L0 -48L25 -30Z"/>
          <rect class="b-ink" x="-5" y="-20" width="10" height="12" fill="${C.cream}" stroke-width="1.2"/>
          <path class="b-ink" d="M32 -12c0-12 7-19 14-19s14 7 14 19z" fill="#7c8f5a" stroke-width="1.4"/>
          <path class="b-ink" d="M46 -12v12" stroke-width="1.5"/>`;
      case 'school':
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="38" ry="8"/>
          ${buildingBlock(58, 36, C.roofRed)}
          <path class="b-ink" d="M-22 -20h44M-22 -12h44" stroke-width="1.2" opacity=".7"/>
          <path class="b-ink" d="M22 -36v-20M22 -56l16 5-16 5" fill="${C.red}" stroke-width="1.4"/>`;
      case 'bakery':
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="32" ry="7"/>
          ${buildingBlock(48, 40, C.roofGold)}
          <path class="b-ink" d="M-16 -22c0-5 6-9 10-4 3-6 11-5 11 1 0 5-5 8-10 8-5 0-11-1-11-5z" fill="#d9a25c" stroke-width="1.2"/>
          <path class="b-ink" d="M-8 -22l4 6M0 -24l4 6" stroke-width="1.2"/>`;
      case 'market':
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="38" ry="8"/>
          <path class="b-ink" d="M-30 -8v-26M30 -8v-26" stroke-width="2"/>
          <path d="M-36 -34h72l-6 12h-60z" fill="${C.cream}" stroke="${C.ink}" stroke-width="1.4"/>
          <path d="M-22 -34l-4 12M-4 -34l-4 12M14 -34l-4 12" stroke="${C.red}" stroke-width="5" opacity=".75"/>
          <rect class="b-ink" x="-26" y="-8" width="18" height="12" fill="#d9b97e" stroke-width="1.2"/>
          <rect class="b-ink" x="4" y="-8" width="20" height="12" fill="#c98b3e" stroke-width="1.2"/>
          <circle cx="-17" cy="-16" r="5" fill="${C.red}" stroke="${C.ink}" stroke-width="1"/>
          <circle cx="12" cy="-16" r="5" fill="${C.green}" stroke="${C.ink}" stroke-width="1"/>
          <circle cx="22" cy="-16" r="5" fill="${C.roofGold}" stroke="${C.ink}" stroke-width="1"/>`;
      case 'park':
        return `<ellipse class="node-shadow" cx="0" cy="5" rx="36" ry="8"/>
          <path d="M-34 4c6-13 18-19 34-19s28 6 34 19z" fill="#aebd86" opacity=".7"/>
          <path class="b-ink" d="M-18 0v-16M-18 -16c-9-2-12-11-7-16 5-5 14-2 14 6 0 5-3 8-7 10zM24 0v-18M24 -18c8-1 12-8 9-14-3-6-12-4-12 4 0 4 1 7 3 10z" fill="#7c8f5a" stroke-width="1.4"/>
          <path class="b-ink" d="M-28 0h18M-24 0v-8h10v8" stroke-width="1.6"/>`;
      case 'bank':
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="28" ry="6"/>
          <path class="b-ink" d="M-18 0v-26M-18 -26h30l-5 8 5 8h-30" fill="${C.cream}" stroke-width="1.4"/>
          <path class="b-ink" d="M12 0c-1-12 4-20 9-20M20 0c0-9 5-14 9-14" stroke-width="1.3"/>`;
      case 'ferry':
        return `<ellipse class="node-shadow" cx="0" cy="6" rx="34" ry="7"/>
          <path d="M-30 0h60l-10 14h-40z" fill="${C.roofBlue}" stroke="${C.ink}" stroke-width="1.5"/>
          <path class="b-ink" d="M-8 -2v-22h18v22M10 -24v-12h10v12" fill="${C.cream}" stroke-width="1.4"/>
          <path class="b-ink" d="M-24 18h48" stroke-width="1.4" stroke-dasharray="4 5"/>`;
      case 'bridge':
        return `<ellipse class="node-shadow" cx="0" cy="5" rx="38" ry="7"/>
          <path d="M-40 2h80" stroke="${C.ink}" stroke-width="2"/>
          <path d="M-36 2c10-22 62-22 72 0" fill="none" stroke="${C.ink}" stroke-width="3"/>
          <path d="M-28 2v-9M-14 2v-13M0 2v-14M14 2v-13M28 2v-9" stroke="${C.ink}" stroke-width="1.6"/>
          <path d="M-40 4h80" stroke="${C.cream}" stroke-width="3" opacity=".7"/>`;
      case 'festival':
        return `<ellipse class="node-shadow" cx="0" cy="5" rx="36" ry="8"/>
          <path d="M-30 0L0 -48 30 0z" fill="${C.cream}" stroke="${C.ink}" stroke-width="1.5"/>
          <path d="M-30 0L0 -48 0 0z" fill="${C.red}" opacity=".75"/>
          <path class="b-ink" d="M0 -48v-16M0 -64l16 5-16 5" fill="${C.gold}" stroke-width="1.4"/>
          <path class="b-ink" d="M-30 0h60" stroke-width="1.5"/>`;
      default:
        return `<ellipse class="node-shadow" cx="0" cy="4" rx="30" ry="7"/>${buildingBlock(44, 36, C.roofRed)}`;
    }
  }
  function iconTerrain(kind) {
    const common = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
    switch (kind) {
      case 'hill': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M2 19l6-9 4 5 3-4 7 8z"/><path ${common} d="M8 10l1.5 2M16 11l1 1.5"/></svg>`;
      case 'cobble': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M3 6h7v5H3zM14 4h7v6h-7zM4 14h7v6H4zM14 13h6v7h-6z"/><path ${common} d="M4 19h5M15 8h5M6 9l2 2"/></svg>`;
      case 'stairs': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M3 20h4v-4h4v-4h4V8h4V4h3"/></svg>`;
      case 'bridge': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M2 18h20M4 18V9M20 18V9M4 12c4-7 12-7 16 0M8 18v-4M12 18v-5M16 18v-4"/></svg>`;
      case 'ferry': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M3 15h18l-3 5H6zM7 15V7h7v8M14 9h4v6M4 21c2-2 4-2 6 0 2-2 4-2 6 0 2-2 4-2 6 0"/></svg>`;
      case 'dead-end': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M5 21V4h9M14 4l6 7-6 7M14 11H5"/></svg>`;
      case 'works': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M3 20L20 4M4 6l4-2 2 4-4 2zM14 16l4-2 2 4-4 2zM3 20h18"/></svg>`;
      case 'one-way': return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M4 12h16M16 8l4 4-4 4M4 6v12"/></svg>`;
      default: return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path ${common} d="M3 17h4l4-9 4 9h6"/><path ${common} d="M3 21h18"/></svg>`;
    }
  }
  function iconPackage(pkg) {
    const c = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
    switch (pkg) {
      case 'bread': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M5 17c0-6 4-9 11-9s11 3 11 9c0 5-4 8-11 8s-11-3-11-8z"/><path ${c} d="M10 15l4 4M16 14l4 4M22 14l3 3"/></svg>`;
      case 'book': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M6 7h9a4 4 0 014 4v16H10a4 4 0 00-4-4zM26 7h-3a4 4 0 00-4 4v16h3a4 4 0 014-4z"/></svg>`;
      case 'flowers': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M16 27V13M16 20l-7-4M16 17l7-4"/><circle ${c} cx="16" cy="9" r="3.5"/><path ${c} d="M9 16c-3-1-3-5 0-6 2 0 3 1 3 3s-1 3-3 3zM23 13c3-1 3-5 0-6-2 0-3 1-3 3s1 3 3 3z"/></svg>`;
      case 'fruit': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M16 11c-6-4-11 1-10 7 1 7 6 10 10 8 4 2 9-1 10-8 1-6-4-11-10-7z"/><path ${c} d="M16 11c0-4 2-6 5-7M16 7c-2-2-4-2-6-1"/></svg>`;
      case 'poster': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M8 4h16v24H8zM11 8h10M11 12h10M11 16h7M8 24h16"/><path ${c} d="M24 4l3 3-3 3z"/></svg>`;
      case 'cake': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M6 27h20M8 27v-9h16v9M8 18c2-3 4 2 6-1s4 2 6-1 3 2 4 2M12 18v-5h8v5M16 13V8M16 6c1-2 3-1 3 1s-2 2-3 1z"/></svg>`;
      case 'flag': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M8 28V4M8 6h18l-4 6 4 6H8"/></svg>`;
      case 'letter': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M5 9h22v16H5zM5 9l11 9 11-9M5 25l8-8M27 25l-8-8"/></svg>`;
      case 'horn': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M5 18l10-4v8L5 18zM15 14c7-7 12-2 10 4-1 4-5 5-10 2M8 20l2 6"/><path ${c} d="M24 11l3-2M25 16l3 1"/></svg>`;
      case 'lantern': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M12 9h8l2 5v9l-2 4h-8l-2-4v-9zM16 9V4M13 4h6M12 14h8M14 23h4"/><path ${c} d="M16 14v6"/></svg>`;
      default: return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M5 10l11-5 11 5v14l-11 5-11-5zM5 10l11 5 11-5M16 15v14"/></svg>`;
    }
  }
  function portrait(customer) {
    const skin = '#e9bd94';
    const hat = {
      bakery: `<path d="M20 24c-2-9 5-15 12-15s14 6 12 15z" fill="${C.cream}" stroke="${C.ink}" stroke-width="1.6"/><path d="M22 24h20" stroke="${C.ink}" stroke-width="1.6"/>`,
      library: `<path d="M20 25c1-10 6-15 12-15s11 5 12 15" fill="#7c6a56" stroke="${C.ink}" stroke-width="1.6"/><circle cx="25" cy="22" r="4" fill="#7c6a56" stroke="${C.ink}" stroke-width="1.2"/>`,
      hill: `<path d="M18 26c1-12 7-17 14-17s13 5 14 17c-5-4-9-5-14-5s-9 1-14 5z" fill="${C.red}" stroke="${C.ink}" stroke-width="1.6"/>`,
      market: `<path d="M20 22h24l-3-9H23z" fill="${C.blue}" stroke="${C.ink}" stroke-width="1.6"/><path d="M20 22h24" stroke="${C.ink}" stroke-width="1.6"/>`,
      school: `<path d="M21 24c0-8 5-13 11-13s11 5 11 13" fill="#5a4a3a" stroke="${C.ink}" stroke-width="1.6"/>`,
      festival: `<path d="M19 23h26l-7-10H26z" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.6"/><path d="M38 13l7-7" stroke="${C.ink}" stroke-width="1.6"/>`
    }[customer] || '';
    const extra = {
      bakery: `<path d="M28 43c2 2 8 2 10 0" stroke="${C.ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      library: `<g fill="none" stroke="${C.ink}" stroke-width="1.8"><circle cx="27" cy="34" r="4"/><circle cx="38" cy="34" r="4"/><path d="M31 34h3"/></g>`,
      hill: `<g fill="none" stroke="${C.ink}" stroke-width="1.8"><circle cx="27" cy="34" r="3.6"/><circle cx="38" cy="34" r="3.6"/><path d="M30.6 34h3.8M23.4 33h-3M41.6 33h3"/></g>`,
      market: `<path d="M28 43c3 2 7 2 10 0" stroke="${C.ink}" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="24" cy="38" r="1.2" fill="${C.ink}"/><circle cx="31" cy="40" r="1.2" fill="${C.ink}"/>`,
      school: `<path d="M33 47l4 5 4-5" fill="${C.cream}" stroke="${C.ink}" stroke-width="1.4"/>`,
      festival: `<path d="M28 43c3 2 7 2 10 0" stroke="${C.ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`
    }[customer] || '';
    return `<svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#efe0bd"/>
      <circle cx="32" cy="34" r="17" fill="${skin}" stroke="${C.ink}" stroke-width="1.8"/>
      ${hat}
      <circle cx="27" cy="34" r="2" fill="${C.ink}"/><circle cx="38" cy="34" r="2" fill="${C.ink}"/>
      ${extra}
      <path d="M14 64c3-9 9-13 18-13s16 4 19 13" fill="${customer === 'bakery' ? '#f2e6cb' : customer === 'library' ? C.blue : customer === 'hill' ? C.green : customer === 'market' ? C.gold : customer === 'school' ? C.red : C.ink}" stroke="${C.ink}" stroke-width="1.6"/>
      ${customer === 'bakery' ? `<path d="M24 57h16M27 57v7M37 57v7" stroke="${C.ink}" stroke-width="1.4"/>` : ''}
    </svg>`;
  }
  function iconStar(filled = true) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="${filled ? 'fill' : ''}" d="M12 2.5l3 6.2 6.8 1-4.9 4.8 1.2 6.8-6.1-3.3-6.1 3.3 1.2-6.8L2.2 9.7l6.8-1z"/></svg>`;
  }
  function iconCoin() {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9.5c1.5-1.4 4.5-1.4 6 0M8.5 12h7M9 15c1.5 1.4 4.5 1.4 6 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  }
  function iconStamp() {
    return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="16" r="8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/><path d="M11 17l3 3 7-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function iconShield(low = false) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4-3 7-7 9-4-2-7-5-7-9V6z" fill="${low ? '#9e3b2b' : '#6f8353'}" stroke="#4a3a2a" stroke-width="1.5"/><path d="M8.5 12l2.2 2.2 4.5-5" fill="none" stroke="#fff4d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function iconPacket() {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l9-4 9 4v9l-9 4-9-4z"/><path d="M3 8l9 4 9-4M12 12v9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
  }
  function iconShop(id) {
    const c = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
    switch (id) {
      case 'bell': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M16 5c-5 0-8 4-8 9v5l-3 4h22l-3-4v-5c0-5-3-9-8-9zM13 27c1 2 5 2 6 0M16 5V3"/></svg>`;
      case 'basket': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M6 13h20l-2 13H8zM10 13l4-7M22 13l-4-7M6 17h20M12 21h2M18 21h2"/></svg>`;
      case 'scarf': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M9 7c5 2 9 2 14 0v6c-5 2-9 2-14 0zM12 14l-3 13 4 1 4-12M21 14l3 10-4 2-3-9"/></svg>`;
      case 'badge': return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle ${c} cx="16" cy="13" r="7"/><path ${c} d="M16 9l1.4 2.8 3 .4-2.2 2.1.5 3-2.7-1.4-2.7 1.4.5-3-2.2-2.1 3-.4zM11 20l-2 8 7-3 7 3-2-8"/></svg>`;
      case 'bag': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M8 12h16v14H8zM12 12V9c0-4 8-4 8 0v3M8 16h16M12 16v4M20 16v4"/></svg>`;
      case 'frame': return `<svg viewBox="0 0 32 32" aria-hidden="true"><path ${c} d="M5 5h22v22H5zM9 9h14v14H9z"/><path ${c} d="M5 12h4M23 12h4M5 20h4M23 20h4"/></svg>`;
      default: return iconPacket();
    }
  }

  /* ————— map ————— */
  const MAP = { nodes: new Map(), edges: new Map(), paths: new Map(), mid: new Map() };
  const sheet = $('#sheet');
  let courierEl = null;

  function roadPath(e) {
    const a = node(e.from), b = node(e.to);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const nx = -dy / len, ny = dx / len;
    const cx = mx + nx * (e.bend || 0), cy = my + ny * (e.bend || 0);
    return { d: `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`, cx, cy };
  }
  function midpoint(e) {
    const p = roadPath(e);
    return { x: .25 * node(e.from).x + .5 * p.cx + .25 * node(e.to).x, y: .25 * node(e.from).y + .5 * p.cy + .25 * node(e.to).y };
  }
  function pointOnRoad(e, tt) {
    const a = node(e.from), b = node(e.to);
    const p = roadPath(e);
    const u = 1 - tt;
    return { x: u * u * a.x + 2 * u * tt * p.cx + tt * tt * b.x, y: u * u * a.y + 2 * u * tt * p.cy + tt * tt * b.y };
  }
  function keyNodes() {
    const s = state();
    const keys = new Set(['depot', 'bridge', 'hill']);
    for (const o of s.orders) keys.add(o.customer);
    return keys;
  }
  function buildMap() {
    const paper = `<rect class="paper" x="110" y="0" width="780" height="780" rx="8"/>
      <rect class="paper-edge" x="112" y="2" width="776" height="776" rx="8"/>
      <rect class="paper-inner" x="126" y="16" width="748" height="748" rx="5"/>
      <ellipse class="paper-stain" cx="228" cy="128" rx="52" ry="24" transform="rotate(-18 228 128)"/>
      <ellipse class="paper-stain" cx="760" cy="620" rx="70" ry="30" transform="rotate(12 760 620)"/>
      <ellipse class="paper-stain" cx="650" cy="330" rx="38" ry="18"/>
      <path class="paper-fold" d="M110 390h780M500 0v780" stroke-dasharray="2 14"/>`;
    const terrain = `<path class="hill-wash" d="M360 190c50-92 160-124 250-92 82 29 124 100 104 168-20 68-108 90-190 70-84-20-202-48-164-146z"/>
      <path class="hill-contour" d="M405 200c36-54 104-76 164-56 55 19 83 66 69 111"/>
      <path class="hill-contour" d="M440 206c26-34 70-48 112-36 38 11 57 43 48 74"/>
      <path class="park-wash" d="M196 590c30-50 104-64 150-30 40 30 38 94-6 118-48 26-148 8-144-88z"/>
      <path class="field-line" d="M660 646l44-26 44 26M670 664l30-18 30 18"/>
      <path class="river" d="M100 404c120-20 236 24 358 6 124-18 238-22 442 4v72c-194-22-306-16-430 2-124 18-246-24-370-4z"/>
      <path class="river-wave" d="M150 438c100-12 190 12 292 2 100-10 200-12 330 4"/>
      <path class="river-wave" d="M170 464c110-10 212 8 312-2 100-10 180-6 286 6"/>`;
    const ambient = `<g id="ambient" aria-hidden="true">
      <g class="paper-boat" transform="translate(430 442)"><path d="M-12 4h24l-4 7h-16z" fill="#9e3b2b" stroke="#4a3a2a" stroke-width="1.2"/><path d="M0 4V-9l8 6-8 5" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.2"/></g>
      <g class="ambient-leaf" data-x="330" data-y="560" transform="translate(330 560)"><path d="M0 0c8-5 15-3 16 3-7 4-14 2-16-3z"/></g>
      <g class="ambient-leaf" data-x="356" data-y="584" transform="translate(356 584)"><path d="M0 0c7-4 13-2 14 3-6 3-12 1-14-3z"/></g>
      <g class="ambient-leaf" data-x="570" data-y="92" transform="translate(570 92)"><path d="M0 0c7-4 13-2 14 3-6 3-12 1-14-3z"/></g>
      <g class="windmill" transform="translate(690 148)">
        <path d="M-5 0h10l3 28h-16z" fill="#f8eccf" stroke="#4a3a2a" stroke-width="1.4"/>
        <path d="M-3 10h6M-2 18h4" stroke="#4a3a2a" stroke-width="1.1"/>
        <g class="windmill-blades">
          <path d="M0 0L-3 -31L3 -32L5 -2Z" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.2"/>
          <path d="M0 0L31 -3L32 3L2 5Z" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.2"/>
          <path d="M0 0L3 31L-3 32L-5 2Z" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.2"/>
          <path d="M0 0L-31 3L-32 -3L-2 -5Z" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.2"/>
          <circle r="3" fill="#c98b3e" stroke="#4a3a2a" stroke-width="1.2"/>
        </g>
      </g>
    </g>`;
    sheet.innerHTML = `${paper}${terrain}${ambient}
      <g id="ghost" aria-hidden="true"></g>
      <g id="trail"></g>
      <g id="roads"></g>
      <g id="oneway" aria-hidden="true"></g>
      <g id="barriers"></g>
      <g id="stamps"></g>
      <g id="nodes"></g>
      <g id="pins"></g>
      <g id="deliver-hotspots"></g>
      <g id="compass" transform="translate(400 700)">
        <circle class="compass-ring" r="40"/>
        <circle class="compass-inner" r="30"/>
        <path class="compass-needle-n" d="M0-27l7 19-7-5-7 5z"/>
        <path class="compass-needle-s" d="M0 27l-7-19 7 5 7-5z"/>
        <circle class="compass-center" r="3.5"/>
        <text class="compass-letter" x="0" y="-46">${esc(t('map.north'))}</text>
        <text class="compass-letter" x="48" y="6">${esc(t('map.east'))}</text>
        <text class="compass-letter" x="0" y="58">${esc(t('map.south'))}</text>
        <text class="compass-letter" x="-48" y="6">${esc(t('map.west'))}</text>
      </g>
      <g id="courier" class="courier"></g>`;
    MAP.nodes.clear(); MAP.edges.clear(); MAP.paths.clear(); MAP.mid.clear();
    const roads = $('#roads');
    for (const e of K.def.meta.EDGES) {
      const p = roadPath(e);
      MAP.paths.set(e.id, p.d);
      MAP.mid.set(e.id, midpoint(e));
      const to = node(e.to), from = node(e.from);
      const mid = midpoint(e);
      const terrainUnder = e.terrain === 'hill' ? `<path class="road-hill-under" d="${p.d}"/>` : '';
      const overlay = e.terrain === 'cobble' ? `<path class="road-cobble" d="${p.d}"/>`
        : e.terrain === 'stairs' ? `<path class="road-stairs" d="${p.d}"/>`
        : e.terrain === 'ferry' ? `<path class="road-ferry" d="${p.d}"/>` : '';
      const sym = (e.symbol === 'bridge' || e.symbol === 'ferry' || e.symbol === 'stairs' || e.symbol === 'cobble' || e.symbol === 'dead-end' || e.terrain === 'hill')
        ? `<g class="road-symbol" transform="translate(${mid.x} ${mid.y})"><circle class="symbol-bg" r="17"/><g transform="translate(-10 -10) scale(.83)">${iconTerrain(e.terrain === 'hill' ? 'hill' : e.symbol === 'dead-end' ? 'dead-end' : e.symbol === 'stairs' ? 'stairs' : e.symbol === 'ferry' ? 'ferry' : e.symbol === 'bridge' ? 'bridge' : e.terrain === 'cobble' ? 'cobble' : 'road')}</g></g>` : '';
      const barrier = `<g class="barrier" data-edge="${e.id}" transform="translate(${mid.x} ${mid.y})" style="display:none">
        <rect class="bar" x="-22" y="-14" width="44" height="28" rx="2"/>
        <path class="stripe" d="M-14-8l8 16M-2-12l8 16M10-16l8 16" stroke="${C.ink}" stroke-width="1.4"/>
        <path d="M-22 18h44" stroke="${C.ink}" stroke-width="3"/></g>`;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', `road terrain-${e.terrain}`);
      g.dataset.edge = e.id;
      g.innerHTML = `${terrainUnder}<path class="road-shadow" d="${p.d}"/><path class="road-edge" d="${p.d}"/><path class="road-base" d="${p.d}"/>${overlay}<path class="road-center" d="${p.d}"/>${sym}
        <path class="road-hit" d="${p.d}" data-edge="${e.id}"><title>${esc(t('map.' + e.to))}</title></path>`;
      const hit = g.querySelector('.road-hit');
      hit.addEventListener('click', () => doAction(`move:${e.id}`));
      roads.appendChild(g);
      MAP.edges.set(e.id, g);
      $('#barriers').insertAdjacentHTML('beforeend', barrier);
    }
    const oneways = $('#oneway');
    for (const e of K.def.meta.EDGES) {
      const at = pointOnRoad(e, .6);
      const a = node(e.from), b = node(e.to);
      const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      oneways.insertAdjacentHTML('beforeend', `<g class="oneway" data-edge="${e.id}" data-x="${at.x}" data-y="${at.y}" data-angle="${angle}" transform="translate(${at.x} ${at.y}) rotate(${angle})" style="display:none"><path class="oneway-arrow" d="M-9 -7L4 0-9 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path class="oneway-tail" d="M-16 0h-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></g>`);
    }
    const nodes = $('#nodes');
    for (const n of K.def.meta.NODES) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'node');
      g.dataset.node = n.id;
      g.setAttribute('transform', `translate(${n.x} ${n.y})`);
      g.innerHTML = `${iconNode(n.kind)}<text class="node-label ${n.customer ? '' : 'small'}" x="0" y="52">${esc(t('map.' + n.id))}</text>
        <g class="pin" transform="translate(0 -78)" style="display:none" aria-hidden="true"><circle r="13" fill="${C.red}" stroke="${C.ink}" stroke-width="2"/><rect x="-2.2" y="-7" width="4.4" height="9" rx="2.2" fill="${C.cream}"/><circle cx="0" cy="7" r="2.4" fill="${C.cream}"/><path d="M-5 13l5 8 5-8" fill="${C.red}" stroke="${C.ink}" stroke-width="1.6"/></g>
        <g class="stamp-mark" transform="translate(28 -38)"><circle r="22" fill="${C.cream}" stroke="${C.red}" stroke-width="4"/><circle r="15" fill="none" stroke="${C.red}" stroke-width="1.5" stroke-dasharray="3 3"/><path d="M-8 0l5 6 11-13" fill="none" stroke="${C.red}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g>
        <circle class="spark" cx="0" cy="-24" r="30" fill="none" stroke="${C.gold}" stroke-width="3"/>`;
      nodes.appendChild(g);
      MAP.nodes.set(n.id, g);
    }
    courierEl = $('#courier');
    courierEl.innerHTML = `<ellipse class="courier-ring" cx="0" cy="14" rx="26" ry="9"/>
      <ellipse class="courier-shadow" cx="0" cy="15" rx="23" ry="6"/>
      <g class="courier-bob">
        <path class="bike-wheel" d="M-18 12a8 8 0 1016 0 8 8 0 10-16 0"/>
        <path class="bike-wheel" d="M6 12a8 8 0 1016 0 8 8 0 10-16 0"/>
        <path class="bike-frame" d="M-10 12l11-14 8 14h-8l-8-9M-4-4h9"/>
        <path class="bike-seat" d="M-7-5h7v3h-7z"/>
        <path class="bag" d="M1-25h16v15H1z"/>
        <path class="rider" d="M9-18c8-2 13 2 12 10l-4 9-9-2 2-10z"/>
        <circle class="head" cx="15" cy="-23" r="7"/>
        <path class="hair" d="M8-25c2-7 10-8 13-3 1 2 1 4 0 5-2-3-8-4-13-2z"/>
        <path class="scarf" d="M11-17c-2 5-5 7-9 4 3-1 5-3 6-6z"/>
        <g class="outfit-extra outfit-bell"><path d="M-13-12c-3 0-5 3-5 6v3l-2 3h14l-2-3v-3c0-3-2-6-5-6zM-15 0h4" fill="none" stroke="#2f3a33" stroke-width="1.4"/></g>
        <g class="outfit-extra outfit-basket"><path d="M-2-33h17l-2 9H0zM1-33l3-4M12-33l-3-4" fill="#c98b3e" stroke="#2f3a33" stroke-width="1.2"/></g>
        <g class="outfit-extra outfit-scarf"><path d="M11-17c-3 8-8 10-13 4 5 0 8-2 9-7z" fill="#3f7d86" stroke="#2f3a33" stroke-width="1"/></g>
        <g class="outfit-extra outfit-badge"><circle cx="22" cy="-5" r="4" fill="#e8c887" stroke="#2f3a33" stroke-width="1.1"/><path d="M22-8l1 2 2 .3-1.5 1.5.4 2.2-1.9-1-1.9 1 .4-2.2L19-5.7l2-.3z" fill="#9e3b2b"/></g>
        <g class="outfit-extra outfit-bag"><path d="M-14-2h9v9h-9zM-11-2v-2c0-2 3-2 3 0v2M-14 1h9" fill="#7c8f5a" stroke="#2f3a33" stroke-width="1.1"/></g>
      </g>`;
    applyChartRotation();
    applyOutfit();
  }
  function applyChartRotation() {
    const s = state();
    if (!s) return;
    const deg = ((s.rotation % 360) + 360) % 360;
    sheet.style.transform = `rotate(${deg}deg)`;
  }
  function courierAt(nodeId, yy = 4) {
    if (!courierEl) return;
    const n = node(nodeId);
    if (!n) return;
    courierEl.setAttribute('transform', `translate(${n.x} ${n.y + yy})`);
  }
  function renderMap() {
    const s = state();
    if (!s) return;
    applyChartRotation();
    for (const [id, g] of MAP.nodes) {
      const current = s.current === id;
      const hasOrder = s.orders.some((o) => !o.delivered && o.customer === id);
      const delivered = s.orders.some((o) => o.delivered && o.customer === id);
      g.classList.toggle('current', current);
      g.classList.toggle('delivered', delivered);
      g.classList.toggle('stamped', delivered);
      g.classList.toggle('has-order', hasOrder);
      g.classList.toggle('muted', !hasOrder && !current && !delivered);
      g.classList.remove('pulse');
      const pin = g.querySelector('.pin');
      if (pin) pin.style.display = hasOrder ? '' : 'none';
      const label = g.querySelector('.node-label');
      if (label) {
        const show = keyNodes().has(id) || current;
        label.style.display = show ? '' : 'none';
        label.classList.toggle('landmark', id === 'hill' || id === 'ferry' || id === 'bridge');
      }
    }
    const pins = $('#pins');
    pins.innerHTML = '';
    for (const o of s.orders) {
      if (o.delivered) continue;
      const g = MAP.nodes.get(o.customer);
      if (!g) continue;
      g.querySelector('.pin').style.display = '';
      g.classList.toggle('pulse', view.selected === o.id || (!view.selected && s.orders[0] && s.orders[0].id === o.id));
    }
    const dh = $('#deliver-hotspots');
    if (dh) {
      dh.innerHTML = '';
      if (status() === 'playing' && isCustomer(s.current)) {
        const matching = s.orders.find((o) => !o.delivered && o.customer === s.current);
        const guide = guidedAction(s);
        if (matching) {
          const n = node(s.current);
          const label = t('deliver.seal');
          const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.setAttribute('class', 'deliver-hotspot');
          g.setAttribute('transform', `translate(${n.x} ${n.y + 92})`);
          g.setAttribute('data-ga-action', `deliver:${matching.id}`);
          g.setAttribute('role', 'button');
          g.setAttribute('tabindex', '0');
          g.setAttribute('aria-label', t('aria.deliver', { dest: t('map.' + matching.customer) }));
          if (guide === `deliver:${matching.id}`) g.setAttribute('data-ga-prompt', `deliver:${matching.id}`);
          g.innerHTML = `<rect x="-60" y="-60" width="120" height="120" fill="transparent" pointer-events="all"/>
            <circle class="dh-seal" r="27"/><path class="dh-check" d="M-10 0l6 7 14-16"/>
            <g class="dh-preview" data-ga-preview="${esc(label)}" data-ga-impact="low">
              <text class="dh-label" y="5">${esc(label)}</text>
            </g>`;
          g.addEventListener('click', () => doAction(`deliver:${matching.id}`));
          g.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); doAction(`deliver:${matching.id}`); }
          });
          dh.appendChild(g);
        }
      }
    }
    const trail = $('#trail');
    trail.innerHTML = '';
    for (const step of s.path) {
      const d = MAP.paths.get(step.edge);
      if (d) trail.insertAdjacentHTML('beforeend', `<path d="${d}"/>`);
    }
    const ghost = $('#ghost');
    if (ghost) {
      ghost.innerHTML = '';
      const best = meta.ghosts && meta.ghosts[s.day];
      if (best && Array.isArray(best.path)) {
        for (const step of best.path) {
          const d = MAP.paths.get(step.edge);
          if (d) ghost.insertAdjacentHTML('beforeend', `<path d="${d}"/>`);
        }
      }
    }
    for (const [id, g] of MAP.edges) g.classList.toggle('closed', s.closed.includes(id));
    for (const b of $$('.barrier')) b.style.display = s.closed.includes(b.dataset.edge) ? '' : 'none';
    for (const a of $$('.oneway')) {
      const dir = s.oneWay && s.oneWay[a.dataset.edge];
      a.style.display = dir ? '' : 'none';
      if (dir) {
        const angle = Number(a.dataset.angle) || 0;
        a.setAttribute('transform', `translate(${a.dataset.x} ${a.dataset.y}) rotate(${dir === 'backward' ? angle + 180 : angle})`);
      }
    }
    const frame = $('#map-frame');
    frame.classList.toggle('rainy', s.weather === 'rain');
    frame.classList.toggle('festival', s.day >= 4);
    frame.classList.toggle('finale', s.day === 6);
    frame.classList.toggle('dusk', s.clock > 840);
    const dusk = clamp((s.clock - 780) / 240, 0, .62);
    frame.style.setProperty('--dusk-strength', String(dusk));
    $('#rain').hidden = s.weather !== 'rain';
    const weatherKey = s.day === 6 ? 'hud.weather.festival' : s.weather === 'rain' ? 'hud.weather.rain' : 'hud.weather.clear';
    $('#weather-chip').classList.toggle('rain', s.weather === 'rain');
    $('#weather-icon').textContent = s.weather === 'rain' ? '☂' : s.day === 6 ? '✦' : '☀';
    $('#weather-text').textContent = t(weatherKey);
    $('#weather-chip').setAttribute('aria-label', t(weatherKey));
    $('#compass-text').textContent = t(s.rotation === 0 ? 'map.aligned' : 'map.misaligned');
    $('#compass-status').classList.toggle('aligned', s.rotation === 0);
    const aligned = s.rotation % 360 === 0;
    for (const id of ['rotate-ccw', 'rotate-cw']) {
      const b = document.getElementById(id);
      if (!b) continue;
      b.disabled = aligned;
      b.setAttribute('aria-disabled', String(aligned));
      if (aligned) b.removeAttribute('data-ga-action');
      else b.setAttribute('data-ga-action', id);
      b.title = aligned ? t('map.aligned') : t('map.rotateHint');
    }
    if (!view.walking) courierAt(s.current);
    $('#map-title').textContent = t('aria.map');
  }

  /* ————— rendering ————— */
  function renderAll() {
    if (!state()) return;
    renderHUD();
    renderMap();
    renderClipboard();
    renderRoutes();
    renderCoach();
    renderAunt();
    renderA11y();
    view.ready = true;
    window.__GA_READY__ = true;
  }
  function renderHUD() {
    const s = state();
    $('#day-num').textContent = t('hud.day', { day: s.day });
    $('#day-title').textContent = t(`day.${s.day}.title`);
    $('#clock-time').textContent = fmtClock(s.clock);
    const left = Math.max(0, s.sunset - s.clock);
    const meter = $('#clock-meter');
    meter.dataset.gaMin = String(s.startClock ?? 540);
    meter.dataset.gaMax = String(s.sunset);
    meter.dataset.gaThreshold = String(s.sunset);
    const level = left <= 150 ? 'danger' : left <= 240 ? 'caution' : 'ok';
    meter.dataset.gaLevel = level;
    const warning = $('#clock-warning');
    warning.hidden = level === 'ok';
    warning.textContent = level === 'danger' ? t('hud.warningSunset') : t('hud.minutesLeft', { minutes: Math.round(left / 10) * 10 });
    $('#stat-delivered').querySelector('b').textContent = `${s.orders.filter((o) => o.delivered).length}/${s.orders.length}`;
    $('#stat-delivered').setAttribute('aria-label', `${t('clip.title')} ${s.orders.filter((o) => o.delivered).length}/${s.orders.length}`);
    const st = K.api.status() === 'won' ? starsPreview(s) : 0;
    $('#stat-stars').querySelector('b').textContent = `${st}`;
    $('#stat-stars').setAttribute('aria-label', `${t('misc.stars', { n: st })}`);
    const coins = meta.coins + view.pendingCoins;
    $('#stat-coins').querySelector('b').textContent = `${coins}`;
    $('#stat-coins').setAttribute('aria-label', t('misc.coins', { n: coins }));
    const sound = $('#sound-btn');
    sound.classList.toggle('muted', !meta.settings.sound);
    sound.setAttribute('aria-pressed', meta.settings.sound ? 'true' : 'false');
    sound.setAttribute('aria-label', t('aria.sound'));
    sound.title = meta.settings.sound ? t('menu.on') : t('menu.off');
    $('#lang-btn').textContent = T.lang === 'ko-KR' ? 'EN' : '한';
    $('#lang-btn').setAttribute('aria-label', t('aria.language'));
    const icon = $('#sound-btn');
    if (meta.settings.sound) icon.classList.remove('muted'); else icon.classList.add('muted');
  }
  function starsPreview(s) {
    let n = 0;
    if (s.orders.every((o) => o.delivered)) n++;
    if (Math.min(...s.orders.map((o) => o.safety ?? 1)) >= .5) n++;
    if (Math.max(0, s.sunset - s.clock) >= 120) n++;
    return n;
  }
  function renderClipboard() {
    const s = state();
    $('#clip-count').textContent = `${s.orders.filter((o) => !o.delivered).length}`;
    const list = $('#order-list');
    const phone = window.matchMedia('(max-width: 860px)').matches;
    const shown = phone ? s.orders.filter((o) => !o.delivered).slice(0, 1) : s.orders;
    list.innerHTML = shown.map((o) => orderCard(o, s)).join('');
    for (const card of $$('.order-card', list)) {
      card.setAttribute('aria-pressed', String(card.classList.contains('selected')));
    }
    $('#order-list').setAttribute('aria-label', t('aria.orders'));
    const all = s.orders.every((o) => o.delivered);
    const safe = Math.min(...s.orders.map((o) => o.safety ?? 1)) >= .5;
    const spare = Math.max(0, s.sunset - s.clock) >= 120;
    const goal = $('#clip-goal');
    if (goal) {
      const done = [all, safe, spare];
      const crit = $$('.cg-crit', goal);
      crit.forEach((el, i) => el.classList.toggle('done', done[i]));
      goal.setAttribute('aria-label', `${t('clip.starGoal')}: ${done.map((v) => v ? '✓' : '·').join(' ')}`);
    }
  }
  function iconDestination(customer) {
    const roof = { bakery: '#c98b3e', library: '#5c8f9a', hill: '#7c8f5a', market: '#c98b3e', school: '#b95b45', festival: '#9e3b2b' }[customer] || '#b95b45';
    const sign = {
      bakery: `<ellipse cx="16" cy="19" rx="6" ry="3.6" fill="#d9a25c" stroke="#4a3a2a" stroke-width="1.2"/><path d="M12.5 19l1.6 2M16 18.4l1.6 2" stroke="#4a3a2a" stroke-width="1"/>`,
      library: `<path d="M11 16h10v6H11zM13 16v6M16 16v6M19 16v6" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1"/>`,
      hill: `<path d="M6 25c3-7 8-10 10-10s7 3 10 10z" fill="#a9b97c" stroke="#4a3a2a" stroke-width="1"/>`,
      market: `<path d="M9 16h14l-2 4H11z" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1"/><path d="M12 16l-1 4M16 16l-1 4M20 16l-1 4" stroke="#9e3b2b" stroke-width="2"/>`,
      school: `<path d="M16 7v8M16 7l6 2-6 2" fill="#9e3b2b" stroke="#4a3a2a" stroke-width="1"/>`,
      festival: `<path d="M9 25L16 9l7 16z" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.1"/><path d="M9 25L16 9v16z" fill="#9e3b2b" opacity=".7"/>`
    }[customer] || '';
    return `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 27V14l11-8 11 8v13z" fill="#f8eccf" stroke="#4a3a2a" stroke-width="1.5"/><path d="M2 15L16 3l14 12" fill="${roof}" stroke="#4a3a2a" stroke-width="1.5"/>${sign}</svg>`;
  }
  function hintArrow(hintKey) {
    const dir = { 'order.hint.southRiver': 180, 'order.hint.southBridge': 180, 'order.hint.westMarket': 270, 'order.hint.onHill': 0, 'order.hint.sunrise': 90, 'order.hint.eastMarket': 90, 'order.hint.nearFerry': 90, 'order.hint.northFestival': 0 }[hintKey] ?? 0;
    return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="#fbf2db" stroke="#4a3a2a" stroke-width="1.5"/><g transform="rotate(${dir} 16 16)"><path d="M16 8l6 9h-4v7h-4v-7h-4z" fill="#9e3b2b" stroke="#4a3a2a" stroke-width="1.1"/></g></svg>`;
  }
  function orderCard(o, s) {
    const dest = t('map.' + o.customer);
    const hint = t(o.hintKey);
    const pkg = t('package.' + o.package);
    const selected = view.selected === o.id;
    const low = (o.safety ?? 1) < .5;
    const isFirst = !o.delivered && s.orders.find((x) => !x.delivered)?.id === o.id;
    return `<button class="order-card ${o.delivered ? 'delivered' : ''} ${selected ? 'selected' : ''} ${isFirst && !o.delivered ? 'first' : ''}"
      data-ga-ui="order" data-order="${o.id}" aria-pressed="${selected}" aria-label="${esc(t('aria.order', { dest }) + ' · ' + pkg + ' · ' + hint)}">
      <span class="oc-pin"></span>
      <span class="oc-portrait">${portrait(o.customer)}</span>
      <span class="oc-main">
        <span class="oc-icons"><span class="oc-dest-icon">${iconDestination(o.customer)}</span><span class="oc-arrow">${hintArrow(o.hintKey)}</span></span>
        <span class="oc-dest">${esc(dest)}</span>
        <span class="oc-hint">${esc(hint)}</span>
      </span>
      <span class="oc-pack">${iconPackage(o.package)}<span class="pack-name">${esc(pkg)}</span></span>
      ${o.fragile ? `<span class="oc-condition" aria-label="${esc(low ? t('deliver.shaken') : t('deliver.safe'))}"><span class="cond-icon" aria-hidden="true">${iconShield(low)}</span><span class="bar"><i class="${low ? 'low' : ''}" style="width:${Math.round((o.safety ?? 1) * 100)}%"></i></span></span>` : ''}
      ${o.delivered ? `<span class="oc-stamp" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-11" fill="none" stroke="#9e3b2b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>` : ''}
    </button>`;
  }
  function renderRoutes() {
    const s = state();
    const st = status();
    const guide = guidedAction(s);
    const deliverSlot = $('#deliver-slot');
    deliverSlot.innerHTML = '';
    if (st === 'playing' && isCustomer(s.current)) {
      const matching = s.orders.find((o) => !o.delivered && o.customer === s.current);
      if (matching && window.matchMedia('(max-width: 860px)').matches) {
        deliverSlot.appendChild(deliverButton(matching, true, guide));
      }
      for (const order of s.orders) {
        if (order.delivered || order.customer === s.current) continue;
        deliverSlot.appendChild(deliverButton(order, false, guide));
      }
    }
    const list = $('#route-list');
    list.innerHTML = '';
    if (st === 'playing') {
      for (const e of K.def.meta.EDGES.filter((x) => x.from === s.current || x.to === s.current)) {
        list.appendChild(routeCard(e, s, guide));
      }
    }
    $('#deck-note').textContent = st === 'playing' ? t('route.warn') : t('coach.done');
    $('#route-list').setAttribute('aria-label', t('aria.routes'));
  }
  function isCustomer(id) { return !!node(id) && node(id).customer; }
  function deliverButton(order, matching, guide) {
    const dest = t('map.' + order.customer);
    const wrong = !matching;
    const btn = document.createElement('button');
    btn.className = `deliver-btn ${wrong ? 'warn' : 'pulse'}`;
    btn.dataset.gaAction = `deliver:${order.id}`;
    if (guide === `deliver:${order.id}`) btn.dataset.gaPrompt = guide;
    btn.setAttribute('aria-label', wrong ? t('aria.ask') : t('aria.deliver', { dest }));
    btn.innerHTML = `<span class="stamp-icon" aria-hidden="true">${iconStamp()}</span>
      <span>${esc(wrong ? t('deliver.ask') : t('deliver.deliver'))}</span>
      <span class="deliver-sub" data-ga-preview="${esc(wrong ? t('route.delta', { minutes: K.def.meta.WRONG_DOOR_COST }) : t('deliver.deliver') + ' · ' + dest)}" data-ga-impact="${wrong ? 'high' : 'low'}">
        ${wrong ? `<span data-ga-delta="clock" data-ga-value="${K.def.meta.WRONG_DOOR_COST}">${esc(t('route.delta', { minutes: K.def.meta.WRONG_DOOR_COST }))}</span>` : esc(dest)}
      </span>`;
    return btn;
  }
  function routeCard(e, s, guide) {
    const from = s.current;
    const to = e.from === from ? e.to : e.from;
    const blocked = e.from === from ? !directionAllowsView(e, e.from, e.to, s) : !directionAllowsView(e, e.to, e.from, s);
    const closed = s.closed.includes(e.id);
    const dead = !!e.deadEnd;
    const misaligned = s.rotation % 360 !== 0;
    const base = Math.round(e.length * (K.def.meta.TERRAIN[e.terrain] || 1) * weatherFactorView(s.weather, e.terrain) * 30);
    const delta = blocked ? 10 : base + (misaligned ? K.def.meta.ALIGN_PENALTY : 0);
    const time = blocked ? t('route.delta', { minutes: 10 }) : fmtRouteTime(delta);
    const name = t('map.' + to);
    const terrain = t('route.terrain.' + e.terrain);
    const dir = (s.oneWay && s.oneWay[e.id]) || e.oneWay;
    const oneWayBlocked = !!dir && blocked && !closed;
    const warn = closed ? t('route.closed') : oneWayBlocked ? t('route.oneWay') : blocked ? t('route.blocked') : dead ? t('route.deadEnd') : e.terrain === 'stairs' ? t('route.stairs') : '';
    const impact = delta < 40 ? 'low' : delta < 100 ? 'medium' : 'high';
    const previewText = blocked ? t('route.delta', { minutes: 10 }) : t('route.preview', { name, length: e.length, terrain, time });
    const el = document.createElement('button');
    el.className = `route-card ${blocked ? 'blocked' : ''} ${dead ? 'dead' : ''} ${e.terrain === 'stairs' ? 'stairs' : ''}`;
    el.dataset.gaAction = `move:${e.id}`;
    if (guide === `move:${e.id}`) el.dataset.gaPrompt = guide;
    el.dataset.gaImpact = impact;
    el.setAttribute('aria-label', `${name}, ${previewText}${warn ? ', ' + warn : ''}`);
    el.innerHTML = `<span class="rc-top"><span class="rc-icon">${iconTerrain(e.terrain)}</span><span class="rc-name">${esc(name)}</span></span>
      <span class="rc-preview" data-ga-preview="${esc(previewText)}" data-ga-impact="${impact}">
        <span class="rc-time" data-ga-delta="clock" data-ga-value="${delta}">${esc(time)}</span>
        ${warn ? `<span class="rc-alert" aria-label="${esc(warn)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z" fill="#9e3b2b" stroke="#4a3a2a" stroke-width="1.4"/><path d="M12 9v5M12 17.2v.3" stroke="#fbf2db" stroke-width="2" stroke-linecap="round"/></svg></span><span class="rc-warn ${blocked || closed ? 'closed' : dead ? 'dead' : ''}">${esc(warn)}</span>` : ''}
      </span>`;
    return el;
  }
  function directionAllowsView(e, from, to, s) {
    if (s.closed.includes(e.id)) return false;
    const dir = (s.oneWay && s.oneWay[e.id]) || e.oneWay;
    if (dir === 'forward' && !(e.from === from && e.to === to)) return false;
    if (dir === 'backward' && !(e.from === to && e.to === from)) return false;
    return true;
  }
  function weatherFactorView(weather, terrain) {
    return weather === 'rain' && K.def.meta.RAIN[terrain] ? K.def.meta.RAIN[terrain] : 1;
  }
  function renderCoach() {
    const s = state();
    $('#aunt-line').textContent = t(s.hintKey || 'aunt.intro');
  }
  function renderAunt() {
    const s = state();
    const line = t(s.hintKey || 'aunt.intro');
    $('#aunt-line').textContent = line;
  }
  function renderA11y() {
    const s = state();
    const here = t('map.' + s.current);
    const parts = [t('misc.here') + ': ' + here];
    const routes = [];
    for (const e of K.def.meta.EDGES.filter((x) => x.from === s.current || x.to === s.current)) {
      const to = e.from === s.current ? e.to : e.from;
      const blocked = !directionAllowsView(e, s.current, to, s);
      const base = blocked ? 10 : Math.round(e.length * (K.def.meta.TERRAIN[e.terrain] || 1) * weatherFactorView(s.weather, e.terrain) * 30) + (s.rotation % 360 ? K.def.meta.ALIGN_PENALTY : 0);
      routes.push(`${t('map.' + to)} ${fmtRouteTime(base)}${blocked ? ' ' + t('route.blocked') : ''}`);
    }
    parts.push(t('aria.routes') + ': ' + routes.join(', '));
    if (s.orders.some((o) => !o.delivered && o.customer === s.current)) parts.push(t('coach.deliver'));
    $('#a11y-route').textContent = parts.join('. ');
  }
  function renderFeedback(text, kind = '', confirmed = '') {
    const f = $('#feedback');
    clearTimeout(view.feedbackTimer);
    f.innerHTML = text ? `<div class="toast ${kind}" ${confirmed ? `data-ga-confirmed="${esc(confirmed)}"` : ''}>${esc(text)}</div>` : '';
    if (text) {
      view.feedbackTimer = setTimeout(() => { f.innerHTML = ''; }, 2600);
    }
  }
  function guidedAction(s) {
    if (s.day !== 1) return null;
    const bread = s.orders.find((o) => o.id === 'o1');
    if (!bread || bread.delivered) return null;
    if (s.current === 'depot' && s.turn === 0) return 'move:e-depot-bridge';
    if (s.current === 'bridge') return 'move:e-bridge-bakery';
    if (s.current === 'bakery') return 'deliver:o1';
    return null;
  }
  function announce(text) {
    const el = $('#sr-status');
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 20);
  }

  /* ————— actions ————— */
  const HOLD = { busy: false };
  function doAction(id) {
    if (HOLD.busy) return;
    if (view.overlay) return;
    if (status() !== 'playing') return;
    Sound.ensure();
    Sound.click();
    const ok = K.api.step(id);
    if (!ok) return;
  }
  function afterStep(action) {
    const s = state();
    const st = status();
    const evs = s.events || [];
    view.lastAction = action.id;
    view.pose = action.type === 'move' ? 'walk' : action.type === 'deliver' ? 'work' : action.type === 'rotate' ? 'work' : action.type === 'wait' ? 'react' : 'idle';
    view.poseRevision += 1;
    view.poseUntil = performance.now() + 700;
    renderAll();
    if (action.type === 'wait') {
      if (courierEl) {
        courierEl.classList.add('reacting');
        setTimeout(() => courierEl.classList.remove('reacting'), 500);
      }
    }
    const move = evs.find((e) => e.kind === 'move');
    if (move) {
      Sound.bell();
      animateWalk(move);
      if (move.misaligned) renderFeedback(t('aunt.misaligned'), 'warn', action.id);
      else renderFeedback(t('aunt.move'), '', action.id);
      announce(`${t('map.' + s.current)}. ${fmtClock(s.clock)}.`);
    }
    const rotate = evs.find((e) => e.kind === 'rotate');
    if (rotate) {
      Sound.paper();
      if (s.rotation === 0) renderFeedback(t('map.aligned'));
      announce(t(s.rotation === 0 ? 'map.aligned' : 'map.misaligned'));
    }
    const blocked = evs.find((e) => e.kind === 'blocked');
    if (blocked) {
      Sound.error();
      renderFeedback(t('aunt.blocked'), 'warn');
      shake();
      announce(t('aunt.blocked'));
    }
    const delivery = evs.find((e) => e.kind === 'delivery');
    if (delivery) {
      const order = s.orders.find((o) => o.id === delivery.order);
      view.pendingDeliveries.push(order.id);
      view.justDelivered = order.id;
      view.pendingCoins += 5;
      Sound.stamp();
      setTimeout(() => Sound.coin(), 100);
      ceremony();
      deliveryBurst(order.customer);
      renderFeedback(t('aunt.delivered'), '', action.id);
      if (FAST) {
        view.perfect.add(order.id);
        view.pendingCoins += 2;
      } else {
        openDelivery(order);
      }
      if (st !== 'playing') {
        scheduleResult(FAST ? 700 : 2600);
      }
    }
    const wrong = evs.find((e) => e.kind === 'wrong-door');
    if (wrong) {
      const order = s.orders.find((o) => o.id === wrong.order);
      const hint = order ? t(order.hintKey) : '';
      const who = order ? t('customer.' + order.customer) : '';
      Sound.error();
      shake();
      renderFeedback(t('deliver.wrongBody', { name: who, hint }), 'warn');
      announce(t('deliver.wrongBody', { name: who, hint }));
      if (st !== 'playing') scheduleResult();
    }
    if (action.type === 'wait') {
      announce(t('misc.minutes', { n: 10 }));
      if (st !== 'playing') scheduleResult();
    }
    if (st === 'lost' && !delivery) scheduleResult();
    if (st === 'won' && !delivery) scheduleResult(700);
    view.poseUntil = performance.now() + 700;
    setTimeout(() => {
      if (view.pose !== 'idle' && performance.now() >= view.poseUntil) {
        view.pose = 'idle'; view.poseRevision += 1;
      }
    }, 720);
  }
  function animateWalk(ev) {
    if (!courierEl) return;
    if (view.walkRaf) cancelAnimationFrame(view.walkRaf);
    view.walking = true;
    const d = MAP.paths.get(ev.edge);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.style.display = 'none';
    path.style.pointerEvents = 'none';
    document.getElementById('sheet').appendChild(path);
    const length = path.getTotalLength();
    const pointAt = (tt) => {
      const pt = path.getPointAtLength(length * clamp(tt, 0, 1));
      return { x: pt.x, y: pt.y };
    };
    const edgeObj = edge(ev.edge);
    const reverse = edgeObj.from !== ev.from;
    const start = performance.now();
    const dur = FAST ? 1 : Math.min(680, 300 + ev.minutes * 2);
    courierEl.classList.add('moving');
    const tick = (now) => {
      const p = clamp((now - start) / dur, 0, 1);
      const at = reverse ? 1 - p : p;
      const pt = pointAt(at);
      const ahead = pointAt(reverse ? at - .01 : at + .01);
      const angle = Math.atan2(ahead.y - pt.y, ahead.x - pt.x) * 180 / Math.PI;
      courierEl.setAttribute('transform', `translate(${pt.x} ${pt.y + 4}) rotate(${angle})`);
      if (p < 1) view.walkRaf = requestAnimationFrame(tick);
      else {
        view.walking = false;
        courierEl.classList.remove('moving');
        courierAt(state().current);
        view.walkRaf = 0;
        path.remove();
      }
    };
    view.walkRaf = requestAnimationFrame(tick);
  }
  function scheduleResult(delay = 1000) {
    clearTimeout(view.resultTimer);
    view.resultTimer = setTimeout(() => {
      if (status() !== 'playing') openResult();
    }, Math.max(0, delay));
  }
  function deliveryBurst(nodeId) {
    if (reduceMotion) return;
    const n = node(nodeId);
    const sheet = $('#sheet');
    if (!n || !sheet) return;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'delivery-burst');
    g.setAttribute('transform', `translate(${n.x} ${n.y})`);
    g.setAttribute('aria-hidden', 'true');
    const sparks = Array.from({ length: 9 }, (_, i) => `<circle class="db-spark" cx="0" cy="0" r="${2.2 + (i % 3) * .7}" data-a="${(i / 9) * Math.PI * 2}"/>`).join('');
    g.innerHTML = `<circle class="db-ring" cx="0" cy="0" r="16"/>${sparks}`;
    sheet.appendChild(g);
    const ring = g.querySelector('.db-ring');
    const dots = [...g.querySelectorAll('.db-spark')];
    const start = performance.now();
    const tick = (now) => {
      const p = clamp((now - start) / 760, 0, 1);
      const r = 16 + p * 62;
      if (ring) { ring.setAttribute('r', String(r)); ring.setAttribute('opacity', String(1 - p)); }
      for (const dot of dots) {
        const a = Number(dot.dataset.a) || 0;
        const d = 18 + p * (46 + (Number(dot.getAttribute('r')) || 2) * 5);
        dot.setAttribute('cx', String(Math.cos(a) * d));
        dot.setAttribute('cy', String(Math.sin(a) * d));
        dot.setAttribute('opacity', String(1 - p));
      }
      if (p < 1) requestAnimationFrame(tick); else g.remove();
    };
    requestAnimationFrame(tick);
  }
  function ceremony() {
    const el = $('#ceremony');
    el.innerHTML = `<svg viewBox="0 0 140 140" aria-hidden="true"><circle cx="70" cy="70" r="62" fill="#fbf2db" stroke="#9e3b2b" stroke-width="5"/><circle cx="70" cy="70" r="51" fill="none" stroke="#9e3b2b" stroke-width="2" stroke-dasharray="6 6"/><path d="M43 72l17 17 37-42" fill="none" stroke="#9e3b2b" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go');
    clearTimeout(view.ceremonyTimer);
    view.ceremonyTimer = setTimeout(() => { el.classList.remove('go'); el.innerHTML = ''; }, 1000);
  }
  function shake() {
    if (reduceMotion) return;
    const f = $('#map-frame');
    f.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }], { duration: 260, easing: 'ease-out' });
  }

  /* ————— delivery timing ————— */
  function openDelivery(order) {
    const safe = (order.safety ?? 1) >= .5;
    const slot = $('#delivery-slot');
    if (!slot) return;
    if (view.deliveryRaf) cancelAnimationFrame(view.deliveryRaf);
    clearTimeout(view.deliveryTimer);
    const session = (view.deliverySession || 0) + 1;
    view.deliverySession = session;
    slot.innerHTML = `<div class="delivery-card" data-overlay="delivery" role="region" aria-label="${esc(t('deliver.customerWaiting', { name: t('customer.' + order.customer) }))}">
      <button class="delivery-close" data-ga-ui="delivery-close" aria-label="${esc(t('misc.close'))}">×</button>
      <div class="delivery-scene">
        <div class="delivery-portrait">${portrait(order.customer)}</div>
        <div class="delivery-package">${iconPackage(order.package)}</div>
        <div class="delivery-bubble">${esc(t(order.package === 'cake' ? 'deliver.cakeWaiting' : 'deliver.arrived'))}</div>
      </div>
      <p class="timing-hint">${esc(t(order.package === 'cake' ? 'deliver.cakeHint' : 'deliver.hint'))}</p>
      <div class="timing">
        <div class="timing-track ${order.package === 'cake' ? 'cake' : ''}"><div class="timing-zone"></div><div class="timing-marker" id="timing-marker" style="left:0%"></div></div>
        <div class="delivery-result" id="delivery-result"></div>
      </div>
      <div class="delivery-actions">
        <button class="tap-btn" id="tap-btn" data-ga-ui="tap">${esc(t('deliver.tap'))}</button>
        <button class="paper-btn" data-ga-ui="auto">${esc(t('deliver.auto'))}</button>
      </div>
    </div>`;
    $('#clipboard').classList.add('delivering');
    slot.scrollIntoView({ block: 'nearest' });
    const marker = $('#timing-marker');
    const tap = $('#tap-btn');
    let pos = 0, raf = 0, done = false, start = performance.now();
    const speed = 1.15;
    const loop = (now) => {
      if (done) return;
      const elapsed = (now - start) / 1000;
      pos = .5 + .5 * Math.sin(elapsed * speed * Math.PI * 2);
      if (marker) marker.style.left = `${(pos * 100).toFixed(2)}%`;
      view.deliveryRaf = requestAnimationFrame(loop);
    };
    const close = () => {
      if (view.deliverySession !== session) return;
      if (view.deliveryRaf) cancelAnimationFrame(view.deliveryRaf);
      view.deliveryRaf = 0;
      clearTimeout(view.deliveryTimer);
      if ($('#delivery-slot')?.firstElementChild) $('#delivery-slot').innerHTML = '';
      $('#clipboard').classList.remove('delivering');
    };
    const finish = (perfect) => {
      if (done || view.deliverySession !== session) return;
      done = true;
      cancelAnimationFrame(view.deliveryRaf);
      if (perfect) {
        view.perfect.add(order.id);
        view.pendingCoins += 2;
        const result = $('#delivery-result');
        if (result) { result.textContent = t('deliver.perfect'); result.classList.remove('miss'); }
        Sound.star();
      } else {
        const result = $('#delivery-result');
        if (result) { result.textContent = safe ? t('deliver.ok') : t('deliver.late'); result.classList.add('miss'); }
      }
      if (tap) tap.disabled = true;
      setTimeout(close, 800);
    };
    const zoneLo = order.package === 'cake' ? .42 : .40;
    const zoneHi = order.package === 'cake' ? .62 : .64;
    tap?.addEventListener('click', () => { if (!done) finish(pos >= zoneLo && pos <= zoneHi); });
    slot.querySelector('[data-ga-ui="auto"]')?.addEventListener('click', () => finish(false));
    slot.querySelector('[data-ga-ui="delivery-close"]')?.addEventListener('click', () => { done = true; close(); });
    if (meta.settings.auto || reduceMotion) finish(false);
    else view.deliveryRaf = requestAnimationFrame(loop);
    view.deliveryTimer = setTimeout(() => finish(false), 2400);
  }

  /* ————— overlays ————— */
  function openOverlay(html, onClose) {
    view.overlay = true;
    view.lastFocus = document.activeElement;
    const root = $('#overlay-root');
    root.innerHTML = html;
    const overlay = root.querySelector('.overlay');
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && overlay.dataset.overlay !== 'result') closeOverlay();
    });
    const first = root.querySelector('button, [href], input, select, textarea');
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
    view.onClose = onClose || null;
  }
  function closeOverlay() {
    if (!view.overlay) return;
    const root = $('#overlay-root');
    const type = root.querySelector('.overlay')?.dataset.overlay;
    view.overlay = false;
    clearTimeout(view.deliveryTimer);
    root.innerHTML = '';
    if (view.returnToResult && type !== 'result' && status() !== 'playing' && view.resultHTML) {
      view.returnToResult = false;
      root.innerHTML = view.resultHTML;
      view.overlay = true;
      return;
    }
    view.returnToResult = false;
    if (view.lastFocus && view.lastFocus.focus) {
      try { view.lastFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    const cb = view.onClose; view.onClose = null;
    if (cb) cb();
  }
  function clearOverlay() {
    clearTimeout(view.deliveryTimer);
    clearTimeout(view.resultTimer);
    view.deliverySession = (view.deliverySession || 0) + 1;
    if (view.deliveryRaf) cancelAnimationFrame(view.deliveryRaf);
    view.deliveryRaf = 0;
    const deliverySlot = $('#delivery-slot');
    if (deliverySlot) deliverySlot.innerHTML = '';
    $('#clipboard').classList.remove('delivering');
    view.overlay = false;
    view.returnToResult = false;
    view.resultHTML = null;
    view.onClose = null;
    const root = $('#overlay-root');
    if (root) root.innerHTML = '';
  }
  function openBoard() {
    const s = state();
    const html = `<div class="overlay" data-overlay="board" role="dialog" aria-modal="true" aria-labelledby="board-title">
      <div class="sheet board-sheet">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <div class="board-head">
          <div class="board-portrait">${$('#clip-aunt .aunt-face')?.innerHTML || portrait('hill')}</div>
          <div><h2 id="board-title">${esc(t('board.title'))}</h2><p class="sub">${esc(t('board.subtitle'))}</p>
          <p style="margin:0">${esc(t(state().hintKey || 'aunt.intro'))}</p></div>
        </div>
        <div class="board-orders">${s.orders.map((o) => `<article class="board-order">
          <h3>${esc(t('map.' + o.customer))}</h3>
          <p class="bo-customer">${esc(t('customer.' + o.customer))}</p>
          <p class="bo-line">${iconPackage(o.package)} ${esc(t('package.' + o.package))}</p>
          <p class="bo-line" style="color:var(--red)">${esc(t(o.hintKey))}</p>
          <p class="bo-line">${o.fragile ? esc(t('board.fragile')) : esc(t('board.normal'))}</p>
        </article>`).join('')}</div>
        <p class="board-tip">${esc(t('board.tip'))}</p>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary big" data-ga-ui="close">${esc(t('board.start'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function openLegend() {
    const entries = ['bridge', 'river', 'hill', 'cobble', 'stairs', 'ferry', 'deadEnd', 'works', 'oneWay'];
    const iconFor = { bridge: 'bridge', river: 'ferry', hill: 'hill', cobble: 'cobble', stairs: 'stairs', ferry: 'ferry', deadEnd: 'dead-end', works: 'works', oneWay: 'one-way' };
    const html = `<div class="overlay" data-overlay="legend" role="dialog" aria-modal="true" aria-labelledby="legend-title">
      <div class="sheet wide">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="legend-title">${esc(t('legend.title'))}</h2>
        <p class="sub">${esc(t('legend.subtitle'))}</p>
        <div class="legend-grid">${entries.map((key) => `<div class="legend-card">
          <span class="legend-icon">${iconTerrain(iconFor[key])}</span>
          <div><h3>${esc(t(`legend.${key}.name`))}</h3><p>${esc(t(`legend.${key}.desc`))}</p></div>
        </div>`).join('')}</div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('legend.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function openScale() {
    const html = `<div class="overlay" data-overlay="scale" role="dialog" aria-modal="true" aria-labelledby="scale-title">
      <div class="sheet narrow">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="scale-title">${esc(t('scale.title'))}</h2>
        <p class="sub">${esc(t('scale.body'))}</p>
        <div class="scale-paper">
          <div class="scale-ruler" aria-hidden="true">${[0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100].map((x, i) => `<i class="${i % 2 ? '' : 'tall'}" style="left:${x}%"></i>${i % 2 === 0 ? `<span style="left:${x}%">${i / 2}</span>` : ''}`).join('')}</div>
          <div class="scale-row">${iconTerrain('flat')}${esc(t('scale.flat'))}</div>
          <div class="scale-row">${iconTerrain('hill')}${esc(t('scale.hill'))}</div>
          <div class="scale-row">${iconTerrain('cobble')}${esc(t('scale.cobble'))}</div>
          <div class="scale-row">${iconTerrain('stairs')}${esc(t('scale.stairs'))}</div>
          <p class="board-tip">${esc(t('scale.rain'))} ${esc(t('scale.note'))}</p>
        </div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('misc.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function openMenu() {
    if (view.resultShown && status() !== 'playing') view.returnToResult = true;
    const sound = meta.settings.sound, auto = meta.settings.auto;
    const html = `<div class="overlay" data-overlay="menu" role="dialog" aria-modal="true" aria-labelledby="menu-title">
      <div class="sheet">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="menu-title">${esc(t('menu.title'))}</h2>
        <div class="menu-list">
          <div class="menu-row"><span class="mr-icon">${iconPacket()}</span><span class="mr-text"><strong>${esc(t('menu.board'))}</strong><small>${esc(t(`day.${state().day}.title`))}</small></span><button class="paper-btn" data-ga-ui="board">${esc(t('menu.board'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconTerrain('bridge')}</span><span class="mr-text"><strong>${esc(t('menu.legend'))}</strong><small>${esc(t('legend.subtitle'))}</small></span><button class="paper-btn" data-ga-ui="legend">${esc(t('menu.legend'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconTerrain('flat')}</span><span class="mr-text"><strong>${esc(t('menu.scale'))}</strong><small>${esc(t('scale.body'))}</small></span><button class="paper-btn" data-ga-ui="scale">${esc(t('menu.scale'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconStar()}</span><span class="mr-text"><strong>${esc(t('menu.album'))}</strong><small>${esc(t('album.progress', { count: meta.fragments }))}</small></span><button class="paper-btn" data-ga-ui="album">${esc(t('menu.album'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconCoin()}</span><span class="mr-text"><strong>${esc(t('menu.shop'))}</strong><small>${esc(t('shop.balance', { coins: meta.coins }))}</small></span><button class="paper-btn" data-ga-ui="shop">${esc(t('menu.shop'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconTerrain('one-way')}</span><span class="mr-text"><strong>${esc(t('menu.days'))}</strong><small>${esc(t('days.subtitle'))}</small></span><button class="paper-btn" data-ga-ui="days">${esc(t('menu.days'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconPacket()}</span><span class="mr-text"><strong>${esc(t('menu.newspapers'))}</strong><small>${esc(t('newspapers.subtitle'))}</small></span><button class="paper-btn" data-ga-ui="newspapers">${esc(t('menu.newspapers'))}</button></div>
          <div class="menu-row"><span class="mr-icon">${iconCoin()}</span><span class="mr-text"><strong>${esc(t('menu.language'))}</strong><small>한국어 / English</small></span><span class="toggle"><button data-ga-ui="lang-ko" class="${T.lang === 'ko-KR' ? 'on' : ''}">한국어</button><button data-ga-ui="lang-en" class="${T.lang === 'en' ? 'on' : ''}">English</button></span></div>
          <div class="menu-row"><span class="mr-icon">${iconTerrain('one-way')}</span><span class="mr-text"><strong>${esc(t('menu.sound'))}</strong><small>${esc(t(sound ? 'menu.on' : 'menu.off'))}</small></span><span class="toggle"><button data-ga-ui="sound-on" class="${sound ? 'on' : ''}">${esc(t('menu.on'))}</button><button data-ga-ui="sound-off" class="${!sound ? 'on' : ''}">${esc(t('menu.off'))}</button></span></div>
          <div class="menu-row"><span class="mr-icon">${iconStar()}</span><span class="mr-text"><strong>${esc(t('menu.auto'))}</strong><small>${esc(t(auto ? 'menu.on' : 'menu.off'))}</small></span><span class="toggle"><button data-ga-ui="auto-on" class="${auto ? 'on' : ''}">${esc(t('menu.on'))}</button><button data-ga-ui="auto-off" class="${!auto ? 'on' : ''}">${esc(t('menu.off'))}</button></span></div>
          <div class="menu-row"><span class="mr-icon">${iconStamp()}</span><span class="mr-text"><strong>${esc(t('menu.updates'))}</strong><small>${esc(t('updates.subtitle'))}</small></span><button class="paper-btn" data-ga-ui="updates">${esc(t('menu.updates'))}</button></div>
        </div>
        <div class="menu-danger"><p>${esc(t('menu.resetConfirm'))}</p><button class="paper-btn" data-ga-ui="reset">${esc(t('menu.reset'))}</button></div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary big" data-ga-ui="close">${esc(t('menu.resume'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function openUpdates() {
    const list = (window.GA_UPDATES && (window.GA_UPDATES[T.lang] || window.GA_UPDATES.en)) || [];
    const html = `<div class="overlay" data-overlay="updates" role="dialog" aria-modal="true" aria-labelledby="updates-title">
      <div class="sheet">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="updates-title">${esc(t('updates.title'))}</h2>
        <p class="sub">${esc(t('updates.subtitle'))}</p>
        <div class="updates-list">${list.length ? list.map((day) => `<section class="update-day"><h3>${esc(day.date)}</h3><ul>${day.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></section>`).join('') : `<p>${esc(t('updates.empty'))}</p>`}</div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('updates.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function rankName(rank) { return t(`rank.${clamp(rank || 1, 1, 4)}`); }
  function customerList() { return ['bakery', 'library', 'hill', 'market', 'school', 'festival']; }
  function openAlbum() {
    if (view.resultShown && status() !== 'playing') view.returnToResult = true;
    const stamps = customerList().map((c) => {
      const got = meta.stamps.includes(c);
      return `<div class="stamp-cell ${got ? 'got' : ''}">${got ? `<span class="stamp-seal">${iconPackage({ bakery: 'bread', library: 'book', hill: 'flowers', market: 'fruit', school: 'poster', festival: 'flag' }[c])}</span>` : `<span class="locked">${esc(t('album.locked'))}</span>`}</div>`;
    }).join('');
    const cards = customerList().map((c) => {
      const got = meta.cards.includes(c);
      return `<div class="customer-card ${got ? '' : 'locked'}"><span class="cc-portrait">${got ? portrait(c) : ''}</span><div><h4>${esc(got ? t('customer.' + c) : t('misc.locked'))}</h4><p>${esc(got ? t('customer.hobby.' + c) : t('album.locked'))}</p></div></div>`;
    }).join('');
    const fragments = Array.from({ length: 6 }, (_, i) => {
      const got = i < meta.fragments;
      return `<div class="fragment ${got ? 'got' : ''}">${got ? `<svg viewBox="0 0 40 40"><path d="M4 6l14-3 4 14-13 4zM22 3l14 5-4 14-14-4zM4 22l13 4 4 12-14 1zM22 20l14 4-4 13-13-4z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>` : ''}</div>`;
    }).join('');
    const dayStars = Array.from({ length: DAY_COUNT }, (_, i) => i + 1).map((d) => `<div class="result-stat"><span class="rs-left">${iconStar()}<span>${esc(t(`day.${d}.title`))}</span></span><strong>${'★'.repeat(meta.stars[d] || 0)}${'☆'.repeat(3 - (meta.stars[d] || 0))}</strong></div>`).join('');
    const archive = Array.from({ length: DAY_COUNT }, (_, i) => i + 1).map((d) => {
      const entry = meta.newspapers[d];
      if (!entry) return `<div class="news-card locked"><h4>${esc(t(`day.${d}.title`))}</h4><p>${esc(t('album.locked'))}</p></div>`;
      return `<button class="news-card" data-ga-ui="newspaper" data-day="${d}"><h4>${esc(t(`day.${d}.title`))}</h4><p>${'★'.repeat(entry.stars || 0)}${'☆'.repeat(3 - (entry.stars || 0))} · ${entry.delivered}/${entry.total} · +${entry.coins}</p><span>${esc(t('album.readNewspaper'))}</span></button>`;
    }).join('');
    const ghostRows = Array.from({ length: DAY_COUNT }, (_, i) => i + 1).filter((d) => meta.ghosts[d]).map((d) => `<div class="ghost-row"><span>${esc(t(`day.${d}.title`))}</span><strong>${'★'.repeat(meta.ghosts[d].stars || 0)}${'☆'.repeat(3 - (meta.ghosts[d].stars || 0))} · ${fmtDuration(meta.ghosts[d].minutes || 0)}</strong></div>`).join('');
    const html = `<div class="overlay" data-overlay="album" role="dialog" aria-modal="true" aria-labelledby="album-title">
      <div class="sheet wide">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="album-title">${esc(t('album.title'))}</h2>
        <p class="sub">${esc(t('album.subtitle'))}</p>
        <div class="album-section"><h3>${esc(t('album.rank'))}</h3><div class="rank-badge"><span class="rb-medal">${iconStar()}</span><strong>${esc(rankName(meta.rank))}</strong></div></div>
        <div class="album-section"><h3>${esc(t('album.stamps'))} <small>${esc(t('album.collected', { count: meta.stamps.length }))}</small></h3><div class="stamp-grid">${stamps}</div></div>
        <div class="album-section"><h3>${esc(t('album.cards'))} <small>${esc(t('album.collected', { count: meta.cards.length }))}</small></h3><div class="card-grid">${cards}</div></div>
        <div class="album-section"><h3>${esc(t('album.fragments'))} <small>${esc(t('album.progress', { count: meta.fragments }))}</small></h3><div class="fragment-row">${fragments}</div></div>
        <div class="album-section"><h3>${esc(t('album.best'))}</h3><div class="result-side">${dayStars}</div></div>
        <div class="album-section"><h3>${esc(t('album.newspapers'))}</h3><div class="news-grid">${archive}</div></div>
        <div class="album-section"><h3>${esc(t('album.ghosts'))}</h3>${ghostRows ? `<div class="ghost-list">${ghostRows}</div>` : `<p class="sub">${esc(t('album.noGhosts'))}</p>`}</div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('album.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }

  function openShop() {
    const cards = SHOP_ITEMS.map((item) => {
      const owned = ownsItem(item.id);
      const equipped = meta.outfit === item.id;
      const canBuy = meta.coins >= item.price;
      return `<article class="shop-card ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''}">
        <span class="shop-icon">${iconShop(item.id)}</span>
        <div class="shop-copy"><h3>${esc(t('shop.item.' + item.id + '.name'))}</h3><p>${esc(t('shop.item.' + item.id + '.desc'))}</p></div>
        <div class="shop-buy-row">
          <span class="shop-price">${owned ? esc(t('shop.owned')) : `${iconCoin()} ${item.price}`}</span>
          <button class="paper-btn ${equipped ? 'primary' : ''}" data-ga-ui="${equipped ? 'shop-off' : owned ? 'shop-equip' : 'shop-buy'}" data-item="${item.id}" ${owned || canBuy ? '' : 'disabled'} aria-label="${esc(t(equipped ? 'shop.equipped' : owned ? 'shop.equip' : 'shop.buy') + ' ' + t('shop.item.' + item.id + '.name'))}">${esc(t(equipped ? 'shop.equipped' : owned ? 'shop.equip' : canBuy ? 'shop.buy' : 'shop.needCoins'))}</button>
        </div>
      </article>`;
    }).join('');
    const html = `<div class="overlay" data-overlay="shop" role="dialog" aria-modal="true" aria-labelledby="shop-title">
      <div class="sheet wide">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="shop-title">${esc(t('shop.title'))}</h2>
        <p class="sub">${esc(t('shop.subtitle'))}</p>
        <div class="shop-balance">${iconCoin()}<strong>${esc(t('shop.balance', { coins: meta.coins }))}</strong><span>${esc(t('shop.noStats'))}</span></div>
        <div class="shop-grid">${cards}</div>
        <div class="overlay-actions"><button class="paper-btn" data-ga-ui="shop-off">${esc(t('shop.none'))}</button><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('misc.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function buyShop(id) {
    const item = shopItem(id);
    if (!item) return;
    Sound.ensure();
    if (ownsItem(id)) {
      meta.outfit = id;
    } else if (meta.coins >= item.price) {
      meta.coins -= item.price;
      meta.shop.push(id);
      meta.outfit = id;
      Sound.coin();
    } else {
      renderFeedback(t('shop.needCoins'), 'warn');
      return;
    }
    saveMeta();
    applyOutfit();
    renderHUD();
    openShop();
  }
  function equipShop(id) {
    if (!ownsItem(id)) return;
    meta.outfit = id;
    saveMeta();
    applyOutfit();
    openShop();
  }
  function unequipShop() {
    meta.outfit = 'none';
    saveMeta();
    applyOutfit();
    openShop();
  }
  function openDays() {
    const cards = Array.from({ length: DAY_COUNT }, (_, i) => i + 1).map((d) => {
      const unlocked = d <= (meta.unlockedDay || 1);
      const stars = meta.stars[d] || 0;
      return `<button class="day-card ${unlocked ? '' : 'locked'}" data-ga-ui="start-day" data-day="${d}" ${unlocked ? '' : 'disabled'} aria-label="${esc(`${t('hud.day', { day: d })} ${t('day.' + d + '.title')} ${unlocked ? t('days.play') : t('days.locked')}`)}">
        <span class="dc-num">${d}</span>
        <span class="dc-copy"><strong>${esc(t('day.' + d + '.title'))}</strong><small>${unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : esc(t('days.locked'))}</small></span>
        <span class="dc-go">${unlocked ? '→' : '·'}</span>
      </button>`;
    }).join('');
    const html = `<div class="overlay" data-overlay="days" role="dialog" aria-modal="true" aria-labelledby="days-title">
      <div class="sheet">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="days-title">${esc(t('days.title'))}</h2>
        <p class="sub">${esc(t('days.subtitle'))}</p>
        <div class="day-grid">${cards}</div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('misc.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function openNewspapers() {
    const cards = Array.from({ length: DAY_COUNT }, (_, i) => i + 1).map((d) => {
      const entry = meta.newspapers[d];
      if (!entry) return `<div class="news-card locked"><h4>${esc(t('day.' + d + '.title'))}</h4><p>${esc(t('album.locked'))}</p></div>`;
      return `<button class="news-card" data-ga-ui="newspaper" data-day="${d}"><h4>${esc(t('day.' + d + '.title'))}</h4><p>${'★'.repeat(entry.stars || 0)}${'☆'.repeat(3 - (entry.stars || 0))} · ${entry.delivered}/${entry.total} · +${entry.coins}</p><span>${esc(t('album.readNewspaper'))}</span></button>`;
    }).join('');
    const html = `<div class="overlay" data-overlay="newspapers" role="dialog" aria-modal="true" aria-labelledby="newspapers-title">
      <div class="sheet wide">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <h2 id="newspapers-title">${esc(t('newspapers.title'))}</h2>
        <p class="sub">${esc(t('newspapers.subtitle'))}</p>
        <div class="news-grid">${cards}</div>
        <div class="overlay-actions"><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('misc.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }
  function openNewspaper(day) {
    const entry = meta.newspapers[day];
    if (!entry) return;
    const pseudo = {
      path: entry.route || [],
      orders: (entry.customers || []).map((customer, i) => ({ id: 'a' + i, customer, delivered: true })),
      current: entry.route && entry.route.length ? entry.route[entry.route.length - 1].to : 'depot'
    };
    const headline = entry.lost ? t('result.lost') : entry.stars >= 3
      ? t('result.perfect', { name: t('misc.you'), count: entry.delivered })
      : entry.stars === 2 ? t('result.safe', { name: t('misc.you') }) : t('result.rushed', { name: t('misc.you') });
    const html = `<div class="overlay result-overlay" data-overlay="newspaper" role="dialog" aria-modal="true" aria-labelledby="archive-title">
      <div class="newspaper">
        <button class="close-x" data-ga-ui="close" aria-label="${esc(t('misc.close'))}">×</button>
        <div class="masthead"><div class="kicker">${esc(t('result.kicker'))}</div><h2 id="archive-title">${esc(t('result.kicker'))}</h2><div class="dateline"><span>${esc(t('result.dateline', { day }))}</span><span>${esc(t('day.' + day + '.title'))}</span></div></div>
        <p class="headline ${entry.lost ? 'lost' : ''}">${esc(headline)}</p>
        <div class="result-grid">
          <div><div class="route-paper">${buildMiniMap(pseudo)}</div><p class="route-caption">${esc(t('result.route'))}</p></div>
          <div class="result-side">
            <div class="stars-line">${[1, 2, 3].map((i) => `<span class="big-star ${i <= entry.stars ? 'on' : ''}">${iconStar(i <= entry.stars)}</span>`).join('')}</div>
            <div class="result-stat"><span class="rs-left">${iconPacket()}<span>${esc(t('result.delivered', { done: entry.delivered, total: entry.total }))}</span></span><strong>${entry.delivered}/${entry.total}</strong></div>
            <div class="result-stat"><span class="rs-left">${iconCoin()}<span>${esc(t('result.coins', { coins: entry.coins }))}</span></span><strong>+${entry.coins}</strong></div>
          </div>
        </div>
        <div class="overlay-actions"><button class="paper-btn" data-ga-ui="newspapers">${esc(t('newspapers.title'))}</button><span class="spacer"></span><button class="paper-btn primary" data-ga-ui="close">${esc(t('misc.close'))}</button></div>
      </div>
    </div>`;
    openOverlay(html);
  }

  /* ————— result ————— */
  function openResult() {
    if (view.resultShown) return;
    view.resultShown = true;
    if (view.deliveryRaf) cancelAnimationFrame(view.deliveryRaf);
    view.deliveryRaf = 0;
    clearTimeout(view.deliveryTimer);
    const deliverySlot = $('#delivery-slot');
    if (deliverySlot) deliverySlot.innerHTML = '';
    $('#clipboard').classList.remove('delivering');
    const s = state();
    const st = status();
    const stars = st === 'won' ? starsFor(s) : 0;
    const delivered = s.orders.filter((o) => o.delivered);
    const perfect = view.pendingDeliveries.filter((id) => view.perfect.has(id)).length;
    const dayCoins = delivered.length * 5 + perfect * 2 + stars * 3;
    const newStamps = [];
    for (const o of delivered) {
      if (!meta.stamps.includes(o.customer)) { meta.stamps.push(o.customer); newStamps.push(o.customer); }
      if (!meta.cards.includes(o.customer)) meta.cards.push(o.customer);
    }
    meta.coins += dayCoins;
    const routeSnapshot = s.path.map((step) => ({ edge: step.edge, from: step.from, to: step.to, minutes: step.minutes }));
    meta.newspapers[s.day] = {
      day: s.day, stars, delivered: delivered.length, total: s.orders.length,
      coins: dayCoins, customers: delivered.map((o) => o.customer),
      route: routeSnapshot, lost: st === 'lost'
    };
    if (st === 'won') {
      meta.stars[s.day] = Math.max(meta.stars[s.day] || 0, stars);
      meta.fragments = Math.max(meta.fragments, Math.min(6, s.day));
      meta.unlockedDay = Math.max(meta.unlockedDay, Math.min(DAY_COUNT, s.day + 1));
      meta.best[s.day] = Math.max(meta.best[s.day] || 0, stars);
      const elapsed = Math.max(0, s.clock - (s.startClock ?? 540));
      const oldGhost = meta.ghosts[s.day];
      if (!oldGhost || stars > (oldGhost.stars || 0) || (stars === (oldGhost.stars || 0) && elapsed < (oldGhost.minutes || Infinity))) {
        meta.ghosts[s.day] = { stars, minutes: elapsed, path: routeSnapshot };
      }
      meta.rank = rankFor(meta);
    }
    if (s.day === 6 && st === 'won') meta.seen.festival = true;
    meta.plays += 1;
    meta.lastDay = s.day;
    saveMeta();
    view.pendingCoins = 0;
    honorSound(st === 'won' ? 'star' : 'error');
    const headline = st === 'lost' ? t('result.lost')
      : s.day === 6 ? t('result.festivalHeadline')
      : stars >= 3 ? t('result.perfect', { name: t('misc.you'), count: delivered.length })
      : stars === 2 ? t('result.safe', { name: t('misc.you') })
      : t('result.rushed', { name: t('misc.you') });
    const lostCause = st === 'lost'
      ? `<p class="sub" data-ga-cause="clock" style="text-align:center;color:var(--red);font-weight:700">${esc(t('result.lostCause'))}</p>` : '';
    const comments = delivered.map((o) => `<div class="comment"><span class="c-portrait">${portrait(o.customer)}</span><span class="c-name">${esc(t('customer.' + o.customer))}</span><span class="c-line">${esc(t('result.comment.' + o.customer))}</span></div>`).join('');
    const nextKey = st === 'won' && s.day < DAY_COUNT ? `result.next.${s.day}` : null;
    const teaser = nextKey ? `<div class="next-teaser"><strong>${esc(t('result.next'))}</strong> ${esc(t(nextKey))}</div>`
      : st === 'won' ? `<div class="next-teaser"><strong>${esc(t('result.chapterEnd'))}</strong> ${esc(t('result.chapterNext'))}</div>`
      : `<div class="next-teaser">${esc(t('result.noStars'))}</div>`;
    const festivalFinale = st === 'won' && s.day === 6 ? `<div class="festival-finale">
      <div class="ff-lights" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
      <h3>${esc(t('result.festivalTitle'))}</h3>
      <p>${esc(t('result.festivalBody'))}</p>
      <div class="ff-flags" aria-hidden="true">${Array.from({ length: 5 }, (_, i) => `<span style="--i:${i}"></span>`).join('')}</div>
    </div>` : '';
    const buttons = st === 'lost'
      ? `<button class="paper-btn primary big next-btn pulse" data-ga-ui="retry" data-ga-restart>${esc(t('result.retry'))}</button>
         <button class="paper-btn" data-ga-ui="album">${esc(t('result.album'))}</button>
         <button class="paper-btn" data-ga-ui="menu">${esc(t('result.menu'))}</button>`
      : s.day < DAY_COUNT
        ? `<button class="paper-btn primary big next-btn pulse" data-ga-ui="nextDay">${esc(t('result.nextDay'))}</button>
           <button class="paper-btn" data-ga-ui="retry" data-ga-restart>${esc(t('result.retry'))}</button>
           <button class="paper-btn" data-ga-ui="album">${esc(t('result.album'))}</button>`
        : `<button class="paper-btn primary big next-btn pulse" data-ga-ui="retry" data-ga-restart>${esc(t('result.retry'))}</button>
           <button class="paper-btn" data-ga-ui="album">${esc(t('result.album'))}</button>
           <button class="paper-btn" data-ga-ui="menu">${esc(t('result.menu'))}</button>`;
    const stampMarks = delivered.map((o) => `<span class="stamp-seal" title="${esc(t('stamp.' + o.customer))}">${iconPackage({ bakery: 'bread', library: 'book', hill: 'flowers', market: 'fruit', school: 'poster', festival: 'flag' }[o.customer])}</span>`).join('');
    const html = `<div class="overlay result-overlay" data-overlay="result" role="dialog" aria-modal="true" aria-labelledby="result-title">
      ${stars >= 3 ? `<div class="confetti" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="left:${(i * 5.4 + 3) % 100}%;animation-delay:${(i % 7) * .12}s;background:${['#c98b3e', '#9e3b2b', '#3f7d86', '#6f8353'][i % 4]}"></i>`).join('')}</div>` : ''}
      <div class="newspaper">
        <div class="masthead">
          <div class="kicker">${esc(t('result.kicker'))}</div>
          <h2 id="result-title">${esc(t('result.kicker'))}</h2>
          <div class="dateline"><span>${esc(t('result.dateline', { day: s.day }))}</span><span>${esc(t(`day.${s.day}.title`))}</span></div>
        </div>
        <p class="headline ${st === 'lost' ? 'lost' : ''}">${esc(headline)}</p>
        ${lostCause}
        ${festivalFinale}
        <div class="result-grid">
          <div>
            <div class="route-paper">${buildMiniMap(s)}</div>
            <p class="route-caption">${esc(t('result.route'))}</p>
          </div>
          <div class="result-side">
            <div class="stars-line">${[1, 2, 3].map((i) => `<span class="big-star ${i <= stars ? 'on' : ''}">${iconStar(i <= stars)}</span>`).join('')}</div>
            <div class="result-stat"><span class="rs-left">${iconPacket()}<span>${esc(t('result.delivered', { done: delivered.length, total: s.orders.length }))}</span></span><strong>${delivered.length}/${s.orders.length}</strong></div>
            <div class="result-stat"><span class="rs-left">${iconCoin()}<span>${esc(t('result.coins', { coins: dayCoins }))}</span></span><strong>+${dayCoins}</strong></div>
            <div class="result-stat"><span class="rs-left">${iconStamp()}<span>${esc(t('result.stamps', { count: delivered.length }))}</span></span><strong>${delivered.length}</strong></div>
            <div class="rank-line">${esc(t('result.rankUp', { rank: rankName(meta.rank) }))}</div>
            ${newStamps.length ? `<div class="stamp-grid" style="grid-template-columns:repeat(${Math.min(6, newStamps.length)},1fr)">${stampMarks}</div>` : ''}
          </div>
        </div>
        ${comments ? `<div class="comments"><strong style="font-size:18px">${esc(t('result.comments'))}</strong>${comments}</div>` : ''}
        ${teaser}
        <div class="result-actions">${buttons}</div>
      </div>
    </div>`;
    view.resultHTML = html;
    view.returnToResult = false;
    openOverlay(html);
    if (st === 'won') Sound.star();
  }
  function starsFor(s) {
    let n = 1;
    if (Math.min(...s.orders.map((o) => o.safety ?? 1)) >= .5) n += 1;
    if (Math.max(0, s.sunset - s.clock) >= 120) n += 1;
    return n;
  }
  function rankFor(m) {
    const completed = Object.keys(m.stars || {}).filter((d) => (m.stars[d] || 0) > 0).length;
    if (completed >= 6) return 4;
    if (completed >= 5) return 3;
    if (completed >= 3) return 2;
    return 1;
  }
  function honorSound(kind) {
    if (kind === 'star') setTimeout(() => Sound.star(), 120);
    else Sound.error();
  }
  function buildMiniMap(s) {
    const roads = K.def.meta.EDGES.map((e) => {
      const p = roadPath(e);
      const active = s.path.some((step) => step.edge === e.id);
      return `<path d="${p.d}" fill="none" stroke="${active ? '#9e3b2b' : '#b9a585'}" stroke-width="${active ? 5 : 3}" stroke-linecap="round" opacity="${active ? .9 : .6}"/>`;
    }).join('');
    const stamps = s.orders.filter((o) => o.delivered).map((o) => {
      const n = node(o.customer);
      return `<circle cx="${n.x}" cy="${n.y}" r="20" fill="#fbf2db" stroke="#9e3b2b" stroke-width="4"/><circle cx="${n.x}" cy="${n.y}" r="13" fill="none" stroke="#9e3b2b" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    }).join('');
    const current = node(s.current);
    return `<svg viewBox="60 0 880 780" role="img" aria-label="${esc(t('result.route'))}">
      <rect x="70" y="8" width="820" height="764" rx="6" fill="#f4e7c8" stroke="#8c734c" stroke-width="3"/>
      <path d="M100 404c120-20 236 24 358 6 124-18 238-22 442 4v72c-194-22-306-16-430 2-124 18-246-24-370-4z" fill="#bad8d2" stroke="#7ba7a3" stroke-width="2"/>
      ${roads}
      ${stamps}
      <circle cx="${current.x}" cy="${current.y}" r="13" fill="#c98b3e" stroke="#2f3a33" stroke-width="3"/>
    </svg>`;
  }

  /* ————— day flow ————— */
  function clampDay(n) { return clamp(Number(n) || 1, 1, DAY_COUNT); }
  function startDay(day, seed) {
    const d = clampDay(day);
    const s = Number(seed) || Number(params.get('seed')) || 1;
    clearTimeout(view.resultTimer);
    if (view.walkRaf) { cancelAnimationFrame(view.walkRaf); view.walkRaf = 0; }
    view.walking = false;
    view.pose = 'idle';
    view.poseRevision += 1;
    view.ambientEpoch = performance.now();
    view.pendingCoins = 0;
    view.perfect.clear();
    view.pendingDeliveries = [];
    view.justDelivered = null;
    view.resultShown = false;
    view.dayStart = d;
    clearOverlay();
    K.api.reset(s >>> 0);
    K.def.env.setup(K.S, { spec: { day: d } });
    K.api.restore(K.api.snapshot());
    meta.lastDay = d;
    saveMeta();
    renderAll();
    applyOutfit();
    Sound.rain(state().weather === 'rain');
    announce(`${t('hud.day', { day: d })} ${t(`day.${d}.title`)}. ${t('aunt.intro')}`);
  }
  function retryDay() {
    const d = state().day;
    closeOverlay();
    view.resultShown = false;
    startDay(d, (state().seed + 1) >>> 0);
  }
  function nextDay() {
    const d = Math.min(DAY_COUNT, state().day + 1);
    closeOverlay();
    view.resultShown = false;
    startDay(d, (state().seed + 1) >>> 0);
  }
  function selectOrder(id) {
    view.selected = view.selected === id ? null : id;
    renderClipboard();
    renderMap();
    const order = state().orders.find((o) => o.id === id);
    if (order) announce(`${t('map.' + order.customer)} ${t(order.hintKey)}`);
  }
  async function toggleLang(next) {
    const value = next || (T.lang === 'ko-KR' ? 'en' : 'ko-KR');
    closeOverlay();
    await T.setLang(value);
    buildMap();
    renderAll();
    if (value === 'en') announce('English');
    else announce('한국어');
  }
  function toggleSound(value) {
    meta.settings.sound = typeof value === 'boolean' ? value : !meta.settings.sound;
    saveMeta();
    Sound.ensure();
    Sound.setEnabled(meta.settings.sound);
    if (meta.settings.sound) Sound.click();
    Sound.rain(state() && state().weather === 'rain');
    renderHUD();
    if (view.overlay) { const type = $('#overlay-root .overlay')?.dataset.overlay; if (type === 'menu') { closeOverlay(); openMenu(); } }
  }
  function toggleAuto(value) {
    meta.settings.auto = typeof value === 'boolean' ? value : !meta.settings.auto;
    saveMeta();
    if (view.overlay) { const type = $('#overlay-root .overlay')?.dataset.overlay; if (type === 'menu') { closeOverlay(); openMenu(); } }
  }
  function resetSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem('map-courier.lang');
    } catch { /* ignore */ }
    meta = clone(DEFAULT_META);
    closeOverlay();
    applyOutfit();
    startDay(1, 1);
  }

  /* ————— UI event routing ————— */
  document.addEventListener('click', (e) => {
    const ui = e.target.closest('[data-ga-ui]');
    if (ui) {
      const what = ui.dataset.gaUi;
      if (['close'].includes(what)) { e.preventDefault(); closeOverlay(); return; }
      if (what === 'menu') { e.preventDefault(); openMenu(); return; }
      if (what === 'board') { e.preventDefault(); openBoard(); return; }
      if (what === 'legend') { e.preventDefault(); openLegend(); return; }
      if (what === 'scale') { e.preventDefault(); openScale(); return; }
      if (what === 'album') { e.preventDefault(); openAlbum(); return; }
      if (what === 'shop') { e.preventDefault(); openShop(); return; }
      if (what === 'shop-buy') { e.preventDefault(); buyShop(ui.dataset.item); return; }
      if (what === 'shop-equip') { e.preventDefault(); equipShop(ui.dataset.item); return; }
      if (what === 'shop-off') { e.preventDefault(); unequipShop(); return; }
      if (what === 'days') { e.preventDefault(); openDays(); return; }
      if (what === 'start-day') { e.preventDefault(); closeOverlay(); startDay(Number(ui.dataset.day), (state().seed + 1) >>> 0); return; }
      if (what === 'newspapers') { e.preventDefault(); openNewspapers(); return; }
      if (what === 'newspaper') { e.preventDefault(); openNewspaper(Number(ui.dataset.day)); return; }
      if (what === 'updates') { e.preventDefault(); openUpdates(); return; }
      if (what === 'sound') { e.preventDefault(); toggleSound(); return; }
      if (what === 'lang') { e.preventDefault(); toggleLang(); return; }
      if (what === 'lang-ko') { e.preventDefault(); toggleLang('ko-KR'); return; }
      if (what === 'lang-en') { e.preventDefault(); toggleLang('en'); return; }
      if (what === 'sound-on') { e.preventDefault(); toggleSound(true); return; }
      if (what === 'sound-off') { e.preventDefault(); toggleSound(false); return; }
      if (what === 'auto-on') { e.preventDefault(); toggleAuto(true); return; }
      if (what === 'auto-off') { e.preventDefault(); toggleAuto(false); return; }
      if (what === 'reset') { e.preventDefault(); resetSave(); return; }
      if (what === 'retry' || what === 'restart') { e.preventDefault(); retryDay(); return; }
      if (what === 'nextDay' || what === 'start') { e.preventDefault(); nextDay(); return; }
      if (what === 'order') { e.preventDefault(); selectOrder(ui.dataset.order); return; }
      if (what === 'tap') { return; }
      if (what === 'auto') { return; }
    }
    const action = e.target.closest('[data-ga-action]');
    if (action) {
      e.preventDefault();
      doAction(action.dataset.gaAction);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && view.overlay) {
      const type = $('#overlay-root .overlay')?.dataset.overlay;
      if (type !== 'result') closeOverlay();
      return;
    }
    if (view.overlay) return;
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); doAction(e.shiftKey ? 'rotate-ccw' : 'rotate-cw'); }
  });
  // The order cards are buttons; Enter/Space click works natively.
  // Rotate the map's clickable roads through pointer events too (SVG path click already bound).

  /* ————— boot ————— */
  async function boot() {
    T = await window.GAI18n;
    t = (key, vars) => T(key, vars);
    K = window.GAKernel(window.GAME_RULES);
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduceMotion = motionQuery.matches;
    FAST = params.has('fast') || reduceMotion;
    if (reduceMotion) document.documentElement.dataset.fast = '1';
    motionQuery.addEventListener?.('change', (event) => {
      reduceMotion = event.matches;
      if (event.matches) {
        FAST = true;
        document.documentElement.dataset.fast = '1';
        if (view.walkRaf) { cancelAnimationFrame(view.walkRaf); view.walkRaf = 0; view.walking = false; }
        courierAt(state() ? state().current : 'depot');
      } else {
        delete document.documentElement.dataset.fast;
      }
    });
    Sound.setEnabled(meta.settings.sound);
    K.on((ev, action) => {
      if (ev === 'reset') {
        clearOverlay();
        view.pendingCoins = 0;
        view.pendingDeliveries = [];
        view.perfect.clear();
        view.justDelivered = null;
        view.resultShown = false;
        if (view.walkRaf) { cancelAnimationFrame(view.walkRaf); view.walkRaf = 0; }
        view.walking = false;
        view.pose = 'idle';
        view.poseRevision += 1;
        view.ambientEpoch = performance.now();
        renderAll();
        if (state()) courierAt(state().current);
        return;
      }
      if (ev === 'restore') { clearOverlay(); renderAll(); return; }
      if (ev === 'step') afterStep(action);
    });
    buildMap();
    const initial = clampDay(Number(params.get('day')) || meta.lastDay || 1);
    window.__GA__ = K.api;
    window.__GA__.startDay = startDay;
    window.__GA__.day = () => state().day;
    window.__GA__.meta = () => clone(meta);
    window.__GA_LIFE__ = function () {
      if (!courierEl || !state()) return { actors: [] };
      const world = $('#world');
      const wr = world.getBoundingClientRect();
      const r = courierEl.getBoundingClientRect();
      if (!r.width || !r.height) return { actors: [] };
      return { actors: [{
        id: 'narae', role: 'player',
        x: r.left + r.width / 2 - wr.left, y: r.top - wr.top,
        height: Math.max(24, r.height), state: view.pose,
        revision: view.poseRevision, action: view.lastAction || 'idle'
      }] };
    };
    startDay(initial, Number(params.get('seed')) || 1);
    document.body.addEventListener('pointerdown', () => Sound.ensure(), { once: true });
    window.addEventListener('resize', () => {
      if (state()) { renderMap(); renderCoach(); }
      applyViewbox();
    });
    applyViewbox();
    requestAnimationFrame(function loop(now) {
      if (view.pose !== 'idle' && now > view.poseUntil) { view.pose = 'idle'; view.poseRevision += 1; }
      ambientTick(now);
      requestAnimationFrame(loop);
    });
  }
  function ambientTick(now) {
    if (reduceMotion || document.hidden) return;
    const t = (now - (view.ambientEpoch || 0)) / 1000;
    const boat = $('.paper-boat');
    if (boat) {
      const bx = 430 + Math.sin(t / 2.7) * 14;
      const by = 442 + Math.sin(t / 1.9) * 2;
      boat.setAttribute('transform', `translate(${bx} ${by})`);
    }
    const leaves = $$('.ambient-leaf');
    leaves.forEach((leaf, index) => {
      const x = Number(leaf.dataset.x) || 0;
      const y = Number(leaf.dataset.y) || 0;
      const p = t + index * 1.7;
      leaf.setAttribute('transform', `translate(${x + Math.sin(p * .9 + index) * 7} ${y + Math.cos(p * .7 + index) * 3}) rotate(${Math.sin(p * .8 + index) * 12})`);
    });
    const blades = $('.windmill-blades');
    if (blades) blades.setAttribute('transform', `rotate(${t * 68 % 360})`);
  }
  function applyViewbox() {
    const map = $('#map');
    if (!map) return;
    map.setAttribute('viewBox', '110 0 780 780');
  }

  boot().catch((error) => {
    console.error(error);
    try {
      const root = document.getElementById('overlay-root');
      if (root) root.innerHTML = `<div class="overlay"><div class="sheet narrow"><h2>${esc(window.GAI18n ? '지도 배달부' : 'Map Courier')}</h2><p class="sub">${esc('지도를 불러오지 못했어요. 새로 고쳐 주세요. / The map could not be loaded. Please refresh.')}</p></div></div>`;
    } catch { /* ignore */ }
  });
})();
