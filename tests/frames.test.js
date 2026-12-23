'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { project, temporaryHome, files } = require('./helpers');

const scripts = path.join(project, 'skills/sf6-setup/scripts');
const extractor = fs.readFileSync(path.join(scripts, 'extract-frames.js'), 'utf8');

// 抽出スクリプトが使う機能だけを持つ、ブラウザの代わり。
class Text {
  constructor(data) { Object.assign(this, { nodeType: 3, nodeName: '#text', data, childNodes: [] }); }
  get textContent() { return this.data; }
}

class Element {
  constructor(tag, attributes, children) {
    const name = tag.toUpperCase();
    Object.assign(this, { nodeType: 1, nodeName: name, tagName: name, attributes });
    this.childNodes = children.map(c => (typeof c === 'string' ? new Text(c) : c));
  }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  get innerText() { return this.textContent; }
  get rows() { return this.querySelectorAll('tr'); }
  get cells() { return this.children; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  querySelectorAll(selector) {
    const parts = selector.split(' ~ ');
    // 対応していない書き方を、「該当なし」と取り違えない。
    if (parts.length > 2 || !parts.every(p => /^[a-z]+$/.test(p))) throw new Error(`未対応のセレクター: ${selector}`);
    const target = parts.pop().toUpperCase();
    const before = parts.length ? parts[0].toUpperCase() : null;
    return this.children.flatMap((child, i, all) => {
      const match = child.tagName === target && (!before || all.slice(0, i).some(s => s.tagName === before));
      return [...(match ? [child] : []), ...child.querySelectorAll(selector)];
    });
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

const el = (tag, ...children) => new Element(tag, {}, children);
const icon = key => new Element('img', { src: `/images/${key}.png` }, []);
const list = (...items) => el('ul', ...items.map(item => el('li', item)));

// 以下の技名と数値は、すべて試験用の架空のもの。
function move(name, input, values = {}) {
  const v = { startup: '', active: '', recovery: '', hit: '', guard: '', cancel: '', damage: '', scaling: [],
    drive_gain: '', drive_guard: '', drive_pc: '', sa: '', attribute: '', notes: [], ...values };
  return el('tr',
    el('td', el('span', name), el('p', ...input)),
    el('td', v.startup), el('td', ...[v.active].flat()), el('td', v.recovery), el('td', v.hit), el('td', v.guard),
    el('td', v.cancel), el('td', v.damage), el('td', list(...v.scaling)), el('td', v.drive_gain),
    el('td', v.drive_guard), el('td', v.drive_pc), el('td', v.sa), el('td', v.attribute), el('td', list(...v.notes)));
}
const section = name => el('tr', el('td', name));
const page = (...rows) => el('body', el('table', el('tr', el('th', '技名'), el('th', '発生')), ...rows));

const normal = move('しゃがみ試験突き', [icon('key-d'), icon('key-plus'), icon('icon_punch_m'), '中'], {
  startup: '91', active: '92-93', recovery: '94', hit: '95', guard: '-96', cancel: 'C', damage: '9100',
  scaling: ['始動補正91%', '乗算補正92%'], drive_gain: '9200', drive_guard: '-9300', drive_pc: '-9400', sa: '9500',
  attribute: '上', notes: ['架空の備考'],
});
const special = move('弱 架空波（試作）', [icon('key-d'), icon('key-dr'), icon('key-r'), icon('icon_punch_l'), '弱'], {
  startup: '81', active: [el('label', '詳細'), el('div', '82-83, 85-86')], recovery: '全体 87', hit: 'D', guard: '-8～+9',
});

function extract(body) {
  const result = vm.runInNewContext(extractor, { document: body });
  // 別の実行環境で作られた配列は、そのままでは厳密な比較に通らない。
  return JSON.parse(JSON.stringify(result));
}

function records({ lines }) {
  const [head, ...rows] = lines.map(line => line.split('|'));
  return rows.map(row => Object.fromEntries(head.map((key, i) => [key, row[i]])));
}

function newVault(t) {
  const temp = temporaryHome(t);
  const vault = path.join(temp, '試験 育成');
  fs.cpSync(path.join(project, 'skills/sf6-setup/assets/vault/コンボ'), path.join(vault, 'コンボ'), { recursive: true });
  return { temp, vault, notes: path.join(vault, 'コンボ/フレームデータ'), index: path.join(vault, 'コンボ/フレーム表.md') };
}

function importRows({ temp, vault }, { lines, sum }, args = ['-Retrieved', '2026-01-02']) {
  const data = path.join(temp, 'rows.txt');
  fs.writeFileSync(data, lines.join('\n') + '\n');
  const result = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(scripts, 'import-frames.ps1'), '-Vault', vault, '-Data', data, '-Sum', String(sum), ...args], { encoding: 'utf8' });
  if (result.error) throw result.error;
  return { code: result.status, output: result.stdout + result.stderr };
}

// 照合値は合っているが中身に問題がある行を作るための計算。
function checksum(lines) {
  let sum = 0;
  const text = lines.join('\n');
  for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) % 4294967291;
  return sum;
}

const snapshot = dir => files(dir).sort().map(file => [file, fs.readFileSync(file, 'utf8')]);

// 失敗したときに、理由を示し、保管庫を何も変えないことを確かめる。
function rejects(target, rows, message, args) {
  const before = snapshot(target.vault);
  const result = importRows(target, rows, args);
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, message);
  assert.deepEqual(snapshot(target.vault), before);
}

test('架空の表を抽出し、技別ノートと索引に取り込む', t => {
  const data = extract(page(section('通常技'), normal, section('必殺技'), special));
  assert.equal(data.count, 2);
  assert.deepEqual(data.warnings, []);
  assert.deepEqual(data.unknownIcons, []);
  assert.deepEqual(data.notes, ['しゃがみ試験突き: 架空の備考']);

  const target = newVault(t);
  const result = importRows(target, data, ['-Retrieved', '2026-01-02', '-Year', '9', '-Act', '8']);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /OK: 2 move\(s\) in 2 group\(s\)/);
  assert.deepEqual(fs.readdirSync(target.notes).filter(name => name.endsWith('.md')).sort(),
    ['しゃがみ試験突き.md', '弱 架空波（試作）.md'].sort());

  assert.equal(fs.readFileSync(path.join(target.notes, 'しゃがみ試験突き.md'), 'utf8'), `---
frame_order: 1
frame_name: "しゃがみ試験突き"
frame_group: "しゃがみ通常技"
frame_input: "↓＋中P"
frame_startup: 91
frame_active: "92-93"
frame_recovery: "94"
frame_hit: "+95"
frame_guard_min: -96
frame_guard_max: -96
frame_cancel: "C"
frame_damage: "9100"
frame_attribute: "上"
frame_scaling: "始動補正91%／乗算補正92%"
frame_drive_gain: "9200"
frame_drive_guard: "-9300"
frame_drive_pc: "-9400"
frame_sa: "9500"
---

# しゃがみ試験突き

[[フレーム表#しゃがみ通常技|しゃがみ通常技の注意点]] · [[フレーム一覧.base|一覧]] · [[フレーム表|取得日・出典]]
`);
  const wave = fs.readFileSync(path.join(target.notes, '弱 架空波（試作）.md'), 'utf8');
  for (const line of ['frame_group: "架空波"', 'frame_input: "↓↘→弱P"', 'frame_active: "82-83, 85-86"', 'frame_hit: "D"',
    'frame_guard_min: -8', 'frame_guard_max: 9', 'frame_damage: "—"']) {
    assert.ok(wave.split('\n').includes(line), line);
  }

  const index = fs.readFileSync(target.index, 'utf8');
  for (const line of ['retrieved: 2026-01-02', 'sf6_year: 9', 'sf6_act: 8', '## しゃがみ通常技', '## 架空波']) {
    assert.ok(index.split('\n').includes(line), line);
  }
});

test('年と ACT を省くと、索引では空欄のまま残る', t => {
  const target = newVault(t);
  const result = importRows(target, extract(page(section('通常技'), normal)));
  assert.equal(result.code, 0, result.output);
  assert.match(fs.readFileSync(target.index, 'utf8'), /^sf6_year:\nsf6_act:\nretrieved: 2026-01-02$/m);
});

test('列数の違う行は抽出せず、警告する', () => {
  const short = el('tr', el('td', el('span', '欠けた技')), el('td', '91'));
  const data = extract(page(section('通常技'), short, normal));
  assert.deepEqual(data.warnings, ['列数が2: 欠けた技']);
  assert.deepEqual(records(data).map(r => [r.order, r.file]), [['1', 'しゃがみ試験突き']]);
});

test('表がなければ、抽出はエラーを返す', () => {
  assert.deepEqual(extract(el('body')), { error: '表が見つからない' });
});

test('確認が必要な値と未知のアイコンを知らせる', () => {
  const data = extract(page(section('特殊技'),
    move('架空掌', [icon('key-test')], { startup: '91+2', guard: 'D' }), move('架空掌', [])));
  assert.deepEqual(data.unknownIcons, ['key-test']);
  assert.deepEqual(data.warnings, ['発生が数値でない: 架空掌 = 91+2', 'ガード差が数値でない: 架空掌 = D', '同名の技: 架空掌（2）']);
  const [first, second] = records(data);
  assert.deepEqual([first.input, first.startup, first.guard_min, first.guard_note], ['[key-test]', '', '', 'D']);
  assert.deepEqual([second.file, second.name, second.input], ['架空掌（2）', '架空掌', '（入力なし）']);
});

test('ファイル名に使えない文字は、全角に置き換えて取り込める', t => {
  const data = extract(page(section('特殊技'), move('[空中] 架空/掌?', [])));
  assert.equal(records(data)[0].file, '【空中】 架空／掌？');
  const target = newVault(t);
  const result = importRows(target, data);
  assert.equal(result.code, 0, result.output);
  assert.match(fs.readFileSync(path.join(target.notes, '【空中】 架空／掌？.md'), 'utf8'), /^frame_name: "\[空中\] 架空\/掌\?"$/m);
});

test('照合値が合わない行は取り込まない', t => {
  const data = extract(page(section('通常技'), normal, section('必殺技'), special));
  const target = newVault(t);
  rejects(target, { ...data, lines: data.lines.map(line => line.replace('9100', '9101')) }, /the rows differ from the page/);
  rejects(target, { ...data, lines: data.lines.slice(0, -1) }, /the rows differ from the page/);
  rejects(target, { ...data, sum: data.sum + 1 }, /the rows differ from the page/);
});

test('照合値が合っていても、不正な行があれば一件も取り込まない', t => {
  const { lines } = extract(page(section('通常技'), normal, section('必殺技'), special));
  const target = newVault(t);
  const [head, first, second] = lines;
  const renamed = file => second.split('|').map((v, i) => (i === 1 ? file : v)).join('|');
  for (const [line, message] of [
    [second.slice(0, second.lastIndexOf('|')), /wrong number of columns/],
    [second + '|余分', /wrong number of columns/],
    [renamed(first.split('|')[1]), /duplicated file name/],
    [renamed('架空/波'), /bad file name/],
    [renamed(''), /bad file name/],
  ]) {
    const rows = [head, first, line];
    rejects(target, { lines: rows, sum: checksum(rows) }, message);
  }
});

test('取り込み先や引数が正しくなければ取り込まない', t => {
  const data = extract(page(section('通常技'), normal));
  const target = newVault(t);
  rejects(target, data, /Retrieved must be YYYY-MM-DD/, ['-Retrieved', '2026/01/02']);
  rejects(target, data, /Year and Act must be numbers/, ['-Retrieved', '2026-01-02', '-Year', 'x']);
  fs.writeFileSync(path.join(target.notes, '既存の技.md'), '本人の記録\n');
  rejects(target, data, /already has frame notes/);
  fs.rmSync(target.index);
  rejects(target, data, /not a vault/);
});
