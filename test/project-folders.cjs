'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createProjectFolders } = require('../src/projectFolders');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'czek-project-folders-'));
test.after(() => fs.rmSync(temp, { recursive: true, force: true }));

function fixture() {
  const home = fs.mkdtempSync(path.join(temp, 'profile-'));
  const project = path.join(home, 'projects', 'alpha');
  fs.mkdirSync(project, { recursive: true });
  const settings = { ocProjectFolders: [], ocHiddenProjectFolders: [] };
  let saveCount = 0;
  const service = createProjectFolders({
    settings: () => settings,
    saveSettings: () => { saveCount++; },
  });
  return { service, settings, project, home, saveCount: () => saveCount };
}

test('adding a project persists its canonical path and unhides it', async () => {
  const x = fixture();
  x.settings.ocHiddenProjectFolders.push(x.project);
  const state = await x.service.add(x.project);
  assert.deepEqual(state.added, [fs.realpathSync(x.project)]);
  assert.deepEqual(state.hidden, []);
  assert.equal(x.saveCount(), 1);
});

test('removing a project from the sidebar preserves its folder and chats', async () => {
  const x = fixture();
  const marker = path.join(x.project, 'keep.txt');
  fs.writeFileSync(marker, 'preserve');
  x.settings.ocProjectFolders.push(x.project);

  const state = await x.service.remove({ directory: x.project });

  assert.deepEqual(state.added, [x.project]);
  assert.deepEqual(state.hidden, [fs.realpathSync(x.project)]);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'preserve');
  assert.equal(x.saveCount(), 1);
});

test('removing a project whose folder no longer exists still hides it', async () => {
  const x = fixture();
  x.settings.ocProjectFolders.push(x.project);
  fs.rmSync(x.project, { recursive: true });

  const state = await x.service.remove({ directory: x.project });

  assert.deepEqual(state.added, [x.project]);
  assert.deepEqual(state.hidden, [x.project]);
  assert.equal(fs.existsSync(x.project), false);
  assert.equal(x.saveCount(), 1);
});

test('legacy destructive actions are rejected without changing the project', async () => {
  const x = fixture();
  const marker = path.join(x.project, 'keep.txt');
  fs.writeFileSync(marker, 'preserve');

  for (const action of ['chats', 'trash']) {
    await assert.rejects(x.service.remove({ directory: x.project, action }), { code: 'invalid_action' });
  }

  assert.deepEqual(x.settings.ocHiddenProjectFolders, []);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'preserve');
  assert.equal(x.saveCount(), 0);
});

test('filesystem roots and symbolic links cannot be added or removed', async () => {
  const x = fixture();
  const root = path.parse(x.home).root;
  await assert.rejects(x.service.add(root), { code: 'protected_directory' });
  await assert.rejects(x.service.remove({ directory: root }), { code: 'protected_directory' });

  const link = path.join(x.home, 'project-link');
  fs.symlinkSync(x.project, link);
  await assert.rejects(x.service.add(link), { code: 'symlink' });
  await assert.rejects(x.service.remove({ directory: link }), { code: 'symlink' });
  await assert.rejects(x.service.add(path.join(x.home, 'missing')), { code: 'missing_directory' });
});
