'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { project, files } = require('./helpers');
const read = file => fs.readFileSync(path.resolve(project, file), 'utf8');
const readme = read('README.md');
const command = 'npx.cmd --yes --allow-git=root github:Taiki2523/sf6-teacher';

test('README の導入コマンドと前提ソフト', () => {
  const section = readme.split('## 入れる\n')[1].split('\n## ')[0];
  assert.deepEqual([...section.matchAll(/```powershell\n([^`]*)```/g)].map(m => m[1]), [command + '\n']);
  assert.ok(readme.includes('\n' + command + ' --uninstall\n'));
  assert.doesNotMatch(readme, /node bin\/install\.js|--link|<[^>]+>/);
  for (const [software, site, purpose, check] of [
    ['Claude Code', 'claude.com/', '会話', '起動'],
    ['Codex', 'openai.com/', '会話', '起動'],
    ['Node.js', 'nodejs.org/', '導入', 'node --version'],
    ['Git', 'git-scm.com/', '取得と記録の保存', 'git --version'],
    ['Obsidian', 'obsidian.md/', '保管庫の表示', '起動'],
  ]) {
    const row = readme.split('\n').find(line => line.includes('[' + software + '](https://' + site));
    assert.ok(row?.includes(purpose) && row.includes(check), software);
  }
});

test('配布文書に環境固有のパスを残さない', () => {
  const skills = files(path.join(project, 'skills'));
  for (const file of [...skills, 'README.md', 'CHANGELOG.md']) {
    const text = read(file);
    assert.doesNotMatch(text, /10_Obsidian|[a-z]:[\\/]+Users[\\/]+[^\\/\s<`"']+/i, path.basename(file));
    if (skills.includes(file)) assert.doesNotMatch(text, /キャラ育成(?!保管庫)/, path.basename(file));
  }
});

test('困ったときの見出しと導入時の表示が一致する', () => {
  const section = readme.split('## 困ったとき\n')[1].split('\n## ')[0];
  const headings = section.replaceAll('`', '').split('\n');
  for (const title of ['npx.cmd や git が見つからない', '「スクリプトの実行が無効」と出る',
    'EALLOWGIT と出る', 'スキルが現れない', '「飛ばしました」と出る',
    'Git の名前とメールアドレスを聞かれる', 'フレーム表を取り込めない',
    'HTML から Obsidian へのリンクが開かない']) {
    assert.ok(headings.includes('### ' + title), title);
  }
  assert.ok(read('bin/install.js').includes('飛ばしました'));
});

test('README の節と相対リンク、更新履歴、許諾文', () => {
  assert.deepEqual([...readme.matchAll(/^## (.+)$/gm)].map(m => m[1]), [
    'できること', '必要なもの', '入れる', '最初の保管庫を作る', '毎日の使い方',
    '更新する・外す', '困ったとき', '利用条件',
  ]);
  assert.ok(readme.trimEnd().endsWith('](docs/development.md)'));
  for (const [, target] of readme.matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
    assert.ok(fs.statSync(path.resolve(project, target)).isFile());
  }
  const version = require('../package.json').version;
  const entry = read('CHANGELOG.md').split('## ' + version + '（')[1].split('\n## ')[0];
  assert.match(entry, /^\d{4}-\d\d-\d\d）/);
  assert.ok(entry.includes('### 作成済みの保管庫に必要な作業'));
  for (const file of ['LICENSE', 'skills/sf6-task/references/DESIGN-LICENSE.txt']) {
    assert.ok(readme.includes('](' + file + ')'));
    assert.match(read(file), /Permission is hereby granted, free of charge/);
  }
});
