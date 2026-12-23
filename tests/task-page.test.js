'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { project } = require('./helpers');

const P1 = '1P側（右向き）';
const P2 = '2P側（左向き）';
const LABEL = '最後までつながった回数';
const KEY = 'sf6-task:試験 育成:2026-01-02';
const tasks = [
  { id: 'combo', kind: 'トレモ', title: 'C01を10回', source: '予定', combo: 'C01', count_label: LABEL },
  { id: 'air', kind: 'トレモ', title: '対空を10回', source: '予定', count_label: '落とせた回数' },
  { id: 'plain', kind: 'トレモ', title: 'C01の形を見る', source: '提案', combo: 'C01' },
  { id: 'match', kind: '実戦', title: 'C01を狙う', source: '提案', combo: 'C01', steps: ['差し返し'] },
];

let temp;
let html;

before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'SF6 画面試験 '));
  const vault = path.join(temp, '試験 育成');
  const notes = path.join(vault, 'コンボ', 'コンボレシピ');
  fs.mkdirSync(notes, { recursive: true });
  fs.writeFileSync(path.join(vault, 'キャラ設定.md'), '');
  fs.writeFileSync(path.join(notes, 'C01.md'), '---\ncombo_recipe: "弱P → 中P"\n---\n');
  const data = path.join(temp, 'data.json');
  const out = path.join(temp, 'page.html');
  fs.writeFileSync(data, JSON.stringify({ date: '2026-01-02', theme: '試験', tasks }));
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(project, 'skills/sf6-task/scripts/build-task.ps1'),
    '-Vault', vault, '-Data', data, '-Out', out, '-NoOpen']);
  html = fs.readFileSync(out, 'utf8');
});
after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));

// 画面のスクリプトが使う機能だけを持つ、ブラウザの代わり。
class Element {
  constructor(tag) {
    Object.assign(this, { tag, children: [], attributes: {}, value: '', hidden: false });
    const names = new Set();
    this.classList = { toggle: (name, on) => { if (on) names.add(name); else names.delete(name); } };
  }
  append(...kids) { this.children.push(...kids); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  focus() {}
  select() {}
  all() { return [this, ...this.children.flatMap(k => (k instanceof Element ? k.all() : []))]; }
}

function open(store = {}) {
  const ids = {};
  const copied = [];
  const document = {
    createElement: tag => new Element(tag),
    getElementById: id => (ids[id] ||= new Element('div')),
  };
  document.getElementById('data').textContent =
    html.match(/<script type="application\/json" id="data">([^]*?)<\/script>/)[1];
  vm.runInNewContext(html.match(/<script>([^]*?)<\/script>/)[1], {
    document,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { clipboard: { writeText: async text => { copied.push(text); } } },
  });
  const all = () => ids.panels.all();
  const input = (...words) => {
    const found = all().filter(n => n.tag === 'input' && words.every(w => (n.ariaLabel || '').includes(w)));
    assert.equal(found.length, 1, words.join(' '));
    return found[0];
  };
  return {
    ids, copied, input,
    counts: () => all().filter(n => n.type === 'number').map(n => n.ariaLabel),
    errors: () => all().filter(n => n.className === 'error' && !n.hidden).map(n => n.textContent),
    type(value, ...words) { const i = input(...words); i.value = value; i.oninput(); },
    report: () => ids.report.value.split('\n').filter(line => line.startsWith('・')),
  };
}
const saved = tasks => ({ [KEY]: JSON.stringify({ tasks }) });
const TRIES = '試した回数';
const HITS = '成功した回数';

test('コンボの回数だけを左右に分け、ほかのタスクの欄は変えない', () => {
  assert.deepEqual(open().counts(), [
    `${LABEL}：${P1}：${TRIES}`, `${LABEL}：${P1}：${HITS}`,
    `${LABEL}：${P2}：${TRIES}`, `${LABEL}：${P2}：${HITS}`,
    `落とせた回数：${TRIES}`, `落とせた回数：${HITS}`,
  ]);
});

test('入力の組み合わせごとに、側の名前付きで報告する', () => {
  const states = [
    ['10', '9', '10回中9回'],
    ['10', '0', '10回中0回'],
    ['10', '', '10回試した（成功回数は未記入）'],
    ['', '5', '5回（試した回数は未記入）'],
    ['', '', '未記入'],
  ];
  for (const [t1, h1, text1] of states) {
    for (const [t2, h2, text2] of states) {
      const page = open();
      page.type(t1, P1, TRIES);
      page.type(h1, P1, HITS);
      page.type(t2, P2, TRIES);
      page.type(h2, P2, HITS);
      const empty = !(t1 + h1 + t2 + h2);
      assert.deepEqual(page.report(), empty ? [] : [`・${LABEL}・${P1}：${text1}`, `・${LABEL}・${P2}：${text2}`]);
      assert.equal(page.ids.copy.disabled, empty);
      assert.deepEqual(page.errors(), []);
    }
  }
});

test('誤りのある側を示し、直すまでコピーさせない', async () => {
  for (const [side, other] of [[P1, P2], [P2, P1]]) {
    const page = open();
    page.type('10', other, TRIES);
    page.type('10', other, HITS);
    page.type('5', side, TRIES);
    page.type('6', side, HITS);
    assert.equal(page.ids.copy.disabled, true);
    assert.deepEqual(page.errors(), [`${side}の成功回数が試した回数より多くなっています。`]);
    assert.equal(page.ids.fix.hidden, false);
    assert.ok(page.ids.fix.textContent.includes('C01を10回'));
    assert.ok(page.ids.fix.textContent.includes(side));
    assert.ok(!page.ids.fix.textContent.includes(other));

    page.type('5', side, HITS);
    assert.equal(page.ids.copy.disabled, false);
    assert.equal(page.ids.fix.hidden, true);
    assert.deepEqual(page.errors(), []);
    await page.ids.copy.onclick();
    assert.deepEqual(page.copied, [page.ids.report.value]);
  }
});

test('開き直しても左右の入力が残る', () => {
  const store = {};
  const first = open(store);
  first.type('10', P1, TRIES);
  first.type('9', P1, HITS);
  first.type('8', P2, TRIES);
  const again = open(store);
  assert.equal(again.input(P1, HITS).value, '9');
  assert.equal(again.input(P2, TRIES).value, '8');
  assert.equal(again.ids.report.value, first.ids.report.value);
});

test('更新前の回数を残し、向きは未報告として報告する', () => {
  const store = saved({ combo: { done: true, steps: {}, tries: '10', hits: '7', note: '' } });
  const page = open(store);
  assert.equal(page.input('向きは未報告', HITS).value, '7');
  const legacy = `・${LABEL}（向きは未報告）：10回中7回`;
  assert.deepEqual(page.report(), ['・終わった', legacy]);

  page.type('10', P2, TRIES);
  page.type('5', P2, HITS);
  assert.deepEqual(page.report(), ['・終わった', `・${LABEL}・${P1}：未記入`, `・${LABEL}・${P2}：10回中5回`, legacy]);
  assert.deepEqual(open(store).report(), page.report());

  page.type('11', '向きは未報告', HITS);
  assert.equal(page.ids.copy.disabled, true);
  assert.deepEqual(page.errors(), ['向きが未報告の分の成功回数が試した回数より多くなっています。']);
  // 左右に書き直した人は、元の回数を消せる。
  page.type('', '向きは未報告', TRIES);
  page.type('', '向きは未報告', HITS);
  assert.equal(page.report().length, 3);
  assert.ok(!open(store).counts().some(label => label.includes('向きは未報告')));
});

test('コンボ以外の報告文と誤りの文言は変えない', () => {
  const page = open(saved({ air: { done: false, steps: {}, tries: '10', hits: '6', note: 'あと少し' } }));
  assert.equal(page.ids.report.value,
    '今日の練習結果（2026-01-02）\n\n■ トレモ：対空を10回\n・落とせた回数：10回中6回\n・あと少し');
  page.type('11', '落とせた回数', HITS);
  assert.deepEqual(page.errors(), ['成功回数が試した回数より多くなっています。']);
  assert.equal(page.ids.fix.textContent, '「対空を10回」の成功回数が試した回数より多いため、コピーできません。');
});
