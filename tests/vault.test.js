'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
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
