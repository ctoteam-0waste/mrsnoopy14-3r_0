// Read-only load test for a deployed EventHub web app.
//
//   EVENTHUB_API=https://script.google.com/macros/s/<id>/exec node scripts/load-test.mjs
//
// Only public GET actions (events.list, events.get, leaderboard.get), so it never
// writes to the live sheet. Steps up the number of simultaneous users and stops
// early when more than MAX_ERROR_RATE of a step fails, so real users aren't hurt.
// Write load (registrations, submissions) must be tested on a staging copy instead.
//
// Options (env): STEPS="5,10,20"  PER_STEP=40  TIMEOUT_MS=60000  MAX_ERROR_RATE=0.05

const API = (process.env.EVENTHUB_API || '').trim();
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$|^http:\/\/localhost:\d+\/exec$/.test(API)) {
  console.error('Set EVENTHUB_API to the web app URL ending in /exec.');
  process.exit(1);
}
const STEPS = (process.env.STEPS || '5,10,20').split(',').map(Number).filter((n) => n > 0);
const PER_STEP = Number(process.env.PER_STEP || 40);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 60000);
const MAX_ERROR_RATE = Number(process.env.MAX_ERROR_RATE || 0.05);

const url = (params) => `${API}?${new URLSearchParams(params)}`;

async function hit(params) {
  const t = Date.now();
  try {
    const res = await fetch(url(params), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.json().catch(() => null);
    const ok = res.ok && body && body.ok === true;
    return { ok, ms: Date.now() - t, why: ok ? '' : `HTTP ${res.status} ${body ? body.message || '' : 'not JSON'}`.trim() };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, why: e.name === 'TimeoutError' ? 'timeout' : String(e.cause?.code || e.message) };
  }
}

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

async function main() {
  // Pick real slugs from the live list so events.get and leaderboard.get hit real data.
  const first = await fetch(url({ action: 'events.list' })).then((r) => r.json());
  if (!first.ok) throw new Error('events.list failed: ' + first.message);
  const slugs = first.data.events.map((e) => e.slug).slice(0, 3);
  const mix = [
    { action: 'events.list' },
    ...slugs.map((slug) => ({ action: 'events.get', slug })),
    ...slugs.map((slug) => ({ action: 'leaderboard.get', slug })),
  ];
  console.log(`Target: ${API.replace(/\/s\/(.{6}).*\/exec/, '/s/$1…/exec')}`);
  console.log(`Actions: ${mix.map((m) => m.action + (m.slug ? ':' + m.slug : '')).join(', ')}\n`);
  console.log('users  requests  ok   errors  req/s   p50 ms  p95 ms  max ms');

  for (const users of STEPS) {
    let next = 0;
    const results = [];
    const t0 = Date.now();
    const worker = async () => {
      while (next < PER_STEP) {
        const i = next++;
        results.push(await hit(mix[i % mix.length]));
      }
    };
    await Promise.all(Array.from({ length: users }, worker));
    const secs = (Date.now() - t0) / 1000;
    const ms = results.map((r) => r.ms).sort((a, b) => a - b);
    const errors = results.filter((r) => !r.ok);
    console.log(
      [String(users).padStart(5), String(results.length).padStart(9), String(results.length - errors.length).padStart(4),
        String(errors.length).padStart(8), (results.length / secs).toFixed(1).padStart(6),
        String(pct(ms, 50)).padStart(8), String(pct(ms, 95)).padStart(7), String(ms.at(-1)).padStart(7)].join(' '),
    );
    if (errors.length) {
      const why = {};
      errors.forEach((e) => (why[e.why] = (why[e.why] || 0) + 1));
      console.log('       errors: ' + Object.entries(why).map(([k, v]) => `${v} × ${k}`).join('; '));
    }
    if (errors.length / results.length > MAX_ERROR_RATE) {
      console.log(`\nStopped: more than ${MAX_ERROR_RATE * 100}% errors at ${users} users.`);
      return;
    }
  }
  console.log('\nAll steps passed.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
