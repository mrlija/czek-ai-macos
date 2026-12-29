// Obsazený port při startu: OpenCode z dřívějška (pád appky) se převezme, cizí služba ne.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

const source = fs.readFileSync(path.join(__dirname, '../src/opencodeServer.js'), 'utf8');

function fixture(externalTitle, health = { healthy: true, version: '1.19.5' }, platform = 'win32', status = 200, databaseError = false) {
  const preferred = 4096;
  const alternate = 4367;
  const fakeBin = path.join(__dirname, 'synthetic-opencode.exe');
  const spawned = [];
  const killed = [];
  const binds = [];
  const requests = [];
  const writes = [];
  const module = { exports: {} };
  const requireFake = (id) => {
    if (id === 'child_process') return {
      spawn(bin, args, options) {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.exitCode = null;
        child.killed = false;
        child.pid = 7001;
        child.kill = () => killed.push(String(child.pid));
        spawned.push({ bin, args, options, child });
        if (databaseError && spawned.length === 1) setTimeout(() => {
          child.stderr.emit('data', 'Error: Database is not empty and has no session table');
          child.exitCode = 1;
          child.emit('exit', 1, null);
        }, 0);
        return child;
      },
      execFileSync(_exe, args) { killed.push(args[1]); },
    };
    if (id === 'net') return { createServer() {
      const probe = new EventEmitter();
      probe.listen = (port, host, listening) => {
        assert.equal(host, '127.0.0.1');
        binds.push(port);
        if (port === preferred) probe.emit('error', Object.assign(new Error('occupied'), { code: 'EADDRINUSE' }));
        else listening();
      };
      probe.address = () => ({ port: alternate });
      probe.close = (callback) => callback();
      return probe;
    } };
    if (id === 'fs') return {
      statSync(file) { return { isFile: () => file === fakeBin }; },
      existsSync: () => true,
      mkdirSync() {},
      writeFileSync(file, value) { writes.push([file, value]); },
    };
    if (id === 'os') return { homedir: () => path.dirname(fakeBin) };
    if (id === 'path') return path;
    if (id === './ocGet') return { opened: new Set() };
    if (id === './installer') return require('../src/installer');
    throw new Error('Unexpected dependency: ' + id);
  };
  vm.runInNewContext(source, {
    module, require: requireFake,
    process: { platform, env: { OPENCODE_BIN: fakeBin, SHELL: 'synthetic', CZEK_OPENCODE_RECOVERY_DIR: '/test/czek-user-data/opencode', CZEK_OPENCODE_RECOVERY_MARKER: '/test/recovered' } },
    AbortSignal, setTimeout,
    async fetch(url) {
      const port = Number(new URL(url).port);
      requests.push(port);
      if (databaseError && spawned.length === 1) return new Response('unavailable', { status: 500 });
      const title = port === preferred ? externalTitle : 'OpenCode';
      if (port === preferred && url.endsWith('/global/health') && health !== 'html') {
        return Response.json(health);
      }
      if (port === preferred && url.endsWith('/global/config')) return new Response('{}', { status });
      return new Response('<title>' + title + '</title>', { headers: { 'content-type': 'text/html' } });
    },
  });
  return { server: new module.exports.OpencodeServer(), preferred, alternate, fakeBin, spawned, killed, binds, requests, writes };
}

(async () => {
  // OpenCode 2.5.1 vrací na /global/health i /global/config HTML s HTTP 200, ale POST /session končí 405.
  for (const [health, status] of [['html', 200], [{ healthy: true, version: '2.5.1' }, 200],
    [{ healthy: false, version: '1.19.5' }, 200], [{ healthy: true, version: '1.19.5' }, 499]]) {
    const { server, preferred, alternate, spawned, killed } = fixture('OpenCode', health, 'darwin', status);
    assert.equal(await server.start(preferred), 'http://127.0.0.1:' + alternate + '/', 'incompatible API must not serve the chat');
    assert.equal(spawned.length, 1);
    server.stop();
    assert.deepEqual(killed, ['7001']);
  }
  // Stejná adresa = stejný localStorage okna (šířky panelů, nastavení OpenCode) a žádný druhý proces nad stejnou databází.
  for (const platform of ['darwin', 'win32']) {
    const { server, preferred, spawned, killed } = fixture('OpenCode', undefined, platform);
    const url = 'http://127.0.0.1:' + preferred + '/';
    assert.equal(await server.start(preferred), url, 'a running OpenCode keeps its address');
    assert.equal(await server.start(preferred), url);
    assert.equal(spawned.length, 0, 'no second OpenCode next to the running one');
    server.stop();
    assert.deepEqual(killed, [], 'stop does not kill a process this instance did not spawn');
  }
  {
    const { server, preferred, alternate, fakeBin, spawned, killed } = fixture('Unrelated service');
    const url = 'http://127.0.0.1:' + alternate + '/';
    assert.equal(await server.start(preferred), url, 'an unrelated service is not borrowed');
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].bin, fakeBin);
    assert.deepEqual(Array.from(spawned[0].args), ['serve', '--port', String(alternate), '--hostname', '127.0.0.1']);
    assert.equal(await server.start(preferred), url, 'healthy current child is reused');
    assert.equal(spawned.length, 1);
    server.stop();
    assert.deepEqual(killed, ['7001'], 'stop only the child spawned by this instance');
  }
  {
    const { server, preferred, alternate, spawned, writes } = fixture('Unrelated service', undefined, 'darwin', 200, true);
    assert.equal(await server.start(preferred), 'http://127.0.0.1:' + alternate + '/', 'incompatible DB should retry with isolated czek-ai data');
    assert.equal(spawned.length, 2, 'retry once after DB schema conflict');
    assert.equal(spawned[1].options?.env?.OPENCODE_DATA_DIR, '/test/czek-user-data/opencode');
    assert.equal(spawned[1].options?.env?.XDG_DATA_HOME, '/test/czek-user-data', 'OpenCode itself must use the isolated XDG data home');
    assert.deepEqual(Array.from(writes[0]), ['/test/recovered', '1'], 'remember the isolated data path for the next launch');
    assert.equal(server.recoveredData, true);
  }
  console.log('opencode-server-ownership OK');
})().catch((err) => { console.error(err); process.exitCode = 1; });
