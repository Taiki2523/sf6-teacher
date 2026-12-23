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

function fail(message) { console.error(message); process.exit(1); }

function files(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).filter(f => f !== MARK).sort();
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
    const ours = path.basename(target) === name && path.basename(path.dirname(target)) === 'skills'
      && (!fs.existsSync(target) || fs.existsSync(path.join(target, '..', 'sf6-setup', 'SKILL.md')));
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

let skipped = 0;
for (const root of ['.claude', '.agents']) {
  const dir = path.join(home, root, 'skills');
  for (const name of names) {
    const dest = path.join(dir, name);
    const from = path.join(source, name);
    const now = inspect(dest, name);
    if (now.kind !== 'none' && !now.ours && !flags.has('--force')) {
      console.error(`飛ばしました: ${dest}\n  ${now.why}。置き換えてよければ --force を付けてください`);
      skipped++;
      continue;
    }
    if (flags.has('--uninstall')) {
      if (now.kind !== 'none') { remove(dest, now); console.log(`外しました: ${dest}`); }
      continue;
    }
    fs.mkdirSync(dir, { recursive: true });
    if (flags.has('--link')) {
      remove(dest, now);
      fs.symlinkSync(from, dest, 'junction');
      console.log(`リンクしました: ${dest}`);
      continue;
    }
    // 途中で失敗しても今の版を失わないよう、別名で用意してから入れ替える。
    const temp = path.join(dir, `.${name}.tmp-${process.pid}`);
    try {
      fs.cpSync(from, temp, { recursive: true });
      fs.writeFileSync(path.join(temp, MARK), JSON.stringify({ package: pkg.name, version: pkg.version, digest: digest(temp) }, null, 2) + '\n');
      remove(dest, now);
      fs.renameSync(temp, dest);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
    console.log(`入れました: ${dest}（${pkg.version}）`);
  }
}
if (skipped) process.exit(1);
if (!flags.has('--uninstall')) console.log('ClaudeとCodexは、新しいセッションから使えます。');
