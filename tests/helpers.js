'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const project = path.resolve(__dirname, '..');

// TEMP が RUNNER~1 のような短い名前でも、Git などが返す長い名前と比べられるようにする。
const temp = fs.realpathSync.native(os.tmpdir());

function temporaryHome(t) {
  const home = fs.mkdtempSync(path.join(temp, 'SF6 導入試験 '));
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

// fs.cpSync を使わない理由は bin/install.js の copy と同じ。
function copy(from, to) {
  if (!fs.statSync(from).isDirectory()) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    return;
  }
  for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(to, name));
}

module.exports = { project, temporaryHome, install, files, copy };
