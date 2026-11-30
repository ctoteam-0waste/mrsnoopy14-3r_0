// EventHub data comes from Google Apps Script, which takes ~2 s to answer. Without help
// the request only starts once the whole web app has downloaded and started, so the two
// waits add up. This writes a tiny script into every built page that, on an /events page,
// starts that page's request straight away; src/services/eventhub.ts (ehGet) picks the
// answer up. The URLs must match ehGet's exactly (same parameters in the same order).
// Does nothing when EXPO_PUBLIC_EVENTHUB_API is not set.
const fs = require('fs');
const path = require('path');

const dist = path.resolve(__dirname, '..', 'dist');
const api = (process.env.EXPO_PUBLIC_EVENTHUB_API || '').trim();

if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(api)) {
  console.log('eventhub-prefetch: EXPO_PUBLIC_EVENTHUB_API not set, skipped');
  process.exit(0);
}

const snippet =
  '<script>(function(){try{' +
  'var A=' + JSON.stringify(api) + ',p=location.pathname.replace(/\\/+$/,""),m,q;' +
  'if(p==="/events")q="action=events.list";' +
  'else if((m=/^\\/events\\/([a-z0-9-]+)$/.exec(p)))q="action=events.get&slug="+m[1];' +
  'else if((m=/^\\/events\\/([a-z0-9-]+)\\/leaderboard$/.exec(p)))q="action=leaderboard.get&slug="+m[1]+"&scope=event&page=1&pageSize=20";' +
  'if(!q)return;var u=A+"?"+q;' +
  '(window.__ehPrefetch=window.__ehPrefetch||{})[u]=fetch(u).then(function(r){return r.json()}).catch(function(){return null});' +
  '}catch(e){}})();</script>';

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return htmlFiles(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}

let n = 0;
for (const file of htmlFiles(dist)) {
  const html = fs.readFileSync(file, 'utf8');
  if (html.includes('__ehPrefetch')) continue;
  const at = html.search(/<head[^>]*>/i);
  if (at === -1) continue;
  const end = at + html.slice(at).indexOf('>') + 1;
  fs.writeFileSync(file, html.slice(0, end) + snippet + html.slice(end));
  n++;
}
console.log(`eventhub-prefetch: added to ${n} pages`);
