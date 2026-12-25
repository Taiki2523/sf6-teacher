'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { project, temporaryHome, files } = require('./helpers');

test('既存の保管庫なしで作り、リンクと一覧を確認する', t => {
  const temp = temporaryHome(t);
  const vault = path.join(temp, 'リュウ 育成');
  const data = path.join(temp, '設定.json');
  fs.writeFileSync(data, JSON.stringify({ path: vault, character: 'リュウ', control_type: 'クラシック' }));
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(project, 'skills/sf6-setup/scripts/new-vault.ps1'), '-Data', data]);
  assert.ok(fs.statSync(path.join(vault, '.gitignore')).isFile());
  const paths = files(vault).map(file => path.relative(vault, file).split(path.sep).join('/'))
    .filter(name => !name.startsWith('.git/'));
  const read = name => fs.readFileSync(path.join(vault, name), 'utf8');
  assert.ok(paths.includes('育成ホーム.md'));
  for (const name of paths) {
    if (name.startsWith('テンプレート/')) continue;
    const content = read(name);
    assert.doesNotMatch(content, /{{/, name);
    // 手順書のコード例は Obsidian のリンクにならない。
    const text = content.replace(/```[^]*?```|`[^`\n]*`/g, '');
    for (const [link, target] of text.matchAll(/!?\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g)) {
      const [file, heading] = target.split('#');
      const full = /\.(md|base)$/.test(file) ? file : file + '.md';
      const found = file ? paths.find(p => p === full || p.endsWith('/' + full)) : name;
      assert.ok(found, name + ' ' + link);
      if (!heading) continue;
      const pattern = found.endsWith('.base') ? /^\s*name:\s*(.+)$/gm : /^#{1,6}\s+(.+)$/gm;
      const titles = Array.from(read(found).matchAll(pattern), m => m[1].trim());
      assert.ok(titles.includes(heading), name + ' ' + link);
    }
  }
});

const scripts = path.join(project, 'skills/sf6-setup/scripts');

// 実際に入っているソフトに左右されないよう、PATH を PowerShell と仮のコマンドだけにする。
function run(script, args, { bin, local }) {
  const system = path.join(process.env.SystemRoot ?? '', 'System32');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(path|localappdata)$/i.test(name)));
  env.PATH = [bin, system, path.join(system, 'WindowsPowerShell/v1.0')].join(path.delimiter);
  env.LOCALAPPDATA = local;
  const shell = path.join(system, 'WindowsPowerShell/v1.0/powershell.exe');
  return spawnSync(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(scripts, script), ...args],
    { encoding: 'utf8', env });
}

function fakeTools(t, versions) {
  const temp = temporaryHome(t);
  const bin = path.join(temp, '仮 コマンド');
  const local = path.join(temp, 'ローカル');
  fs.mkdirSync(bin);
  fs.mkdirSync(local);
  for (const [name, text] of Object.entries(versions)) fs.writeFileSync(path.join(bin, name + '.cmd'), `@echo ${text}\r\n`);
  return { temp, bin, local };
}

test('環境の点検で、使える・古い・ないを見分ける', t => {
  const check = versions => {
    const tools = fakeTools(t, versions);
    fs.mkdirSync(path.join(tools.local, 'Programs/Obsidian'), { recursive: true });
    fs.writeFileSync(path.join(tools.local, 'Programs/Obsidian/Obsidian.exe'), '');
    const result = run('check-env.ps1', [], tools);
    assert.equal(result.status, 0, result.stderr);
    const { node, git, obsidian } = JSON.parse(result.stdout);
    assert.equal(obsidian.status, 'ok');
    return [node.status, node.version, git.status, git.version];
  };
  assert.deepEqual(check({ node: 'v22.18.0', git: 'git version 2.28.0.windows.1' }), ['ok', '22.18.0', 'ok', '2.28.0']);
  assert.deepEqual(check({ node: 'v22.9.0', git: 'git version 2.9.3.windows.2' }), ['old', '22.9.0', 'old', '2.9.3']);
  assert.deepEqual(check({ git: 'broken' }), ['missing', '', 'missing', '']);
});

test('Git がないか古ければ、何も作らずに止まる', t => {
  for (const versions of [{}, { git: 'git version 2.27.0.windows.1' }]) {
    const tools = fakeTools(t, versions);
    const vault = path.join(tools.temp, 'リュウ育成');
    const data = path.join(tools.temp, '設定.json');
    fs.writeFileSync(data, JSON.stringify({ path: vault, character: 'リュウ', control_type: 'クラシック' }));
    const result = run('new-vault.ps1', ['-Data', data], tools);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /Git 2\.28 or later is required/);
    assert.ok(!fs.existsSync(vault));
  }
});
