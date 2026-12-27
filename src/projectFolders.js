'use strict';

const fs = require('node:fs');
const path = require('node:path');

class ProjectFolderError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function createProjectFolders({ settings, saveSettings, fsApi = fs, platform = process.platform }) {
  const samePath = (a, b) => {
    const normalize = (value) => {
      const resolved = path.resolve(value);
      try { return fsApi.realpathSync(resolved); } catch { return resolved; }
    };
    const left = normalize(a);
    const right = normalize(b);
    return platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
  };
  const paths = (key) => Array.isArray(settings()[key]) ? settings()[key].filter((p) => typeof p === 'string' && p) : [];
  const unique = (list) => list.reduce((out, p) => out.some((item) => samePath(item, p)) ? out : [...out, p], []);
  const state = () => ({
    added: unique(paths('ocProjectFolders')),
    hidden: unique(paths('ocHiddenProjectFolders')),
  });

  function directory(input, { allowMissing = false } = {}) {
    if (typeof input !== 'string' || !input.trim() || input.length > 4096) throw new ProjectFolderError('invalid_path');
    let absolute = path.resolve(input);
    let stat = null;
    try { stat = fsApi.lstatSync(absolute); } catch (error) {
      if (!allowMissing || error?.code !== 'ENOENT') throw new ProjectFolderError('missing_directory');
    }
    if (stat) {
      if (stat.isSymbolicLink()) throw new ProjectFolderError('symlink');
      if (!stat.isDirectory()) throw new ProjectFolderError('missing_directory');
      try { absolute = fsApi.realpathSync(absolute); } catch (error) {
        if (!allowMissing || error?.code !== 'ENOENT') throw new ProjectFolderError('missing_directory');
      }
    }
    if (samePath(absolute, path.parse(absolute).root)) throw new ProjectFolderError('protected_directory');
    return absolute;
  }

  function savePaths(dir, { add = false, hide = false } = {}) {
    const current = settings();
    current.ocProjectFolders = unique(paths('ocProjectFolders'));
    current.ocHiddenProjectFolders = unique(paths('ocHiddenProjectFolders'));
    if (add) {
      current.ocProjectFolders = unique([...current.ocProjectFolders, dir]);
      current.ocHiddenProjectFolders = current.ocHiddenProjectFolders.filter((item) => !samePath(item, dir));
    }
    if (hide) current.ocHiddenProjectFolders = unique([...current.ocHiddenProjectFolders, dir]);
    saveSettings();
  }

  async function add(input) {
    const dir = directory(input);
    savePaths(dir, { add: true });
    return state();
  }

  async function remove({ directory: input, action } = {}) {
    if (action !== undefined && action !== 'hide') throw new ProjectFolderError('invalid_action');
    const dir = directory(input, { allowMissing: true });
    savePaths(dir, { hide: true });
    return state();
  }

  return { state, add, remove };
}

module.exports = { createProjectFolders, ProjectFolderError };
