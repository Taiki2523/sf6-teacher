'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { project, files, temporaryHome } = require('./helpers');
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

test('README のスキルの数と一覧が、配るスキルと一致する', () => {
  const skills = fs.readdirSync(path.join(project, 'skills'));
  assert.ok(readme.includes(`手伝う${skills.length}つのスキル`));
  assert.ok(readme.includes(`「入れました」が${skills.length * 2}行並び`) && readme.includes(`「入れました」が${skills.length * 2}行あるか`));
  for (const skill of skills) assert.ok(readme.includes('| `' + skill + '` |'), skill);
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
  const headings = [...section.replaceAll('`', '').matchAll(/^### (.+)$/gm)].map(m => m[1]);
  assert.deepEqual(headings, ['npx.cmd や git が見つからない', '「スクリプトの実行が無効」と出る',
    'EALLOWGIT と出る', 'スキルが現れない', '「飛ばしました」と出る',
    'Git の名前とメールアドレスを聞かれる', 'dubious ownership と出る、または記録を Git に保存できない',
    'フレーム表を取り込めない', '動画を評価できない', 'HTML から Obsidian へのリンクが開かない']);
  assert.ok(read('bin/install.js').includes('飛ばしました'));
});

test('環境の点検の条件と入手先が、README、手順書、スクリプトで一致する', () => {
  const setup = read('skills/sf6-setup/SKILL.md');
  const script = read('skills/sf6-setup/scripts/check-env.ps1');
  assert.ok(setup.indexOf('scripts/check-env.ps1') < setup.indexOf('scripts/new-vault.ps1'));
  for (const [software, id, version] of [
    ['Node.js', 'OpenJS.NodeJS.LTS', '22.18'], ['Git', 'Git.Git', '2.28'], ['Obsidian', 'Obsidian.Obsidian'],
  ]) {
    const [, site, row] = readme.match(new RegExp(`\\| \\[${software}\\]\\((\\S+)\\)(.+)`));
    const guide = setup.split('\n').find(line => line.startsWith(`| ${software} |`));
    assert.ok(guide?.includes(site) && guide.includes('`winget install --id ' + id + ' -e`'), software);
    if (version) assert.ok(row.includes(version) && script.includes(`'${version}'`), software);
  }
});

test('作成時と作成後でコンボ候補と Git 保存の手順を共有する', () => {
  for (const skill of ['sf6-setup', 'sf6-coach']) {
    const dir = path.join(project, 'skills', skill);
    const text = read(path.join(dir, 'SKILL.md'));
    for (const name of ['コンボ候補の調べ方', 'Git保存手順']) {
      const target = (skill === 'sf6-setup' ? '../sf6-coach/' : '') + 'references/' + name + '.md';
      assert.ok(text.includes('](' + target + ')'), skill + ' ' + target);
      assert.ok(fs.statSync(path.resolve(dir, target)).isFile());
    }
  }
  assert.match(readme, /おすすめのコンボを調べて/);
  assert.match(read('CHANGELOG.md'), /コンボ/);
  assert.match(read('CHANGELOG.md'), /dubious ownership/);
});

test('左右別の記録の決まりを、提案・記録・成長評価から参照する', () => {
  const dir = path.join(project, 'skills/sf6-coach');
  const rules = read(path.join(dir, 'references/左右別の記録.md'));
  assert.match(rules, /試した回数が10回以上/);
  assert.match(rules, /差が20ポイント以上/);
  const coach = read(path.join(dir, 'SKILL.md'));
  const link = '[左右別の記録](references/左右別の記録.md)';
  assert.ok(coach.split('## 相談と練習提案')[1].split('\n## ')[0].includes(link));
  assert.ok(coach.split('## 結果報告と成長確認')[1].split('\n## ')[0].includes(link));
  assert.ok(read(path.join(dir, 'references/成長評価.md')).includes('[左右別の記録](左右別の記録.md)'));
});

test('動画の評価を専用のスキルに案内し、推定と本人の報告を分ける', () => {
  const dir = path.join(project, 'skills/sf6-video');
  assert.ok(read('skills/sf6-coach/SKILL.md').includes('[sf6-video](../sf6-video/SKILL.md)'));
  const entry = read(path.join(dir, 'SKILL.md'));
  const guides = ['判定の基準', '結果の反映'].map(name => {
    assert.ok(entry.includes('](references/' + name + '.md)'), name);
    return read(path.join(dir, 'references', name + '.md'));
  });
  for (const text of [entry, ...guides]) {
    for (const [, target] of text.matchAll(/\]\(([^)\s]+\.md)\)/g)) {
      const base = text === entry ? dir : path.join(dir, 'references');
      assert.ok(fs.statSync(path.resolve(base, target)).isFile(), target);
    }
  }
  const guide = [entry, ...guides].join('\n');
  const scripts = [...guide.matchAll(/scripts\/([\w-]+\.mts)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(scripts)].sort(), ['analyze-video.mts', 'save-video.mts']);
  const code = scripts.map(script => read(path.join(dir, 'scripts', script))).join('\n');
  for (const name of ['ffmpeg-not-found', 'meter-not-found', 'unsupported-video', 'not-ignored', 'git-failed',
    'no-space', 'clip-failed']) {
    assert.ok(guide.includes('`' + name + '`') && code.includes("'" + name + "'"), name);
  }
  // 直す点の項目を、反映先の案とともに必ず返す。
  const fix = entry.split('## 直す点')[1].split('\n## ')[0];
  for (const item of ['場面', '原因の仮説', '改善策', '練習方法', '確認方法']) assert.ok(fix.includes('- ' + item + '：'), item);
  assert.ok(entry.includes('## 反映先の案'));
  // 記録の例は、まとめの時刻から場面の動画へ移動できる。
  const record = guides[1].split('## 練習記録')[1].split('\n## キャラ対策')[0];
  assert.match(record, /\[\[#\^ken-0m22\|0:22\]\]/);
  assert.match(record, /\| \[\[#\^ken-1m05\\\|1:05\]\]/);
  assert.match(record, /_0m22s\.mp4\]\]\n\n\^ken-0m22\n/);
  // Obsidian は時刻を指定したリンクの途中から再生できない。
  assert.doesNotMatch(guide, /\.mp4#t=/);
  assert.match(read('skills/sf6-coach/references/成長評価.md'), /動画からの推定/);
  assert.ok(read('skills/sf6-setup/assets/vault/_gitignore').split('\n').includes('/動画/'));
});

test('README の1行は日本語と空白を含む保管庫だけを許可する', t => {
  const section = readme.split('### `dubious ownership`')[1]?.split('\n##')[0];
  const line = section?.match(/```powershell\n([^\n]+)\n```/)?.[1];
  // 文書から取り出したコマンドを実行する前に内容を限定する。
  assert.equal(line, String.raw`git config --global --add safe.directory ($PWD.Path.Replace('\', '/'))`);
  assert.ok(read('skills/sf6-coach/references/Git保存手順.md').includes(line));
  const home = temporaryHome(t);
  const cwd = path.join(home, '練習 保管庫');
  fs.mkdirSync(cwd);
  const env = { ...process.env, HOME: home, USERPROFILE: home,
    GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
  execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', line], { cwd, env });
  const values = execFileSync('git', ['config', '--global', '--get-all', 'safe.directory'],
    { cwd, env, encoding: 'utf8' });
  assert.deepEqual(values.trimEnd().split(/\r?\n/), [cwd.replaceAll('\\', '/')]);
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
