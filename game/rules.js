// Pure rules for 지도 배달부 / Map Courier. No DOM, no Math.random, no Date.
// The browser view and the headless runner both execute this file through ga-kernel.js.
// All player-facing copy lives in game/i18n; state carries stable keys only.
(() => {
  const MINUTES = 30;          // game minutes per map length unit at flat terrain
  const START_CLOCK = 540;     // 09:00
  const SUNSET = 1020;         // 17:00
  const FESTIVAL_START = 480;  // 08:00, day six starts early
  const FESTIVAL_SUNSET = 1080; // 18:00, festival evening
  const ALIGN_PENALTY = 30;    // minutes lost to searching while the map is turned
  const WAIT_COST = 10;
  const WRONG_DOOR_COST = 30;
  const BLOCKED_COST = 10;
  const STAR_TIME = 120;       // remaining minutes for the third star

  const TERRAIN = { flat: 1, hill: 1.8, cobble: 1.4, stairs: 9, bridge: 1.1, ferry: 1.3 };
  const RAIN = { hill: 1.2, cobble: 1.2, stairs: 1.2, ferry: 1.1 };
  const SAFETY = { hill: 0.25, cobble: 0.35, stairs: 0.4, ferry: 0.05, bridge: 0.02 };

  // North is up in map coordinates. x grows east, y grows south.
  const NODES = [
    { id: 'depot', kind: 'depot', x: 160, y: 300, customer: false },
    { id: 'library', kind: 'library', x: 300, y: 180, customer: true },
    { id: 'hill', kind: 'hill', x: 600, y: 120, customer: true },
    { id: 'school', kind: 'school', x: 820, y: 230, customer: true },
    { id: 'ferry', kind: 'ferry', x: 840, y: 435, customer: false },
    { id: 'bridge', kind: 'bridge', x: 520, y: 435, customer: false },
    { id: 'bakery', kind: 'bakery', x: 520, y: 570, customer: true },
    { id: 'market', kind: 'market', x: 720, y: 600, customer: true },
    { id: 'park', kind: 'park', x: 300, y: 620, customer: false },
    { id: 'bank', kind: 'bank', x: 170, y: 480, customer: false },
    { id: 'festival', kind: 'festival', x: 850, y: 600, customer: true }
  ];

  const EDGES = [
    { id: 'e-depot-bridge', from: 'depot', to: 'bridge', length: 2.0, terrain: 'bridge', symbol: 'bridge', bend: -16 },
    { id: 'e-depot-library', from: 'depot', to: 'library', length: 1.6, terrain: 'flat', symbol: 'road', bend: 12 },
    { id: 'e-depot-bank', from: 'depot', to: 'bank', length: 0.8, terrain: 'flat', symbol: 'dead-end', deadEnd: true, bend: -8 },
    { id: 'e-library-bridge', from: 'library', to: 'bridge', length: 2.2, terrain: 'flat', symbol: 'road', bend: 18 },
    { id: 'e-library-hill', from: 'library', to: 'hill', length: 4.4, terrain: 'flat', symbol: 'north-road', bend: -58 },
    { id: 'e-bridge-hill', from: 'bridge', to: 'hill', length: 3.0, terrain: 'hill', symbol: 'hill', bend: 34 },
    { id: 'e-bridge-stairs', from: 'bridge', to: 'hill', length: 0.8, terrain: 'stairs', symbol: 'stairs', bend: -28 },
    { id: 'e-bridge-school', from: 'bridge', to: 'school', length: 2.6, terrain: 'cobble', symbol: 'cobble', bend: -18 },
    { id: 'e-bridge-bakery', from: 'bridge', to: 'bakery', length: 1.0, terrain: 'flat', symbol: 'road', bend: 0 },
    { id: 'e-bakery-market', from: 'bakery', to: 'market', length: 1.6, terrain: 'flat', symbol: 'road', bend: 16 },
    { id: 'e-bakery-park', from: 'bakery', to: 'park', length: 2.2, terrain: 'cobble', symbol: 'cobble', bend: -22 },
    { id: 'e-park-market', from: 'park', to: 'market', length: 2.4, terrain: 'flat', symbol: 'road', bend: 26 },
    { id: 'e-market-festival', from: 'market', to: 'festival', length: 2.0, terrain: 'flat', symbol: 'road', bend: 0 },
    { id: 'e-school-ferry', from: 'school', to: 'ferry', length: 1.4, terrain: 'flat', symbol: 'road', bend: 12 },
    { id: 'e-hill-ferry', from: 'hill', to: 'ferry', length: 2.0, terrain: 'hill', symbol: 'hill', bend: -20 },
    { id: 'e-ferry-market', from: 'ferry', to: 'market', length: 1.8, terrain: 'ferry', symbol: 'ferry', bend: 16 },
    { id: 'e-school-market', from: 'school', to: 'market', length: 3.2, terrain: 'cobble', symbol: 'cobble', bend: 12 },
    { id: 'e-school-festival', from: 'school', to: 'festival', length: 2.0, terrain: 'flat', symbol: 'road', bend: 34 }
  ];

  const ORDER_POOL = {
    bread: { package: 'bread', customer: 'bakery', fragile: false },
    book: { package: 'book', customer: 'library', fragile: false },
    flowers: { package: 'flowers', customer: 'hill', fragile: true },
    fruit: { package: 'fruit', customer: 'market', fragile: false },
    poster: { package: 'poster', customer: 'school', fragile: false },
    cake: { package: 'cake', customer: 'hill', fragile: true },
    flag: { package: 'flag', customer: 'festival', fragile: false },
    letter: { package: 'letter', customer: 'library', fragile: false },
    horn: { package: 'horn', customer: 'festival', fragile: false },
    lantern: { package: 'lantern', customer: 'school', fragile: false }
  };

  const DAYS = {
    1: {
      id: 'day-01', titleKey: 'day.1.title', tipKey: 'day.1.tip',
      weather: 'clear', rotation: 0, start: 'depot',
      orders: [
        { ...ORDER_POOL.bread, id: 'o1', hintKey: 'order.hint.southRiver' },
        { ...ORDER_POOL.book, id: 'o2', hintKey: 'order.hint.westMarket' },
        { ...ORDER_POOL.flowers, id: 'o3', hintKey: 'order.hint.onHill' }
      ],
      closed: []
    },
    2: {
      id: 'day-02', titleKey: 'day.2.title', tipKey: 'day.2.tip',
      weather: 'clear', rotation: 90, start: 'depot',
      orders: [
        { ...ORDER_POOL.fruit, id: 'o1', hintKey: 'order.hint.southRiver' },
        { ...ORDER_POOL.poster, id: 'o2', hintKey: 'order.hint.sunrise' },
        { ...ORDER_POOL.book, id: 'o3', hintKey: 'order.hint.westMarket' }
      ],
      closed: []
    },
    3: {
      id: 'day-03', titleKey: 'day.3.title', tipKey: 'day.3.tip',
      weather: 'rain', rotation: 180, start: 'depot',
      orders: [
        { ...ORDER_POOL.bread, id: 'o1', hintKey: 'order.hint.southBridge' },
        { ...ORDER_POOL.fruit, id: 'o2', hintKey: 'order.hint.southRiver' },
        { ...ORDER_POOL.cake, id: 'o3', hintKey: 'order.hint.onHill' }
      ],
      closed: ['e-market-festival']
    },
    4: {
      id: 'day-04', titleKey: 'day.4.title', tipKey: 'day.4.tip',
      weather: 'clear', rotation: 90, start: 'depot',
      orders: [
        { ...ORDER_POOL.fruit, id: 'o1', hintKey: 'order.hint.southRiver' },
        { ...ORDER_POOL.poster, id: 'o2', hintKey: 'order.hint.sunrise' },
        { ...ORDER_POOL.horn, id: 'o3', hintKey: 'order.hint.eastMarket' }
      ],
      closed: ['e-bridge-school'],
      oneWay: { 'e-market-festival': 'forward' }
    },
    5: {
      id: 'day-05', titleKey: 'day.5.title', tipKey: 'day.5.tip',
      weather: 'clear', rotation: 180, start: 'bridge',
      orders: [
        { ...ORDER_POOL.cake, id: 'o1', hintKey: 'order.hint.onHill', brittle: 2.2 }
      ],
      closed: []
    },
    6: {
      id: 'day-06', titleKey: 'day.6.title', tipKey: 'day.6.tip',
      weather: 'clear', rotation: 270, start: 'depot',
      startClock: FESTIVAL_START, sunset: FESTIVAL_SUNSET,
      orders: [
        { ...ORDER_POOL.flag, id: 'o1', hintKey: 'order.hint.eastMarket' },
        { ...ORDER_POOL.lantern, id: 'o2', hintKey: 'order.hint.nearFerry' },
        { ...ORDER_POOL.cake, id: 'o3', customer: 'market', hintKey: 'order.hint.southRiver', brittle: 1.4 }
      ],
      closed: ['e-bridge-bakery', 'e-bridge-school']
    }
  };

  const nodeById = new Map(NODES.map((n) => [n.id, n]));
  const edgeById = new Map(EDGES.map((e) => [e.id, e]));
  const days = Object.keys(DAYS).map(Number).sort((a, b) => a - b);

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function weatherFactor(weather, terrain) {
    return weather === 'rain' && RAIN[terrain] ? RAIN[terrain] : 1;
  }

  function terrainFactor(terrain) { return TERRAIN[terrain] || 1; }

  function edgeMinutes(edge, weather) {
    return Math.round(edge.length * terrainFactor(edge.terrain) * weatherFactor(weather, edge.terrain) * MINUTES);
  }

  function directionAllows(edge, fromId, toId, closed, oneWay) {
    if (closed && closed.includes(edge.id)) return false;
    const dir = (oneWay && oneWay[edge.id]) || edge.oneWay;
    if (dir === 'forward' && !(edge.from === fromId && edge.to === toId)) return false;
    if (dir === 'backward' && !(edge.from === toId && edge.to === fromId)) return false;
    return true;
  }

  function otherEnd(edge, nodeId) { return edge.from === nodeId ? edge.to : edge.from; }

  function adjacentEdges(nodeId) { return EDGES.filter((e) => e.from === nodeId || e.to === nodeId); }

  function isCustomerNode(nodeId) { return NODES.some((n) => n.id === nodeId && n.customer); }

  function orderSafety(order) { return typeof order.safety === 'number' ? order.safety : 1; }
  function minSafety(S) { return Math.min(...S.orders.map(orderSafety)); }
  function deliveredCount(S) { return S.orders.filter((o) => o.delivered).length; }
  function allDelivered(S) { return S.orders.every((o) => o.delivered); }
  function timeLeft(S) { return Math.max(0, S.sunset - S.clock); }
  function stars(S) {
    if (!allDelivered(S) || S.clock >= S.sunset) return 0;
    let n = 1;
    if (minSafety(S) >= 0.5) n += 1;
    if (timeLeft(S) >= STAR_TIME) n += 1;
    return n;
  }
  function status(S) {
    if (S.clock >= S.sunset) return 'lost';
    if (allDelivered(S)) return 'won';
    return 'playing';
  }

  // Shortest travel time from a node to every other node with the current weather/closed roads.
  // Used by the view for the route preview, by the knowledge tags and by the informed agent.
  function distancesFrom(S, start) {
    const dist = {};
    for (const n of NODES) dist[n.id] = Infinity;
    dist[start] = 0;
    const seen = new Set();
    for (;;) {
      let best = null;
      for (const n of NODES) if (!seen.has(n.id) && dist[n.id] < Infinity && (!best || dist[n.id] < dist[best])) best = n.id;
      if (!best) break;
      seen.add(best);
      for (const e of adjacentEdges(best)) {
        const to = otherEnd(e, best);
        if (!directionAllows(e, best, to, S.closed, S.oneWay)) continue;
        const cand = dist[best] + edgeMinutes(e, S.weather);
        if (cand < dist[to]) dist[to] = cand;
      }
    }
    return dist;
  }

  function distances(S) { return distancesFrom(S, S.current); }

  // A stable, explainable recommendation: the quickest undelivered door from here.
  function recommendedOrder(S) {
    const dist = distances(S);
    let pick = null;
    for (const order of S.orders) {
      if (order.delivered) continue;
      const d = dist[order.customer];
      if (!pick || d < pick.d || (d === pick.d && order.id < pick.id)) pick = { id: order.id, d, customer: order.customer };
    }
    return pick;
  }

  function shortestStep(S, targetNode) {
    let best = null;
    for (const e of adjacentEdges(S.current)) {
      const to = otherEnd(e, S.current);
      if (!directionAllows(e, S.current, to, S.closed, S.oneWay)) continue;
      const rest = distancesFrom(S, to)[targetNode];
      const total = edgeMinutes(e, S.weather) + rest;
      if (!Number.isFinite(total)) continue;
      if (!best || total < best.total) best = { edge: e, to, total };
    }
    return best;
  }

  function tagFragile(S) { return S.orders.some((o) => !o.delivered && o.fragile); }
  function isMisaligned(S) { return ((S.rotation % 360) + 360) % 360 !== 0; }

  function emit(S, event) { S.events.push(event); }

  function applyTravel(S, edge, from, to, cost, kind) {
    const misaligned = isMisaligned(S);
    const total = cost + (misaligned ? ALIGN_PENALTY : 0);
    S.clock += total;
    S.current = to;
    S.path.push({ edge: edge.id, from, to, minutes: total });
    for (const order of S.orders) {
      if (order.delivered || !order.fragile) continue;
      const loss = (SAFETY[edge.terrain] || 0) * (S.weather === 'rain' ? 1.15 : 1) * (order.brittle || 1);
      if (loss) order.safety = Math.max(0, Math.round((orderSafety(order) - loss) * 100) / 100);
    }
    emit(S, { kind, edge: edge.id, from, to, minutes: total, misaligned, cost });
    return total;
  }

  function loadDay(S, dayNumber) {
    const day = DAYS[dayNumber] || DAYS[1];
    const n = Number(dayNumber) || 1;
    S.day = n;
    S.dayId = day.id;
    S.dayTitleKey = day.titleKey;
    S.tipKey = day.tipKey;
    S.weather = day.weather;
    S.rotation = day.rotation;
    S.startClock = typeof day.startClock === 'number' ? day.startClock : START_CLOCK;
    S.sunset = typeof day.sunset === 'number' ? day.sunset : SUNSET;
    S.clock = S.startClock;
    S.current = day.start;
    S.closed = (day.closed || []).slice();
    S.oneWay = { ...(day.oneWay || {}) };
    S.orders = day.orders.map((o) => ({
      id: o.id, customer: o.customer, package: o.package, fragile: !!o.fragile,
      hintKey: o.hintKey, delivered: false, safety: 1, brittle: o.brittle || 1
    }));
    S.path = [];
    S.events = [];
    S.log = [];
    S.turn = 0;
    S.hintKey = 'aunt.intro';
    S.lastReward = 0;
    S.attempts = { wrongDoor: 0, blocked: 0, waits: 0, rotations: 0 };
    return S;
  }

  function init(seed, t) {
    const S = { _rng: Math.imul((seed >>> 0) || 1, 2654435761) >>> 0, seed: (seed >>> 0) || 1, turn: 0, log: [] };
    loadDay(S, 1);
    return S;
  }

  function actions(S) {
    if (status(S) !== 'playing') return [];
    const list = [];
    if (isMisaligned(S)) {
      list.push({ id: 'rotate-ccw', type: 'rotate', label: 'rotate-ccw' });
      list.push({ id: 'rotate-cw', type: 'rotate', label: 'rotate-cw' });
    }
    for (const e of adjacentEdges(S.current)) {
      const to = otherEnd(e, S.current);
      list.push({ id: `move:${e.id}`, type: 'move', at: to, label: e.id });
    }
    if (isCustomerNode(S.current)) {
      for (const o of S.orders) {
        if (o.delivered) continue;
        list.push({ id: `deliver:${o.id}`, type: 'deliver', at: S.current, label: o.id });
      }
    }
    list.push({ id: 'wait', type: 'wait', idle: true, label: 'wait' });
    return list;
  }

  function apply(S, a) {
    S.events = [];
    S.lastReward = 0;
    const id = a.id;
    if (id === 'rotate-cw' || id === 'rotate-ccw') {
      const before = ((S.rotation % 360) + 360) % 360;
      S.rotation = ((S.rotation + (id === 'rotate-cw' ? 90 : 270)) % 360 + 360) % 360;
      S.attempts.rotations += 1;
      emit(S, { kind: 'rotate', rotation: S.rotation, aligned: S.rotation === 0, before });
      S.hintKey = S.rotation === 0 ? 'aunt.aligned' : 'aunt.rotate';
      return;
    }
    if (id === 'wait') {
      S.clock += WAIT_COST;
      S.attempts.waits += 1;
      S.lastReward = -0.02;
      emit(S, { kind: 'wait', minutes: WAIT_COST });
      return;
    }
    if (id.startsWith('move:')) {
      const edge = edgeById.get(id.slice(5));
      if (!edge) return;
      const from = S.current;
      const to = otherEnd(edge, from);
      const blocked = !directionAllows(edge, from, to, S.closed, S.oneWay);
      if (blocked) {
        S.clock += BLOCKED_COST;
        S.attempts.blocked += 1;
        S.lastReward = -0.05;
        emit(S, { kind: 'blocked', edge: edge.id, from, to, minutes: BLOCKED_COST });
        S.hintKey = 'aunt.blocked';
        return;
      }
      const cost = edgeMinutes(edge, S.weather);
      const minutes = applyTravel(S, edge, from, to, cost, 'move');
      S.lastReward = -0.01;
      if (edge.deadEnd) {
        S.hintKey = 'aunt.deadEnd';
      } else if (isMisaligned(S)) {
        S.hintKey = 'aunt.misaligned';
      } else if (tagFragile(S) && ['hill', 'cobble', 'stairs'].includes(edge.terrain)) {
        S.hintKey = 'aunt.fragile';
      } else {
        S.hintKey = 'aunt.move';
      }
      if (S.clock < S.sunset) {
        const next = recommendedOrder(S);
        if (next) S.hintKey = S.hintKey === 'aunt.move' ? 'aunt.next' : S.hintKey;
      }
      return;
    }
    if (id.startsWith('deliver:')) {
      const order = S.orders.find((o) => o.id === id.slice(8));
      if (!order || order.delivered) return;
      if (order.customer === S.current) {
        order.delivered = true;
        S.lastReward = 0.2 + (orderSafety(order) >= 0.5 ? 0.1 : 0);
        emit(S, { kind: 'delivery', order: order.id, at: S.current, safety: orderSafety(order) });
        if (allDelivered(S)) {
          S.lastReward += 0.5;
          S.hintKey = 'aunt.dayEnd';
        } else {
          S.hintKey = 'aunt.delivered';
        }
      } else {
        S.clock += WRONG_DOOR_COST;
        S.attempts.wrongDoor += 1;
        S.lastReward = -0.05;
        const wrongAt = S.current;
        const target = order.customer;
        emit(S, { kind: 'wrong-door', order: order.id, at: wrongAt, target });
        S.hintKey = 'aunt.wrongDoor';
      }
      if (S.clock >= S.sunset) S.lastReward -= 0.2;
      return;
    }
  }

  function progress(S) {
    const d = deliveredCount(S) / Math.max(1, S.orders.length);
    const dist = distances(S);
    const pending = S.orders.filter((o) => !o.delivered);
    const nearest = pending.length
      ? Math.min(...pending.map((o) => Number.isFinite(dist[o.customer]) ? dist[o.customer] : S.sunset - S.startClock))
      : 0;
    const proximity = 1 - Math.min(1, nearest / Math.max(1, S.sunset - S.startClock));
    const t = timeLeft(S) / Math.max(1, S.sunset - S.startClock);
    const safe = minSafety(S);
    const aligned = isMisaligned(S) ? 0 : 1;
    return Math.max(0, Math.min(1, 0.45 * d + 0.25 * proximity + 0.10 * t + 0.15 * safe + 0.05 * aligned));
  }

  function tags(S, a) {
    if (!a) return [];
    if (a.type === 'rotate') {
      const before = ((S.rotation % 360) + 360) % 360;
      const after = (((S.rotation + (a.id === 'rotate-cw' ? 90 : 270)) % 360) + 360) % 360;
      const dist = (r) => Math.min(r, 360 - r);
      return [dist(after) < dist(before) ? 'K1:follow' : 'K1:violate'];
    }
    if (a.type === 'wait') return [];
    if (a.type === 'move') {
      const edge = edgeById.get(a.id.slice(5));
      if (!edge) return [];
      const from = S.current;
      const to = otherEnd(edge, from);
      const out = [];
      const passable = directionAllows(edge, from, to, S.closed, S.oneWay);
      const deadNode = edge.deadEnd ? (adjacentEdges(edge.from).length === 1 ? edge.from : edge.to) : null;
      if (!passable || (deadNode && to === deadNode)) out.push('K2:violate');
      else if (edge.deadEnd || edge.symbol === 'bridge' || edge.symbol === 'ferry') out.push('K2:follow');
      if (edge.terrain === 'stairs') out.push('K3:violate');
      else if (edge.terrain === 'flat') out.push('K3:follow');
      out.push(isMisaligned(S) ? 'K1:violate' : 'K1:follow');
      const rec = recommendedOrder(S);
      if (rec) {
        const step = shortestStep(S, rec.customer);
        out.push(step && step.edge.id === edge.id ? 'K4:follow' : 'K4:violate');
      }
      if (tagFragile(S)) {
        if (['cobble', 'stairs'].includes(edge.terrain)) out.push('K5:violate');
        else if (['flat', 'bridge'].includes(edge.terrain)) out.push('K5:follow');
      }
      return out;
    }
    if (a.type === 'deliver') {
      const order = S.orders.find((o) => o.id === a.id.slice(8));
      if (!order) return [];
      if (order.customer === S.current) {
        const rec = recommendedOrder(S);
        return [rec && rec.id === order.id ? 'K4:follow' : 'K4:violate', 'K6:follow'];
      }
      return ['K6:violate'];
    }
    return [];
  }

  function observe(S) {
    const dist = distances(S);
    return {
      day: S.day,
      dayId: S.dayId,
      weather: S.weather,
      rotation: S.rotation,
      aligned: !isMisaligned(S),
      clock: S.clock,
      sunset: S.sunset,
      current: S.current,
      deliveredCount: deliveredCount(S),
      orderCount: S.orders.length,
      minSafety: Math.round(minSafety(S) * 100) / 100,
      stars: stars(S),
      orders: S.orders.map((o) => ({
        id: o.id, customer: o.customer, package: o.package, fragile: o.fragile,
        hintKey: o.hintKey, delivered: o.delivered, safety: orderSafety(o)
      })),
      nodes: NODES.map((n) => ({ id: n.id, x: n.x, y: n.y, customer: n.customer })),
      edges: EDGES.map((e) => ({
        id: e.id, from: e.from, to: e.to, length: e.length, terrain: e.terrain, symbol: e.symbol,
        deadEnd: !!e.deadEnd, oneWay: (S.oneWay && S.oneWay[e.id]) || e.oneWay || 'both',
        canForward: directionAllows(e, e.from, e.to, S.closed, S.oneWay),
        canBackward: directionAllows(e, e.to, e.from, S.closed, S.oneWay),
        closed: S.closed.includes(e.id)
      })),
      adjacent: adjacentEdges(S.current).map((e) => e.id),
      distanceToOrders: S.orders.filter((o) => !o.delivered).map((o) => ({
        id: o.id, minutes: Number.isFinite(dist[o.customer]) ? dist[o.customer] : -1
      }))
    };
  }

  function verify(S) {
    const st = status(S);
    const s = stars(S);
    const won = st === 'won';
    return {
      success: won && s === 3,
      outcome: st,
      score: s * 100 + deliveredCount(S) * 10 + timeLeft(S) + Math.round(minSafety(S) * 10),
      metrics: {
        stars: s, delivered: deliveredCount(S), timeLeft: timeLeft(S),
        safety: Math.round(minSafety(S) * 100) / 100
      }
    };
  }

  window.GAME_RULES = {
    init,
    actions,
    apply,
    status,
    progress,
    tags,
    phase(S) { return S.dayId || 'day-01'; },
    meta: { MINUTES, START_CLOCK, SUNSET, FESTIVAL_START, FESTIVAL_SUNSET, STAR_TIME, TERRAIN, RAIN, NODES, EDGES, DAYS, days, ALIGN_PENALTY, WRONG_DOOR_COST },
    env: {
      observe(S) { return observe(S); },
      legal(S) { return actions(S); },
      reward(S) { return S.lastReward || 0; },
      task({ seed, difficulty }) { return { day: Math.max(1, Math.min(6, Number(difficulty) || 1)), seed }; },
      setup(S, { spec }) { loadDay(S, spec && spec.day ? spec.day : 1); },
      verify(S) { return verify(S); },
      counterfactual(S) {
        return [
          { ...clone(S), seed: ((S.seed ^ 1) >>> 0) || 1 },
          { ...clone(S), _rng: ((S._rng ^ 0x9e3779b9) >>> 0) || 1, log: [] }
        ];
      }
    }
  };
})();
