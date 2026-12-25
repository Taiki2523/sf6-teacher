import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { Timeline, classify, findDamage, findNeutral, findPokes, findRounds, findScenes, format, findTool, gaps, readLife, readMeter, splitWalk,
  type Life, type State } from '../skills/sf6-video/scripts/analyze-video.mts';
import { run as saveVideo } from '../skills/sf6-video/scripts/save-video.mts';

const { project, temporaryHome } = createRequire(import.meta.url)('./helpers.js') as
  { project: string; temporaryHome: (t: TestContext) => string };
const analyze = path.join(project, 'skills/sf6-video/scripts/analyze-video.mts');

const WIDTH = 1220;
const HEIGHT = 140;
type Color = [number, number, number];
const COLORS: Record<string, Color> = {
  G: [0, 184, 151], R: [195, 42, 95], B: [0, 111, 189], Y: [252, 247, 46], C: [60, 245, 250],
  P: [120, 40, 150], '.': [10, 10, 10], '?': [240, 240, 240],
};
const NAMES: Record<string, State> = {
  G: 'startup', R: 'active', B: 'recovery', Y: 'stun', C: 'air', P: 'other', '.': 'free', '?': 'unknown',
};

/** 'Y3 .2' を 'YYY..' にする。 */
const expand = (text: string) => text.split(' ').map(part => part[0]!.repeat(Number(part.slice(1)))).join('');

/** 人工のメーター。1コマに1マスずつ書き、2周目は前の周を暗くする。 */
class Meter {
  rows: Color[][] = [0, 1].map(() => Array.from({ length: 80 }, () => COLORS['.']!));
  column = -1;
  write(p1: string, p2: string): void {
    this.column = (this.column + 1) % 80;
    if (this.column === 0) {
      this.rows = this.rows.map(row => row.map(color => color.map(v => Math.round(v * 0.7)) as Color));
    }
    [p1, p2].forEach((state, i) => {
      this.rows[i]![this.column] = COLORS[state]!;
      this.rows[i]![(this.column + 1) % 80] = COLORS['.']!;
    });
  }
  pixels(): Uint8Array {
    const pixels = new Uint8Array(WIDTH * HEIGHT * 3).fill(130);
    const paint = (x: number, y: number, w: number, h: number, color: Color) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixels.set(color, (j * WIDTH + i) * 3);
    };
    paint(6, 35, 1206, 32, [0, 0, 0]);
    paint(6, 75, 1206, 32, [0, 0, 0]);
    this.rows.forEach((row, r) => row.forEach((color, i) => paint(10 + i * 15, r ? 79 : 39, 13, 24, color)));
    return pixels;
  }
}

function play(p1: string, p2: string, each?: (meter: Meter, i: number, show: () => void) => void): Timeline {
  const [a, b] = [expand(p1), expand(p2)];
  assert.equal(a.length, b.length);
  const meter = new Meter();
  const timeline = new Timeline();
  let frame = 0;
  const show = () => timeline.add(frame++, readMeter(meter.pixels()));
  show();
  for (let i = 0; i < a.length; i++) {
    meter.write(a[i]!, b[i]!);
    show();
    each?.(meter, i, show);
  }
  return timeline;
}

function states(timeline: Timeline, player: 'p1' | 'p2'): string {
  const letters = Object.fromEntries(Object.entries(NAMES).map(([letter, state]) => [state, letter]));
  return timeline.sections().map(cells => cells.map(cell => letters[cell[player]]).join('')).join('|');
}

test('メーターの色を状態に分ける', () => {
  for (const [letter, color] of Object.entries(COLORS)) assert.equal(classify(...color), NAMES[letter], letter);
  // 圧縮で水色寄りになった緑は、明るさで空中と区別する。
  assert.equal(classify(0, 180, 178), 'startup');
});

test('折り返しても、止まったコマがあっても、書かれた順に復元する', () => {
  const p1 = 'Y30 .10 G6 R3 B20 Y40 .5';
  const p2 = 'G6 R3 B34 Y20 .4 G5 R2 B35 .5';
  const timeline = play(p1, p2, (_meter, i, show) => { if (i % 25 === 3) { show(); show(); } });
  assert.equal(states(timeline, 'p1'), expand(p1));
  assert.equal(states(timeline, 'p2'), expand(p2));
});

test('後から重なる数字と、圧縮による短い読み違いを直す', () => {
  const timeline = play('Y20 .4 G6 R3 B10', 'C28 R3 B12', (meter, i) => {
    if (i === 20) meter.rows[0]![18] = meter.rows[0]![19] = COLORS['?']!;
    if (i === 30) meter.rows[0]![29] = COLORS['C']!;
  });
  assert.equal(states(timeline, 'p1'), expand('Y20 .4 G6 R3 B10'));
  assert.equal(states(timeline, 'p2'), expand('C28 R3 B12'));
});

test('メーターが最初に戻るか隠れたら、区切りをまたいで数えない', () => {
  const timeline = play('Y20 .5 G6 R3', 'B25 .9');
  timeline.add(100, null);
  timeline.add(101, null);
  const meter = new Meter();
  timeline.add(102, readMeter(meter.pixels()));
  for (let i = 0; i < 12; i++) {
    meter.write(i < 6 ? 'G' : 'R', '.');
    timeline.add(103 + i, readMeter(meter.pixels()));
  }
  assert.equal(states(timeline, 'p1'), expand('Y20 .5 G6 R3') + '|' + expand('G6 R6'));
  assert.deepEqual(timeline.unreadable, [[100, 101]]);
});

test('両者が動けるまま75コマ以上たった後の、最初の行動を失わない', () => {
  for (const free of [74, 75, 76, 79, 80]) {
    const timeline = play(`.${free} G4 R3 B8 .2`, `.${free} .17`);
    const own = states(timeline, 'p1');
    assert.match(own, /GGGGRRRBBBBBBBB/, `${free}コマ`);
    assert.equal(timeline.cells.filter(cell => cell.p1 !== 'free').length, 15, `${free}コマ`);
  }
});

test('両者が動けるまま2周目に入っても、前の周の記録を変えない', () => {
  // 空中の水色は、前の周が暗くなると発生の色に見える。最初の空きの有無で、暗くなる前に消えるマスが変わる。
  for (const lead of ['', '.5 ']) {
    for (const free of [30, 71]) {
      const timeline = play(`${lead}Y20 .33 .${free} G4 R3 B8`, `${lead}C20 R3 B30 .${free} .15`);
      assert.match(states(timeline, 'p1'), /Y{20}\.+GGGGRRRB{8}/, `${lead}${free}`);
      assert.match(states(timeline, 'p2'), /C{20}RRRB{30}\.+/, `${lead}${free}`);
      const [punish] = findScenes(timeline.sections(), 1).filter(s => s.kind === 'punish');
      assert.deepEqual([punish?.result, punish?.advantage], ['none', 33], `${lead}${free}`);
    }
  }
});

test('前の周が暗くなった変化を、新しく書かれたマスと数えない', () => {
  const timeline = play('C5 .84', '.77 ?8 R4');
  assert.equal(timeline.cells.length, 89);
  assert.match(states(timeline, 'p2'), /\?{8}RRRR$/);
});

test('誰も動かなかった飛びの時刻は、着地の時とする', () => {
  const [scene] = findScenes(play('.60 G4 R3 B8', 'C30 .30 .15').sections(), 1);
  assert.deepEqual([scene?.kind, scene?.result, scene?.time], ['antiair', 'none', 0.52]);
});

test('メーターがない画面は読まない', () => {
  // 暗転や暗い背景は、枠だけでなくマスの区切りがないことで見分ける。
  const dark = new Uint8Array(WIDTH * HEIGHT * 3).fill(12);
  assert.equal(readMeter(dark), null);
  for (let y = 38; y < 64; y++) for (let x = 10; x < 23; x++) dark.set([0, 184, 151], (y * WIDTH + x) * 3);
  assert.equal(readMeter(dark), null);
  assert.equal(readMeter(new Uint8Array(WIDTH * HEIGHT * 3).fill(130)), null);
});

test('確定反撃の遅れ、成功、出さなかった場面を分ける', () => {
  const scene = (p1: string, p2: string, player: 1 | 2 = 1) => {
    const scenes = findScenes(play(p1, p2).sections(), player).filter(s => s.kind === 'punish');
    assert.equal(scenes.length, 1);
    return scenes[0]!;
  };
  const pick = ({ result, advantage, wait, startup, late }: ReturnType<typeof scene>) =>
    ({ result, advantage, wait, startup, late });
  assert.deepEqual(pick(scene('Y20 .10 G6 R1 B9', 'R8 B25 .3 Y10')),
    { result: 'late', advantage: 13, wait: 10, startup: 7, late: 4 });
  assert.deepEqual(pick(scene('R8 B25 .3 Y10', 'Y20 .10 G6 R1 B9', 2)),
    { result: 'late', advantage: 13, wait: 10, startup: 7, late: 4 });
  // 13F有利に発生7Fなら、6F待っても間に合う。
  assert.deepEqual(pick(scene('Y20 .6 G6 R1 B13', 'R8 B25 Y13')),
    { result: 'in-time', advantage: 13, wait: 6, startup: 7, late: null });
  assert.deepEqual(pick(scene('Y20 .36 G4', 'R8 B25 .27')),
    { result: 'none', advantage: 13, wait: null, startup: null, late: null });
  // 無敵のある技は、発生が白く表示される。
  assert.deepEqual(pick(scene('Y20 .2 ?2 R3 B13', 'R5 B23 .12')),
    { result: 'in-time', advantage: 8, wait: 2, startup: 3, late: null });
  // 相手の硬直の途中で読めなくなったら、有利フレームを推測しない。
  const cut = scene('Y20 .10', 'R8 B22');
  assert.equal(cut.result, 'unknown');
  assert.equal(cut.advantage, null);
  assert.deepEqual(cut.unknown, ['advantage']);
  const hidden = scene('Y20 .2 G6 R1 B9', 'R5 B21 ?4 .8');
  assert.deepEqual([hidden.result, hidden.advantage, hidden.late, hidden.unknown], ['unknown', null, null, ['advantage']]);
  // 硬直の後の白が持続に続けば、無敵のある技なので、硬直の終わりは分かる。
  assert.equal(scene('Y20 .2 G6 R1 B9', 'R5 B21 ?4 R3 B5').advantage, 6);
});

test('相手の硬直の終わりでメーターが止まっても、次の書き直しが見えれば有利フレームを数える', () => {
  const advantage = (after: (timeline: Timeline) => void) => {
    const timeline = play('.10 Y20 .11', 'G6 R4 B31');
    after(timeline);
    const [punish] = findScenes(timeline.sections(), 1).filter(s => s.kind === 'punish');
    return [punish?.result, punish?.advantage];
  };
  const next = new Meter();
  const blank = readMeter(next.pixels());
  next.write('.', 'G');
  const restarted = readMeter(next.pixels());
  assert.deepEqual(advantage(timeline => timeline.add(60, restarted)), ['none', 11]);
  // 途中で隠れるか、消えただけなら、硬直が続いたかもしれない。
  assert.deepEqual(advantage(() => {}), ['unknown', null]);
  assert.deepEqual(advantage(timeline => { timeline.add(60, null); timeline.add(61, restarted); }), ['unknown', null]);
  assert.deepEqual(advantage(timeline => { timeline.add(60, blank); timeline.add(61, restarted); }), ['unknown', null]);
});

test('読めなかった短い区間も、まとめて伝える', () => {
  assert.deepEqual(gaps([[60, 60], [80, 82], [300, 420]]), [[1, 1.4], [5, 7.1]]);
  assert.deepEqual(gaps([]), []);
});

test('対空と起き上がりの候補を出す', () => {
  const of = (p1: string, p2: string) => findScenes(play(p1, p2).sections(), 1);
  assert.deepEqual(of('.25 G4 R3 B20', 'C28 G3 Y21').map(s => [s.kind, s.result, s.startup, s.selfStun]),
    [['antiair', 'hit', 5, false]]);
  assert.deepEqual(of('.20 G6 R3 B9 Y20', 'C28 G7 R3 B20').map(s => [s.kind, s.result, s.selfStun]),
    [['antiair', 'no-hit', true]]);
  assert.deepEqual(of('.36 Y20 .2', 'C28 G7 R3 B20').map(s => [s.kind, s.result, s.selfStun]),
    [['antiair', 'none', true]]);
  // 着地した後に持続が始まる攻撃は、対空に数えない。
  assert.deepEqual(of('.18 G6 R3 B12', 'C24 .15').map(s => [s.kind, s.result]), [['antiair', 'none']]);
  assert.deepEqual(of('.17 G6 R3 B13', 'C24 .15').map(s => [s.kind, s.result]), [['antiair', 'no-hit']]);
  // 飛びの途中で見えなくなれば、出さなかったとは言えない。着地した後の空きは、止まった時間で分かる。
  const jump = (still: number) => {
    const timeline = play('.21', 'C21', (_, i, show) => { for (let k = 0; i === 20 && k < still; k++) show(); });
    timeline.add(22 + still, null);
    return findScenes(timeline.sections(), 1).map(s => [s.kind, s.result, s.unknown]);
  };
  assert.deepEqual(jump(0), [['antiair', 'unknown', ['result']]]);
  assert.deepEqual(jump(40), [['antiair', 'none', []]]);
  // 本人が行動不能の間のジャンプは、対空の候補にしない。
  assert.deepEqual(of('Y58 .1', 'C28 G7 R3 B20 .1').filter(s => s.kind === 'antiair'), []);
  const [okizeme] = of('.50 G6 R3 B20', 'Y60 G6 R3 B10').filter(s => s.kind === 'wakeup');
  assert.deepEqual([okizeme?.result, okizeme?.attackStart, okizeme?.attackEnd, okizeme?.wait, okizeme?.startup],
    ['opponent', -4, -1, 0, 7]);
  // 起き上がりに出した攻撃が空振りし、その硬直に反撃された場面。
  const wakeup = (p1: string, p2: string) => of(p1, p2).filter(s => s.kind === 'wakeup')
    .map(s => [s.result, s.wait, s.startup, s.selfStun]);
  assert.deepEqual(wakeup('Y50 .4 G6 R3 B12 Y20 .2', '.60 G12 R3 B22'), [['self', 4, 7, true]]);
  assert.deepEqual(wakeup('Y50 .4 G6 R3 B18 .16', '.97'), [['self', 4, 7, false]]);
});

test('体力バーの長さを読み、減った分の色、隠れた部分、似た色の背景に惑わされない', () => {
  // 左は中央から外へ、赤が暗くなる。右は青。
  const bar = (p1: number, p2: number) => {
    const pixels = new Uint8Array(1220 * 3).fill(90);
    const paint = (player: number, i: number, color: number[]) => pixels.set(color, (player ? 610 + i : 609 - i) * 3);
    for (let i = 0; i < 610; i++) {
      const u = i / 610;
      if (i < 605 * p1 / 100) paint(0, i, [213 - 79 * u, Math.max(9, 52 - 160 * u), 104 - 80 * Math.min(u, 0.6)].map(Math.round));
      if (i < 605 * p2 / 100) paint(1, i, [15, 104 - 45 * u, 181 - 38 * u].map(Math.round));
    }
    return { pixels, paint };
  };
  const near = (life: Life, expected: Life) => life.forEach((value, i) => {
    if (expected[i] === null) assert.equal(value, null);
    else assert.ok(value !== null && Math.abs(value - expected[i]!) <= 2, `${life} ${expected}`);
  });
  near(readLife(bar(70, 60).pixels), [70, 60]);
  const yellow = bar(0, 60);
  for (let i = 0; i < 121; i++) yellow.paint(0, i, [250, 240, 120]);
  for (let i = 121; i < 300; i++) yellow.paint(0, i, [136, 121, 38]);
  near(readLife(yellow.pixels), [20, 60]);
  const hidden = bar(70, 60);
  for (let i = 100; i < 250; i++) hidden.paint(1, i, [120, 90, 70]);
  for (let i = 480; i < 600; i++) hidden.paint(0, i, [105, 13, 19]);
  near(readLife(hidden.pixels), [70, 60]);
  near(readLife(bar(0, 0).pixels), [null, null]);
  // 残りわずかで白く光るバーは読み、白い背景は読まない。
  const thin = bar(0, 60);
  for (let i = 1; i < 9; i++) thin.paint(0, i, [255, 246, i < 4 ? 205 : i < 6 ? 150 : 200]);
  near(readLife(thin.pixels, [2, 60]), [1, 60]);
  const white = bar(0, 60);
  for (let i = 1; i < 30; i++) white.paint(0, i, [249, 245, 232]);
  near(readLife(white.pixels, [8, 60]), [5, 60]);
  near(readLife(white.pixels, [80, 60]), [null, 60]);
  for (let i = 30; i < 400; i++) white.paint(0, i, [249, 245, 232]);
  near(readLife(white.pixels, [8, 60]), [null, 60]);
});

test('体力が減った場面をまとめ、隠れた一瞬とラウンドの切り替わりを数えない', () => {
  const life: Life[] = [];
  const add = (count: number, p1: number | null, p2: number | null) => { for (let i = 0; i < count; i++) life.push([p1, p2]); };
  add(200, 100, 100);
  add(30, 92, 100); // 200コマ目から、続けて2回減る
  add(150, 85, 100);
  add(40, 85, 30); // 飛んだキャラが隠した一瞬
  add(20, null, null);
  add(200, 85, 100);
  add(200, null, 100); // 残りがなくなり、バーが消える
  add(200, 100, 100); // 次のラウンド
  add(200, 100, 80);
  assert.deepEqual(findDamage(life, 1).map(({ time, player, lost, left }) => [time, player, lost, left]), [
    [3.33, 'self', 15, 85], [10.67, 'self', 85, 0], [17.33, 'opponent', 20, 80],
  ]);
  assert.equal(findDamage(life, 2, 60)[0]!.player, 'opponent');
  assert.equal(findDamage(life, 2, 60)[0]!.time, 4.33);
});

test('倒した後の演出で背景を体力と読み違えても、減りとラウンドの数に入れない', () => {
  const life: Life[] = [];
  const add = (count: number, p1: number | null, p2: number | null) => { for (let i = 0; i < count; i++) life.push([p1, p2]); };
  add(200, 10, 8);
  add(200, 10, null); // 400コマ目までに PLAYER2 が倒れる
  add(100, 64, 16); // 演出の背景
  add(100, 10, null);
  add(1, 10, 3); // 切り替わりの一瞬
  add(200, 100, 100); // 次のラウンド
  add(200, 80, 100);
  add(200, null, 100);
  add(200, 100, 100);
  const damage = findDamage(life, 1);
  assert.deepEqual(damage.map(({ player, lost, left }) => [player, lost, left]), [
    ['opponent', 8, 0], ['self', 20, 80], ['self', 80, 0],
  ]);
  assert.deepEqual(findRounds(damage).map(({ winner }) => winner), ['self', 'opponent']);
});

test('倒れた後の数コマの読み違いで勝敗を落とさず、開始直後の大きな減りで次のラウンドを落とさない', () => {
  const life: Life[] = [];
  const add = (count: number, p1: number | null, p2: number | null) => { for (let i = 0; i < count; i++) life.push([p1, p2]); };
  add(200, 100, 100);
  add(200, 3, 60);
  add(120, null, 60);
  add(100, null, null);
  add(60, 100, 100); // 次のラウンド。1秒で大きく減る
  add(200, 100, 60);
  add(200, 100, 3);
  add(150, 100, null);
  add(5, null, 4); // 勝利画面の背景
  add(300, null, null);
  assert.deepEqual(findRounds(findDamage(life, 1)).map(({ winner }) => winner), ['opponent', 'self']);
  // 残りわずかのバーが、隠れた後にとびとびにしか読めなくても、倒されたとしない。
  const thin: Life[] = Array.from({ length: 1200 }, (_, i) =>
    i < 200 ? [100, 100] : i < 400 ? [1.5, 60] : i < 520 ? [null, 60] : [i < 1000 && i % 4 ? null : 1.5, i < 1000 ? 60 : null]);
  assert.deepEqual(findRounds(findDamage(thin, 1)).map(({ winner }) => winner), ['self']);
  // 範囲の終わりの直前に見え始めたバーでは、決めない。
  const edge: Life[] = Array.from({ length: 530 }, (_, i) => [i >= 400 && i < 520 ? null : 40, 60]);
  assert.deepEqual(findRounds(findDamage(edge, 1)), []);
});

test('一覧を1件1行で書き、JSON として読める', () => {
  const result = { a: { b: 1 }, list: [{ time: 1 }, { time: 2 }], empty: [] };
  assert.deepEqual(JSON.parse(format(result)), result);
  assert.equal(format(result).split('\n').length, 8);
});

test('地上の技を、触れた、空振り、反撃されたに分ける', () => {
  const pokes = (p1: string, p2: string) => findPokes(play(p1, p2).sections(), 1)
    .map(({ player, startup, result }) => [player, startup, result]);
  assert.deepEqual(pokes('.2 G6 R3 B15 .4', '.8 Y18 .4'), [['self', 7, 'touch']]);
  assert.deepEqual(pokes('.2 G6 R3 B15 .4', '.30'), [['self', 7, 'whiff']]);
  assert.deepEqual(pokes('.2 G6 R3 B8 Y20 .3', '.10 G5 R3 B20 .4'), [['self', 7, 'punished'], ['opponent', 6, 'touch']]);
  // アーマーや弾無敵のある技は、発生の途中から別の色になる。
  assert.deepEqual(pokes('.2 G7 P19 R4 B8 .4', '.44'), [['self', 27, 'whiff']]);
  assert.deepEqual(pokes('.30 Y20 .4', '.4 P25 R4 B17 .4'), [['opponent', 26, 'touch']]);
  // 起き上がりの途中や空中の相手への技と、連続技の途中は、地上戦に数えない。
  assert.deepEqual(pokes('.2 G6 R3 B15 .4', 'Y12 .18'), []);
  assert.deepEqual(pokes('.2 G6 R3 B15 .4', 'C30'), []);
});

test('立ち回りの区間から、連続技とダウンと読めない範囲を除き、2秒ずつに分ける', () => {
  const sections = play('.10 G6 R3 B15 .100', '.19 Y60 .55').sections();
  const start = sections[0]![0]!.frame;
  // 60コマのやられを除くと、前は短すぎて残らない。
  const [range, ...rest] = findNeutral(sections, [], 0, 400);
  assert.equal(rest.length, 0);
  assert.ok(Math.abs(range![0] - (start + 79) / 60) < 0.2, String(range));
  assert.deepEqual(findNeutral(sections, [[250, 399]], 0, 400)[0]![1], 4.1);
  assert.deepEqual(findNeutral([], [], 600, 120), [[10, 12]]);
  assert.deepEqual(splitWalk([[10, 14.4], [20, 23], [30, 31.5]]), [10, 12, 20, 21, 30]);
  // 動画の終わりでは、2秒が入るところまで前にずらす。
  assert.deepEqual(splitWalk([[8.5, 10], [1, 3]], 10), [8, 1]);
});

test('ffmpeg を PATH と WinGet のリンクから探し、作業フォルダからは探さない', t => {
  const home = temporaryHome(t);
  const file = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const links = path.join(home, 'Microsoft/WinGet/Links');
  fs.mkdirSync(links, { recursive: true });
  assert.throws(() => findTool('ffmpeg', { PATH: '.', LOCALAPPDATA: home }), { code: 'ffmpeg-not-found' });
  fs.writeFileSync(path.join(links, file), '');
  assert.equal(findTool('ffmpeg', { PATH: '', LOCALAPPDATA: home }), path.join(links, file));
});

test('解析の失敗を理由つきの JSON で返す', t => {
  const home = temporaryHome(t);
  const video = path.join(home, '対戦 録画.mp4');
  fs.writeFileSync(video, 'x');
  // 空の PATH にして、ffmpeg の有無で結果が変わらないようにする。
  const env = { SystemRoot: process.env['SystemRoot'], LOCALAPPDATA: home, PATH: home };
  for (const [args, error] of [
    [['--video', path.join(home, 'なし.mp4'), '--player', '1'], 'video-not-found'],
    [['--video', video], 'player-required'],
    [['--video', video, '--unknown'], 'invalid-argument'],
    [['--video', video, '--walk', '1-2'], 'player-required'],
    [['--video', video, '--player', '1'], 'ffmpeg-not-found'],
  ] as const) {
    const result = spawnSync(process.execPath, [analyze, ...args], { encoding: 'utf8', env });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(JSON.parse(result.stdout).error, error);
  }
});

function vaultWith(t: TestContext, ignore: string) {
  const home = temporaryHome(t);
  const vault = path.join(home, 'リュウ 育成');
  fs.mkdirSync(vault);
  execFileSync('git', ['init', '-q', vault]);
  fs.writeFileSync(path.join(vault, 'キャラ設定.md'), '');
  fs.writeFileSync(path.join(vault, '.gitignore'), ignore);
  const video = path.join(home, '録画 1.MP4');
  fs.writeFileSync(video, 'match-1');
  const save = (file = video, limit?: number) => {
    const { code, output } = saveVideo(['--vault', vault, '--video', file, '--date', '2026-01-02',
      '--opponent', 'ケン'], limit);
    return { code, ...output } as Record<string, any>;
  };
  return { home, vault, video, save };
}

test('動画をコピーし、同じ動画は増やさず、別の動画は上書きしない', t => {
  const { home, vault, video, save } = vaultWith(t, '/動画/\n');
  const first = save();
  assert.deepEqual([first['code'], first['saved'], first['reused']], [0, '動画/2026-01-02_ケン/2026-01-02_ケン.mp4', false]);
  assert.equal(fs.readFileSync(path.join(vault, first['saved']), 'utf8'), 'match-1');
  assert.equal(fs.readFileSync(video, 'utf8'), 'match-1');
  assert.equal(save()['reused'], true);
  const another = path.join(home, '録画 2.mp4');
  fs.writeFileSync(another, 'match-2');
  assert.equal(save(another)['saved'], '動画/2026-01-02_ケン_2/2026-01-02_ケン_2.mp4');
  assert.equal(fs.readFileSync(path.join(vault, first['saved']), 'utf8'), 'match-1');
  assert.equal(fs.readdirSync(path.join(vault, '動画')).length, 2);
  assert.doesNotMatch(execFileSync('git', ['-c', 'core.quotepath=false', '-C', vault, 'status', '--short',
    '--untracked-files=all'], { encoding: 'utf8' }), /動画/);
});

test('拡張子だけが違う動画や、残った短い動画と、別の試合の名前を分ける', t => {
  const { home, vault, save } = vaultWith(t, '/動画/\n');
  const folder = path.join(vault, '動画');
  fs.mkdirSync(path.join(folder, '2026-01-02_ケン'), { recursive: true });
  // 元の動画だけを消した試合。
  fs.writeFileSync(path.join(folder, '2026-01-02_ケン', '2026-01-02_ケン_0m05s.mp4'), 'clip-0');
  assert.equal(save()['saved'], '動画/2026-01-02_ケン_2/2026-01-02_ケン_2.mp4');
  const other = path.join(home, '録画 2.mkv');
  fs.writeFileSync(other, 'match-2');
  assert.equal(save(other)['saved'], '動画/2026-01-02_ケン_3/2026-01-02_ケン_3.mkv');
  assert.ok(!fs.readdirSync(folder, { recursive: true }).some(name => String(name).endsWith('.part')));
});

test('一部だけが Git の対象から外れていても、移せた動画と移せなかった動画を伝える', t => {
  const { vault } = vaultWith(t, '/動画/*\n!/動画/2026-01-03_ケン/\n');
  const folder = path.join(vault, '動画');
  fs.mkdirSync(folder);
  for (const name of ['2026-01-02_ケン.mp4', '2026-01-03_ケン.mp4']) fs.writeFileSync(path.join(folder, name), name);
  const tidy = () => saveVideo(['--vault', vault, '--tidy']).output as { moved: string[]; skipped: { name: string }[] };
  const first = tidy();
  assert.deepEqual(first.moved, ['2026-01-02_ケン/2026-01-02_ケン.mp4']);
  assert.deepEqual(first.skipped.map(file => file.name), ['2026-01-03_ケン.mp4']);
  // 拡張子だけが違う別の試合は、同じフォルダに混ぜない。
  fs.writeFileSync(path.join(folder, '2026-01-02_ケン.mkv'), 'match-2');
  assert.deepEqual(tidy().skipped.map(file => file.name).sort(), ['2026-01-02_ケン.mkv', '2026-01-03_ケン.mp4']);
});

test('Git の対象なら何もコピーせず、設定も変えない', t => {
  const { vault, save } = vaultWith(t, '/.trash/\n');
  assert.deepEqual([save()['code'], save()['error']], [1, 'not-ignored']);
  assert.equal(fs.existsSync(path.join(vault, '動画')), false);
  assert.equal(fs.readFileSync(path.join(vault, '.gitignore'), 'utf8'), '/.trash/\n');
});

test('一部の動画だけが Git の対象から外れていれば、コピーしない', t => {
  for (const ignore of ['/動画/2026-01-02_ケン/\n', '*.mp4\n/動画/sf6-teacher-check\n', '/動画/*\n!/動画/2026-01-02_ケン_2/\n']) {
    const { home, vault, save } = vaultWith(t, ignore);
    save();
    const another = path.join(home, '録画 3.mp4');
    fs.writeFileSync(another, 'match-2');
    assert.equal(save(another)['error'], 'not-ignored');
    assert.equal(fs.existsSync(path.join(vault, '動画', '2026-01-02_ケン_2')), false);
  }
});

test('上限を超えたら古い順に示し、何も消さない', t => {
  const { vault, save } = vaultWith(t, '/動画/\n');
  fs.mkdirSync(path.join(vault, '動画'));
  for (const name of ['2025-12-01_ジュリ.mp4', '2025-11-01_ルーク.mp4']) {
    fs.writeFileSync(path.join(vault, '動画', name), name);
  }
  assert.equal(save()['overLimit'], false);
  const result = save(undefined, 10);
  assert.equal(result['overLimit'], true);
  assert.deepEqual(result['oldest'].map((file: { name: string }) => file.name),
    ['2025-11-01_ルーク.mp4', '2025-12-01_ジュリ.mp4']);
  assert.equal(fs.readdirSync(path.join(vault, '動画')).length, 3);
});

test('直下の動画を試合ごとのフォルダに移し、ほかのファイルと移せないものは残す', t => {
  const { vault, video, save } = vaultWith(t, '/動画/\n');
  const folder = path.join(vault, '動画');
  fs.mkdirSync(path.join(folder, '2026-01-04_ジュリ'), { recursive: true });
  for (const name of ['2026-01-02_ケン.mp4', '2026-01-02_ケン_0m14s.mp4', '2026-01-03_ケン_2.mp4', '2026-01-03_ケン_2_1m05s.mp4',
    '2026-01-04_ジュリ.mp4', '2026-01-04_ジュリ/2026-01-04_ジュリ.mp4', '2026-01-05_リュウ_0m10s.mp4', 'お手本.mp4']) {
    fs.writeFileSync(path.join(folder, name), name === '2026-01-02_ケン.mp4' ? 'match-1' : name);
  }
  // 直下にある同じ動画は、増やさずに使う。
  const same = save();
  assert.deepEqual([same['saved'], same['reused'], same['loose']], ['動画/2026-01-02_ケン.mp4', true, 5]);
  const { code, output } = saveVideo(['--vault', vault, '--tidy']);
  const { moved, skipped } = output as { moved: string[]; skipped: { name: string }[] };
  assert.equal(code, 0);
  assert.deepEqual(moved.sort(), ['2026-01-02_ケン/2026-01-02_ケン.mp4', '2026-01-02_ケン/2026-01-02_ケン_0m14s.mp4',
    '2026-01-03_ケン_2/2026-01-03_ケン_2.mp4', '2026-01-03_ケン_2/2026-01-03_ケン_2_1m05s.mp4'].sort());
  assert.deepEqual(skipped.map(file => file.name), ['2026-01-04_ジュリ.mp4']);
  assert.equal(fs.readFileSync(path.join(folder, '2026-01-04_ジュリ/2026-01-04_ジュリ.mp4'), 'utf8'), '2026-01-04_ジュリ/2026-01-04_ジュリ.mp4');
  assert.deepEqual(fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name).sort(),
    ['2026-01-04_ジュリ.mp4', '2026-01-05_リュウ_0m10s.mp4', 'お手本.mp4'].sort());
  // 移した後も、同じ動画と分かる。
  assert.equal(save()['saved'], '動画/2026-01-02_ケン/2026-01-02_ケン.mp4');
  assert.equal(fs.readFileSync(video, 'utf8'), 'match-1');
});

test('立ち回りの一覧は、--detail を付けたときだけ30組を超えて作る', t => {
  const home = temporaryHome(t);
  const video = path.join(home, 'long.mp4');
  if (spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=60:d=64', '-preset', 'ultrafast', video]).status !== 0) {
    return t.skip('ffmpeg がない');
  }
  const walk = (...extra: string[]) => spawnSync(process.execPath, [analyze, '--video', video, '--player', '1',
    '--walk', '0-62', '--out', path.join(home, 'walk'), ...extra], { encoding: 'utf8' });
  assert.equal(JSON.parse(walk().stdout).error, 'invalid-argument');
  const { sheets } = JSON.parse(walk('--detail').stdout) as { sheets: { blocks: number[] }[] };
  assert.equal(sheets.length, 6);
  assert.equal(sheets.flatMap(sheet => sheet.blocks).at(-1), 60);
});

test('短い動画の時刻の指定が誤っていれば、何もコピーしない', t => {
  const { vault, video } = vaultWith(t, '/動画/\n');
  for (const clips of ['', '1,', '-1', 'abc', Array(21).fill('1').join(',')]) {
    const { code, output } = saveVideo(['--vault', vault, '--video', video, '--date', '2026-01-02', '--opponent', 'ケン',
      `--clips=${clips}`]);
    assert.deepEqual([code, (output as { error: string }).error], [1, 'invalid-argument'], clips);
  }
  assert.equal(fs.existsSync(path.join(vault, '動画')), false);
});

test('保管庫、日付、対戦キャラの指定を確かめる', t => {
  const { home, vault, video } = vaultWith(t, '/動画/\n');
  const error = (...args: string[]) => (saveVideo(args).output as { error: string }).error;
  assert.equal(error('--vault', home, '--video', video, '--date', '2026-01-02', '--opponent', 'ケン'), 'not-a-vault');
  assert.equal(error('--vault', vault, '--video', video, '--date', '../x', '--opponent', 'ケン'), 'invalid-argument');
  assert.equal(error('--vault', vault, '--video', video, '--date', '2026-01-02', '--opponent', '/?'), 'invalid-argument');
});
