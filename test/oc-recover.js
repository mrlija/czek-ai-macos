'use strict';
// Matcher pro auto-zotavení okna OpenCode: pozná hlášku o pádu markdown workeru, nic jiného nechytá.
const assert = require('assert');
const { markdownWorkerFailed, shouldReloadOnGone } = require('../src/ocRecover');
const preloadSource = require('fs').readFileSync(require.resolve('../src/ocPreload'), 'utf8');

// Preload běží v sandboxu. Ověříme jeho inicializaci s historií navigací a sdíleným úložištěm karty.
const init = preloadSource.slice(0, preloadSource.indexOf('\n} catch {}') + '\n} catch {}'.length);
function navigate(pathname, text, chat, storage = new Map()) {
  const redirects = [], timers = [];
  const values = (map) => ({ getItem: k => map.get(k), setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) });
  require('vm').runInNewContext(init, {
    require: () => ({ ipcRenderer: { sendSync: () => ({ startDir: '/tmp/Škola' }) } }),
    localStorage: values(new Map()), sessionStorage: values(storage), TextEncoder, btoa,
    location: { pathname, replace: url => redirects.push(url) },
    document: { body: { innerText: text }, querySelector: () => chat ? {} : null },
    setTimeout: fn => timers.push(fn),
  });
  while (timers.length) timers.shift()();
  return redirects;
}
const storage = new Map(), error = 'Error: Unrecognised route!\n    at ku (runtime.js:3:25561)';
assert.deepStrictEqual(navigate('/abc/session', error, true), [], 'hlášku lze vložit do chatu');
assert.deepStrictEqual(navigate('/bad', error, false, storage), ['/']);
assert.deepStrictEqual(navigate('/bad', error, false, storage), [], 'bez smyčky při opakovaném načtení');
assert.deepStrictEqual(navigate('/', '', false, storage), [], 'po návratu na úvod se chybná trasa neotevře znovu');
assert.deepStrictEqual(navigate('/', '', false, storage), ['/' + Buffer.from('/tmp/Škola').toString('base64url') + '/session']);

// skutečné hlášky z bundlu OpenCode 1.19.5
assert.ok(markdownWorkerFailed('Markdown highlighting worker failed'), 'hláška onerror');
assert.ok(markdownWorkerFailed('Markdown highlighting worker failed [object Object]'), 'hláška s objektem za ní');
assert.ok(markdownWorkerFailed('Markdown worker response failed'), 'onmessageerror');
assert.ok(markdownWorkerFailed('... console.error: Markdown highlighting worker failed'), 's prefixem');

// nic jiného se nesmí splést za pád workeru (žádné zbytečné reloady)
for (const s of ['', null, undefined, 'highlighting ok', 'worker started', 'Markdown rendered', 'failed to fetch model', 'web worker spawned']) {
  assert.ok(!markdownWorkerFailed(s), 'nechytá: ' + JSON.stringify(s));
}

// pád rendereru: reload jen při skutečném pádu, ne při čistém konci / našem zabití
for (const r of ['crashed', 'oom', 'launch-failed', 'integrity-failure', 'abnormal-exit']) assert.ok(shouldReloadOnGone(r), 'reload při: ' + r);
for (const r of ['clean-exit', 'killed', '', null, undefined, 'exited']) assert.ok(!shouldReloadOnGone(r), 'bez reloadu při: ' + JSON.stringify(r));

console.log('oc-recover OK (matcher workeru i pád rendereru: reload jen při skutečném pádu)');
