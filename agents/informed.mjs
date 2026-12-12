// Informed policy: align the map, then deliver the quickest reachable parcel next.
// It sees only the public observation and legal actions, the same as a person playing.
const TERRAIN = { flat: 1, hill: 1.8, cobble: 1.4, stairs: 9, bridge: 1.1, ferry: 1.3 };
const RAIN = { hill: 1.2, cobble: 1.2, stairs: 1.2, ferry: 1.1 };

function minutes(edge, weather) {
  const t = TERRAIN[edge.terrain] || 1;
  const w = weather === 'rain' && RAIN[edge.terrain] ? RAIN[edge.terrain] : 1;
  return Math.round(edge.length * t * w * 30);
}

function passable(edge, from, observation) {
  if (edge.from === from) return edge.canForward;
  if (edge.to === from) return edge.canBackward;
  return false;
}

function other(edge, from) { return edge.from === from ? edge.to : edge.from; }

function distances(observation, start) {
  const dist = {};
  for (const node of observation.nodes) dist[node.id] = Infinity;
  dist[start] = 0;
  const seen = new Set();
  for (;;) {
    let best = null;
    for (const node of observation.nodes) {
      if (!seen.has(node.id) && dist[node.id] < Infinity && (!best || dist[node.id] < dist[best])) best = node.id;
    }
    if (!best) break;
    seen.add(best);
    for (const edge of observation.edges) {
      const to = other(edge, best);
      if (edge.from !== best && edge.to !== best) continue;
      if (!passable(edge, best, observation)) continue;
      const candidate = dist[best] + minutes(edge, observation.weather);
      if (candidate < dist[to]) dist[to] = candidate;
    }
  }
  return dist;
}

export function act({ observation, legal }) {
  const ids = new Set(legal.map((action) => (typeof action === 'string' ? action : action.id)));
  const rotation = ((observation.rotation % 360) + 360) % 360;
  if (rotation !== 0) {
    if (rotation === 90) return ids.has('rotate-ccw') ? 'rotate-ccw' : 'rotate-cw';
    if (rotation === 270) return ids.has('rotate-cw') ? 'rotate-cw' : 'rotate-ccw';
    return ids.has('rotate-cw') ? 'rotate-cw' : 'rotate-ccw';
  }

  const here = observation.orders.find((order) => !order.delivered && order.customer === observation.current);
  if (here && ids.has(`deliver:${here.id}`)) return `deliver:${here.id}`;
  if (here) {
    const deliver = legal.find((action) => {
      const id = typeof action === 'string' ? action : action.id;
      return id.startsWith('deliver:');
    });
    if (deliver) return typeof deliver === 'string' ? deliver : deliver.id;
  }

  const pending = observation.orders.filter((order) => !order.delivered);
  if (!pending.length) return ids.has('wait') ? 'wait' : legal[0].id;
  const dist = distances(observation, observation.current);
  const target = pending
    .map((order) => ({ order, at: dist[order.customer] }))
    .filter((entry) => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at || a.order.id.localeCompare(b.order.id))[0];
  if (!target) {
    const fallback = legal.find((action) => !action.idle && !action.id.startsWith('rotate'));
    return fallback ? (typeof fallback === 'string' ? fallback : fallback.id) : 'wait';
  }

  const distToTarget = distances(observation, target.order.customer);
  let best = null;
  for (const edge of observation.edges) {
    if (edge.from !== observation.current && edge.to !== observation.current) continue;
    if (!passable(edge, observation.current, observation)) continue;
    const to = other(edge, observation.current);
    const rest = to === target.order.customer ? 0 : distToTarget[to];
    if (!Number.isFinite(rest)) continue;
    const total = minutes(edge, observation.weather) + rest;
    if (!best || total < best.total) best = { edge, total };
  }
  if (best) {
    const id = `move:${best.edge.id}`;
    if (ids.has(id)) return id;
    const fallback = legal.find((action) => {
      const key = typeof action === 'string' ? action : action.id;
      return key.startsWith('move:');
    });
    return fallback ? (typeof fallback === 'string' ? fallback : fallback.id) : 'wait';
  }
  const fallback = legal.find((action) => !action.idle);
  return fallback ? (typeof fallback === 'string' ? fallback : fallback.id) : 'wait';
}
