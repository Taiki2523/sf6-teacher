#!/usr/bin/env node
// スキルを、ClaudeとCodexのユーザー共通の置き場に入れる。使い方は README.md。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MARK = '.sf6-skills.json';
const pkg = require('../package.json');
const source = path.join(__dirname, '..', 'skills');
const names = fs.readdirSync(source).filter(n => fs.existsSync(path.join(source, n, 'SKILL.md')));

if (process.platform !== 'win32') fail('このスキルは Windows 専用です。');

const args = process.argv.slice(2);
const known = ['--link', '--uninstall', '--force', '--home'];
let home = os.homedir();
const flags = new Set();
for (let i = 0; i < args.length; i++) {
  if (!known.includes(args[i])) fail(`使えない指定です: ${args[i]}（使えるもの: ${known.join(' ')}）`);
  if (args[i] !== '--home') { flags.add(args[i]); continue; }
  home = args[++i];
  if (!home || !path.isAbsolute(home)) fail('--home には絶対パスを指定してください');
}
if (flags.has('--link') && flags.has('--uninstall')) fail('--link と --uninstall は同時に使えません');

if (flags.has('--link') && !fs.existsSync(path.join(__dirname, '..', '.git'))) {
  fail('--link は開発用のリポジトリでだけ使えます。');
}

function fail(message) { console.error(message); process.exit(1); }

function files(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).filter(f => f !== MARK).sort();
}
// fs.cpSync は使わない。Node.js 22 の一部の版は、Windows で日本語を含む場所へのフォルダのコピーに失敗する。
function copy(from, to) {
  for (const f of files(from)) {
    const dest = path.join(to, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(from, f), dest);
  }
}
function digest(dir) {
  const h = crypto.createHash('sha256');
  for (const f of files(dir)) h.update(f + '\0').update(fs.readFileSync(path.join(dir, f))).update('\0');
  return h.digest('hex');
}

// 置き場にあるものを見分ける。このパッケージが入れたものだけを、確認なしで置き換えてよい。
function inspect(dest, name) {
  let stat;
  try { stat = fs.lstatSync(dest); } catch (e) { if (e.code === 'ENOENT') return { kind: 'none' }; throw e; }
  if (stat.isSymbolicLink()) {
    const target = path.resolve(path.dirname(dest), fs.readlinkSync(dest));
    const skills = path.dirname(target);
    let ours = false;
    if (path.basename(target) === name && path.basename(skills) === 'skills') {
      try {
        const manifest = path.join(skills, '..', 'package.json');
        ours = fs.statSync(target).isDirectory() && JSON.parse(fs.readFileSync(manifest, 'utf8')).name === pkg.name;
      } catch {
        return { kind: 'link', ours: false, why: `リンク先またはパッケージ名を確認できません（${target}）` };
      }
    }
    return { kind: 'link', ours, why: `別の場所へのリンクです（${target}）` };
  }
  let mark;
  try { mark = JSON.parse(fs.readFileSync(path.join(dest, MARK), 'utf8')); } catch (e) {}
  if (!mark || mark.package !== pkg.name) return { kind: 'dir', ours: false, why: '同じ名前の別のスキルがあります' };
  return { kind: 'dir', ours: digest(dest) === mark.digest, version: mark.version, why: '入れた後に中身が編集されています' };
}
function remove(dest, now) {
  // リンクは、リンク先に触れずにリンクだけを外す。
  if (now.kind === 'link') fs.unlinkSync(dest);
  else if (now.kind === 'dir') fs.rmSync(dest, { recursive: true });
}

function replace(from, dest, now, link) {
  const work = fs.mkdtempSync(dest + '.tmp-');
  const next = path.join(work, 'next');
  const previous = path.join(work, 'previous');
  let saved = false;
  try {
    if (link) fs.symlinkSync(from, next, 'junction');
    else {
      copy(from, next);
      const mark = { package: pkg.name, version: pkg.version, digest: digest(next) };
      fs.writeFileSync(path.join(next, MARK), JSON.stringify(mark, null, 2) + '\n');
    }
    if (now.kind !== 'none') {
      fs.renameSync(dest, previous);
      saved = true;
    }
    try {
      fs.renameSync(next, dest);
    } catch (error) {
      if (saved) {
        fs.renameSync(previous, dest);
        saved = false;
      }
      throw error;
    }
    saved = false;
    remove(previous, now);
  } finally {
    // 復元にも失敗した場合は退避分を残す。
    if (saved) console.error('前の版の退避先: ' + previous);
    else fs.rmSync(work, { recursive: true, force: true });
  }
}

let skipped = 0;
for (const root of ['.claude', '.agents']) {
  const dir = path.join(home, root, 'skills');
  for (const name of names) {
    const dest = path.join(dir, name);
    const from = path.join(source, name);
    const now = inspect(dest, name);
    if (now.kind !== 'none' && !now.ours && !flags.has('--force')) {
      console.error(`飛ばしました: ${dest}\n  ${now.why}。--force を付けると編集内容が失われます。必要なファイルを別の場所に保存してから実行してください`);
      skipped++;
      continue;
    }
    if (flags.has('--uninstall')) {
      if (now.kind !== 'none') { remove(dest, now); console.log(`外しました: ${dest}`); }
      continue;
    }
    fs.mkdirSync(dir, { recursive: true });
    const link = flags.has('--link');
    try {
      replace(from, dest, now, link);
    } catch (error) {
      fail('入れ替えに失敗しました: ' + dest + '\n' + error.message);
    }
    const action = link ? 'リンクしました' : '入れました';
    console.log(`${action}: ${dest}（${pkg.version}）`);
  }
}
if (skipped) process.exit(1);
if (!flags.has('--uninstall')) {
  console.log('Claude または Codex で新しいセッションを始めてください。');
  console.log('例「リュウの保管庫を作って」');
  console.log('README: https://github.com/Taiki2523/sf6-teacher#readme');
}
