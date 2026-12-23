'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const project = path.resolve(__dirname, '..');

function temporaryHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'SF6 導入試験 '));
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 }));
  return home;
}

function install(home, args = [], { root = project, preload } = {}) {
  const script = path.join(root, 'bin/install.js');
  const options = preload ? ['--require', preload] : [];
  const result = spawnSync(process.execPath, [...options, script, '--home', home, ...args],
    { encoding: 'utf8' });
  if (result.error) throw result.error;
  return { code: result.status, output: result.stdout + result.stderr };
}

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? files(file) : [file];
  });
}

module.exports = { project, temporaryHome, install, files };
