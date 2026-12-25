// 録画のフレームメーターを読み、評価の候補を JSON で返す。良し悪しは決めない。
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

// 1920x1080 にそろえた画面での、メーターの位置。色の情報が2画素ごとなので、偶数にする。
const AREA = { x: 350, y: 764, width: 1220, height: 140 };
const METER_BYTES = AREA.width * AREA.height * 3;
// 体力バーの、名前や「YOU」の文字が重ならない高さ。左右を同じ幅にそろえ、メーターの下に並べて一度に読む。
const LIFE = { y: 92, width: 680, x: [190, 1046], pixels: AREA.width / 2 } as const;
const LIFE_ROWS = 2;
const LIFE_HOLD = 90;
const LIFE_TRIM = 14;
// 満タンのバーの色。画面の中央から外側への位置ごとに、左右それぞれの rgb。間は直線で補う。
const LIFE_COLOR: [number, number[], number[]][] = [
  [0, [213, 52, 104], [44, 112, 183]], [75, [209, 43, 99], [38, 106, 179]], [150, [199, 21, 84], [13, 96, 175]],
  [225, [188, 19, 79], [15, 91, 172]], [300, [178, 17, 73], [14, 84, 165]], [375, [166, 13, 66], [14, 78, 159]],
  [450, [153, 9, 59], [17, 70, 152]], [525, [140, 32, 61], [33, 72, 150]], [610, [134, 47, 70], [50, 75, 143]],
];
const LIFE_EXPECTED = ([1, 2] as const).map(side => Array.from({ length: LIFE.pixels }, (_, i) => {
  const next = LIFE_COLOR.findIndex(entry => entry[0] > i);
  const [from, to] = [LIFE_COLOR[next - 1]!, LIFE_COLOR[next]!];
  return from[side].map((value, c) => value + (to[side][c]! - value) * (i - from[0]) / (to[0] - from[0]));
}));
const FRAME_BYTES = METER_BYTES + AREA.width * LIFE_ROWS * 3;
const COLUMNS = 80;
const PITCH = 15;
const FIRST_X = 9;
const ROW_Y = [42, 83] as const;
const BORDER_Y = [37, 65, 76, 104] as const;
const FPS = 60;
const MAX_SHOTS = 20;
// 立ち回りの一覧。2秒ごとの1組を、横2組、縦3組で1枚にする。
const BLOCK = { seconds: 2, perSheet: 6 };
const MAX_SHEETS = 5;
// 技が当たったときの一瞬の停止より長い時間。
const REST = 30;

export type State = 'startup' | 'active' | 'recovery' | 'stun' | 'air' | 'free' | 'other' | 'unknown';
export type Reading = [State[], State[]];
/** start は、直前のマスと続いていないことを示す。 */
export type Cell = { frame: number; p1: State; p2: State; start: boolean };
type Run = { state: State; from: number; to: number };

export type Scene = {
  id: string;
  time: number;
  kind: 'punish' | 'antiair' | 'wakeup';
  result: string;
  advantage?: number | null;
  wait?: number | null;
  startup?: number | null;
  late?: number | null;
  selfStun?: boolean;
  attackStart?: number | null;
  attackEnd?: number | null;
  unknown: string[];
};

/** 左右の体力の残り（%）。 */
export type Life = [number | null, number | null];
/** 体力の減り。lost と left は、最大体力に対する割合（%）。 */
export type Damage = { time: number; end: number; player: 'self' | 'opponent'; lost: number; left: number };
export type Round = { end: number; winner: 'self' | 'opponent' };
/** 両者が立ち回っている間に出した地上の技。 */
export type Poke = { time: number; player: 'self' | 'opponent'; startup: number;
  result: 'touch' | 'whiff' | 'punished' };

export class VideoError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function classify(r: number, g: number, b: number): State {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (max < 60) return 'free';
  if (range / max < 0.35) return 'unknown';
  let hue = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  hue *= 60;
  if (hue > 40 && hue < 75) return 'stun';
  // 圧縮で緑と水色の色合いが近づくため、書かれたばかりのマスの明るさでも分ける。
  if (hue > 140 && hue < 200 && max >= 215) return 'air';
  if (hue > 140 && hue < 192) return 'startup';
  if (hue >= 192 && hue < 230) return 'recovery';
  if (hue > 310 || hue < 15) return 'active';
  return 'other';
}

/** メーターの部分の画素（rgb24）を読む。枠が見えなければ null。 */
export function readMeter(pixels: Uint8Array): Reading | null {
  let dark = 0;
  for (const y of BORDER_Y) {
    for (let i = 0; i < COLUMNS; i++) {
      const p = (y * AREA.width + FIRST_X + i * PITCH + 6) * 3;
      if (Math.max(pixels[p]!, pixels[p + 1]!, pixels[p + 2]!) < 70) dark++;
    }
  }
  if (dark < BORDER_Y.length * COLUMNS * 0.9) return null;
  // 暗転や暗い背景と分けるため、空きのマスにも残る、マスの間の黒い線を確かめる。
  const brightness = (x: number, y: number) => {
    let sum = 0;
    for (let dy = 0; dy < 20; dy += 2) {
      const p = ((y + dy) * AREA.width + x) * 3;
      sum += Math.max(pixels[p]!, pixels[p + 1]!, pixels[p + 2]!);
    }
    return sum / 10;
  };
  let lines = 0;
  for (const y of ROW_Y) {
    for (let i = 1; i < COLUMNS; i++) {
      const x = FIRST_X + i * PITCH;
      if (brightness(x + 6, y) - brightness(x, y) >= 4) lines++;
    }
  }
  // 手元の録画では、メーターがあれば4割以上、暗転なら2割未満だった。
  if (lines < ROW_Y.length * (COLUMNS - 1) * 0.3) return null;
  const middle = (x: number, y: number, channel: number) => {
    const values: number[] = [];
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 4; dx++) values.push(pixels[((y + dy) * AREA.width + x + dx) * 3 + channel]!);
    }
    values.sort((a, b) => a - b);
    return (values[7]! + values[8]!) / 2;
  };
  const row = (y: number) => Array.from({ length: COLUMNS }, (_, i) => {
    const x = FIRST_X + i * PITCH + 4;
    return classify(middle(x, y, 0), middle(x, y, 1), middle(x, y, 2));
  });
  return [row(ROW_Y[0]), row(ROW_Y[1])];
}

/** 体力バー（左右をつないだ rgb24 の1行）から、残りの割合を読む。バーが見えない側は null。 */
/** last は、前に読めた残り。 */
export function readLife(pixels: Uint8Array, last: Life = [null, null]): Life {
  return ([0, 1] as const).map(player => {
    // i は画面の中央からの位置。バーの色は位置で決まるので、似た色の背景と区別できる。
    const filled = (i: number) => {
      const p = (player ? LIFE.pixels + i : LIFE.pixels - 1 - i) * 3;
      const [r, g, b] = [pixels[p]!, pixels[p + 1]!, pixels[p + 2]!];
      // 残りが少ないと明るい黄色に変わる。減った直後に残る暗い黄色は、残りに数えない。
      if (r > 225 && g > 215 && b < 190) return true;
      const color = LIFE_EXPECTED[player]![i]!;
      // 残りの端の近くは明るくなり、左は緑、右は赤の値が上がる。
      return [r, g, b].every((value, c) => value >= color[c]! - 16 && value <= color[c]! + (c === 1 - player ? 46 : 20));
    };
    // 減ると外側から消える。飛んだキャラなどが途中を隠すので、続いた部分のうち最も外側を端とする。
    let end = 0;
    let length = 0;
    for (let i = 0; i < LIFE.pixels; i++) {
      length = filled(i) ? length + 1 : 0;
      if (length >= 8) end = i + 1;
    }
    if (!end && (last[player] ?? 100) <= 30) {
      // 残りがわずかだと、バーが白く光り、細い線だけになることもある。明るい色は背景と紛れるので、残りが少ないときの、中央から続く短い部分だけを認める。
      const bright = (i: number) => {
        const p = (player ? LIFE.pixels + i : LIFE.pixels - 1 - i) * 3;
        return pixels[p]! > 215 && pixels[p + 1]! > 215;
      };
      let i = 3;
      while (i < LIFE.pixels && bright(i)) i++;
      if (i >= 8 && i <= LIFE.pixels * 0.3) end = i;
    }
    return end ? Math.min(100, end / (LIFE.pixels - 5) * 100) : null;
  }) as Life;
}

/** 体力が減った場面を、続けて減った分をまとめて返す。 */
export function findDamage(life: Life[], player: 1 | 2, offset = 0): Damage[] {
  const found: Damage[] = [];
  /** 満タンに戻ったコマ。次のラウンドの始まり。 */
  const refills: [number[], number[]] = [[], []];
  for (const side of [0, 1] as const) {
    const readable = life.flatMap((value, i) => value[side] === null ? [] : [{ frame: i, value: value[side] }]);
    // ラウンドの直後に大きく減ることもあるので、満タンは0.5秒続けば認める。
    let full = 0;
    for (const { frame, value } of readable) {
      full = value >= 90 ? full + 1 : 0;
      if (full === FPS / 2) refills[side].push(frame);
    }
    let level: number | null = null;
    let current: Damage | null = null;
    let last = -Infinity;
    const lose = (frame: number, value: number) => {
      const time = Math.round((frame + offset) / FPS * 100) / 100;
      if (!current || frame - last > FPS) {
        current = { time, end: time, player: side === player - 1 ? 'self' : 'opponent', lost: 0, left: 0 };
        found.push(current);
      }
      current.lost += level! - value;
      current.left = Math.round(value);
      current.end = time;
      level = value;
      last = frame;
    };
    readable.forEach(({ frame }, i) => {
      // 体力はラウンドの途中で大きくは増えない。隠れて短く見えたのを減ったと読まないよう、この後しばらくの
      // 大きい方の値を使う。背景を続きと読み違えることもあるので、上の数コマは除く。
      const window = readable.slice(i, i + LIFE_HOLD).filter(item => item.frame < frame + LIFE_HOLD * 2);
      const values = window.map(item => item.value).sort((a, b) => b - a);
      const value = values[Math.min(LIFE_TRIM, values.length - 1)]!;
      const low = values[Math.floor(values.length * 0.7)]!;
      if (window.length < LIFE_HOLD / 3) {
        // 見えたコマが少なければ、判断を後に回す。
      } else if (level === null || (low > level + 1.5 && window.length >= LIFE_HOLD * 0.6)) {
        // ラウンドの切り替わりで増えたら、そこから数え直す。短い間だけ増えて見えるのは、演出の読み違い。
        level = low;
        current = null;
      } else if (value < level - 1) lose(window[Math.min(LIFE_TRIM, window.length - 1)]!.frame, value);
      // 残りがなくなるとバーが消える。相手のバーだけが見え続け、次に見えたときに増えていれば、倒されている。
      const next = readable[i + 1];
      const until = next?.frame ?? life.length;
      if (level === null || level < 1 || until - frame < LIFE_HOLD) return;
      // 範囲の終わりに見え始めたバーは、続くか分からないので決めない。
      if (next && until > life.length - FPS / 4) return;
      // 演出は数コマだけ体力のように見えることがあるので、続く2秒で0.25秒分以上読めたときの、中央の値で比べる。
      const back = readable.slice(i + 1, i + 1 + FPS * 2).filter(item => item.frame < until + FPS * 2).map(item => item.value).sort((a, b) => a - b);
      if (back.length >= FPS / 4 && back[back.length >> 1]! <= level + 1.5) return;
      const other = life.slice(frame + 1, until).filter(value => value[1 - side] !== null).length;
      if (other >= LIFE_HOLD) lose(frame + 1, 0);
    });
  }
  // 倒した後の演出では、背景を体力と読み違えやすい。倒された側が満タンに戻るまでの減りは数えない。
  let over = Infinity;
  let resume = -Infinity;
  return found.sort((a, b) => a.time - b.time || a.end - b.end).filter(item => {
    // 倒した連続技の間に始まった減りは残す。
    if (item.time > over && item.time < resume) return false;
    if (item.left === 0) {
      const side = (item.player === 'self' ? player : 3 - player) - 1;
      const refill = refills[side]!.find(frame => (frame + offset) / FPS > item.end);
      over = item.end;
      resume = refill === undefined ? Infinity : (refill + offset) / FPS;
    }
    return true;
  }).map(item => ({ ...item, lost: Math.round(item.lost) }));
}

/** 体力がなくなって終わったラウンドと、その勝者。時間切れは含まない。 */
export function findRounds(damage: Damage[]): Round[] {
  return damage.filter(item => item.left === 0)
    .map(item => ({ end: item.end, winner: item.player === 'self' ? 'opponent' : 'self' }));
}

const isEmpty = (reading: Reading, i: number) => reading[0][i] === 'free' && reading[1][i] === 'free';

/** コマごとの表示から、書かれた順のマスを復元する。 */
export class Timeline {
  cells: Cell[] = [];
  unreadable: [number, number][] = [];
  #previous: Reading | null = null;
  #column = -1;
  #sectionStart = 0;
  #startNext = true;
  #written = 0;
  #last = -1;

  add(frame: number, now: Reading | null): void {
    this.#last = frame;
    if (!now) {
      const last = this.unreadable.at(-1);
      if (last && last[1] === frame - 1) last[1] = frame;
      else this.unreadable.push([frame, frame]);
      this.#rest(frame);
      // 隠れている間に書かれたマスは分からないので、続きとして数えない。
      this.#previous = null;
      return;
    }
    const before = this.#previous;
    this.#previous = now;
    if (!before) {
      this.#begin(now, frame);
      return;
    }
    const changed: number[] = [];
    let cleared = 0;
    for (let i = 0; i < COLUMNS; i++) {
      if (now[0][i] === before[0][i] && now[1][i] === before[1][i]) continue;
      changed.push(i);
      if (isEmpty(now, i) && !isEmpty(before, i)) cleared++;
    }
    if (cleared >= 5) {
      this.#close(now);
      this.#begin(now, frame);
      return;
    }
    if (changed.length) {
      let advance = 0;
      const limit = frame - this.#written + 3;
      // 2周目に入ると前の周がまとめて暗くなり、色の区別が変わる。左端まで進んだことが分かる。
      const dimmed = changed.filter(i => !isEmpty(now, i) && !isEmpty(before, i)).length > 10;
      if (dimmed && this.#column >= 0 && COLUMNS - this.#column <= limit) advance = COLUMNS - this.#column;
      else {
        let ahead = 0;
        for (const i of changed) {
          const distance = (i - this.#column + COLUMNS) % COLUMNS;
          if (distance < 1 || distance > 4) continue;
          // 書かれた先頭の次には、両方の段に空きのマスが1つ出る。
          if (isEmpty(now, i)) ahead = Math.max(ahead, distance - 1);
          else advance = Math.max(advance, distance);
        }
        // 前の周が暗くなった変化と紛れないので、消えたマスがあれば、それで決める。
        if (ahead) advance = ahead;
        if (!advance) advance = this.#jump(now, before, changed, limit);
        // 書かれていないマスも一度に変わったように見えるときは、数え過ぎない。
        else if (changed.length > 10) advance = 1;
      }
      // メーターは1コマに1マスずつ進む。速すぎる変化は、暗転などをメーターと読み違えたもの。
      if (advance > limit) {
        this.#begin(now, frame);
        return;
      }
      if (advance) this.#written = frame;
      for (let i = 0; i < advance; i++) this.#push(frame, now);
    }
    this.#settle(now);
  }

  /** 両者が動ける間に進んだ空きのマスは変化が見えない。次の変化までが空きなら、その分を進める。 */
  #jump(now: Reading, before: Reading, changed: number[], limit: number): number {
    // 書いたマスがまだなければ、直前のマスの読み直しと紛れないので、1周分まで調べる。
    const fresh = this.cells.length === this.#sectionStart;
    for (let distance = 5; distance <= COLUMNS; distance++) {
      const i = (this.#column + distance) % COLUMNS;
      if (isEmpty(now, i)) {
        // 前の周のマスが消えたら、その手前まで空きが書かれている。
        if (!isEmpty(before, i) && distance - 1 <= limit) return distance - 1;
        continue;
      }
      return changed.includes(i) && (distance < COLUMNS - 5 || (fresh && isEmpty(before, i))) ? distance : 0;
    }
    return 0;
  }

  /** 飛びの後に誰も動かないまま区切りになると、着地した後の空きが見えない。しばらく変化がなければ、空きを1つ足す。 */
  #rest(frame: number): void {
    const last = this.cells.at(-1);
    if (!last || this.cells.length === this.#sectionStart || frame - this.#written < REST) return;
    // 必殺技などの演出でも長く止まる。そのときは、どちらかが攻撃か行動不能の途中になる。
    if (![last.p1, last.p2].every(state => state === 'air' || state === 'free')) return;
    this.cells.push({ frame: this.#written + 1, p1: 'free', p2: 'free', start: false });
    this.#sectionStart = this.cells.length;
  }

  /** 両者が動けるようになるとメーターは止まり、次の行動で左端から書き直される。書き直しが見えたら、前の区切りの最後の状態は終わっている。 */
  #close(now: Reading): void {
    if (this.cells.length === this.#sectionStart) return;
    // 暗転などで一時的に消えて見えたものは除く。
    const written = now[0].flatMap((_, i) => isEmpty(now, i) ? [] : [i]);
    if (!written.length || written.at(-1)! > 3) return;
    this.cells.push({ frame: this.#written + 1, p1: 'free', p2: 'free', start: false });
    this.#sectionStart = this.cells.length;
  }

  #begin(now: Reading, frame: number): void {
    this.#rest(frame);
    this.#written = frame;
    this.#startNext = true;
    this.#sectionStart = this.cells.length;
    // 空のメーターは左端から始まる。途中から見えた場合は、空きの直前を先頭とみなす。
    this.#column = -1;
    for (let i = 0; i < COLUMNS; i++) {
      if (!isEmpty(now, i) && isEmpty(now, (i + 1) % COLUMNS)) {
        this.#column = i;
        break;
      }
    }
  }

  #push(frame: number, now: Reading): void {
    this.#column = (this.#column + 1) % COLUMNS;
    this.cells.push({ frame, p1: now[0][this.#column]!, p2: now[1][this.#column]!, start: this.#startNext });
    this.#startNext = false;
  }

  /** 数字の表示などで後から変わるため、書かれた直後の値で決めずに読み直す。前の周は暗くなるので読まない。 */
  #settle(now: Reading): void {
    for (let back = 0; back <= Math.min(this.#column, 40); back++) {
      const index = this.cells.length - 1 - back;
      if (index < this.#sectionStart) return;
      const column = this.#column - back;
      const cell = this.cells[index]!;
      if (now[0][column] !== 'unknown') cell.p1 = now[0][column]!;
      if (now[1][column] !== 'unknown') cell.p2 = now[1][column]!;
    }
  }

  /** 区切りごとに分ける。数字が重なって読めないマスは、その区間の値で補う。 */
  sections(): Cell[][] {
    this.#rest(this.#last + 1);
    const sections: Cell[][] = [];
    for (const cell of this.cells) {
      if (cell.start) sections.push([]);
      sections.at(-1)!.push({ ...cell });
    }
    for (const section of sections) {
      for (const player of ['p1', 'p2'] as const) {
        for (const run of runs(section, player)) {
          // 数字は最大3マスに重なる。長い白は別の状態なので補わない。
          if (run.state !== 'unknown' || run.to - run.from > 3 || run.from === 0) continue;
          const previous = section[run.from - 1]![player];
          // 持続の直前の白は、無敵のある技の発生なので残す。
          if (section[run.to]?.[player] === 'active' && !['startup', 'active', 'air'].includes(previous)) continue;
          for (let i = run.from; i < run.to; i++) section[i]![player] = previous;
        }
        // 圧縮や数字の縁による短い読み違いを、前後のつながりから直す。空きと持続は、実際に1マスだけのことがある。
        const list = runs(section, player);
        list.forEach((run, i) => {
          const before = list[i - 1]?.state;
          const after = list[i + 1]?.state;
          const length = run.to - run.from;
          if (!before || !after || ['free', 'active'].includes(run.state) || before === 'free' || after === 'free' || length > 2) return;
          const inside = before === after;
          const inStartup = (before === 'startup' || before === 'air') && (after === 'startup' || after === 'active')
            && run.state !== 'startup';
          if (!(inside && (length === 1 || run.state === 'air' || run.state === 'startup')) && !inStartup) return;
          for (let k = run.from; k < run.to; k++) section[k]![player] = before;
        });
      }
    }
    return sections;
  }
}

function runs(cells: Cell[], player: 'p1' | 'p2'): Run[] {
  const result: Run[] = [];
  cells.forEach((cell, i) => {
    const last = result.at(-1);
    if (last && last.state === cell[player]) last.to = i + 1;
    else result.push({ state: cell[player], from: i, to: i + 1 });
  });
  return result;
}

type Attack = { from: number; startup: number; active: number; end: number };

/** 発生の後に持続が続く並びを、攻撃とみなす。無敵のある技は白く、アーマーや弾無敵のある技は途中から別の色で表示される。 */
function attacks(list: Run[]): Attack[] {
  return list.flatMap((run, i) => {
    let first = i - 1;
    if (run.state !== 'active' || !['startup', 'other', 'unknown'].includes(list[first]?.state ?? '')) return [];
    if (list[first]!.state !== 'unknown') {
      while (['startup', 'other'].includes(list[first - 1]?.state ?? '')) first--;
    }
    const from = list[first]!.from;
    return [{ from, startup: run.from - from + 1, active: run.from, end: run.to }];
  });
}

export function findScenes(sections: Cell[][], player: 1 | 2): Scene[] {
  const found: Omit<Scene, 'id'>[] = [];
  for (const cells of sections) {
    const own = runs(cells, player === 1 ? 'p1' : 'p2');
    const other = runs(cells, player === 1 ? 'p2' : 'p1');
    const ownAttacks = attacks(own);
    const otherAttacks = attacks(other);
    const time = (i: number) => Math.round(cells[Math.min(i, cells.length - 1)]!.frame / FPS * 100) / 100;
    // 両者が動けるマスは後からまとめて分かるので、状態の終わりは、その最後のマスから決める。
    const ended = (run: Run) => Math.round(Math.min(cells[Math.min(run.to, cells.length - 1)]!.frame,
      cells[run.to - 1]!.frame + 1) / FPS * 100) / 100;
    const stunned = (list: Run[], from: number, to: number) =>
      list.some(run => run.state === 'stun' && run.from >= from && run.from <= to);

    for (const run of own) {
      if (run.state !== 'stun' || run.to >= cells.length) continue;
      const busy = other.filter(r => r.to > run.to && (r.state === 'recovery' || r.state === 'active'));
      if (!busy[0] || busy[0].from > run.to) continue;
      let end = run.to;
      for (const r of busy) if (r.from <= end) end = r.to;
      const advantage = end - run.to;
      if (advantage < 4) continue;
      const attack = ownAttacks.find(a => a.from >= run.to && a.from <= end + 10);
      const pressed = own.find(r => r.from >= run.to && r.from <= end + 10 && r.state !== 'free');
      const unknown = pressed && pressed.from !== attack?.from && ['unknown', 'other'].includes(pressed.state) ? ['wait', 'startup'] : [];
      // メーターが先に止まると、相手の硬直がどこまで続いたか分からない。
      // 硬直の次が読めない場合も同じ。ただし、持続に続く白は無敵のある技の発生なので、硬直は終わっている。
      const next = other.findIndex(r => r.from === end);
      const cut = end >= cells.length
        || (['unknown', 'other'].includes(other[next]?.state ?? '') && other[next + 1]?.state !== 'active');
      if (cut) unknown.push('advantage');
      const wait = attack ? attack.from - run.to : null;
      const late = attack && !cut ? wait! + attack.startup - advantage : null;
      found.push({ time: ended(run), kind: 'punish',
        result: unknown.length ? 'unknown' : !attack ? 'none' : late! > 0 ? 'late' : 'in-time',
        advantage: cut ? null : advantage, wait, startup: attack?.startup ?? null,
        late: late !== null && late > 0 ? late : null, unknown });
    }

    for (const run of other) {
      if (run.state !== 'air' || run.to - run.from < 10) continue;
      // 空中の攻撃は、水色の後に発生と持続として続く。
      let end = run.to;
      for (const r of other) if (r.from === end && (r.state === 'startup' || r.state === 'active')) end = r.to;
      const tries = ownAttacks.filter(a => a.active >= run.from && a.active < end);
      const attack = tries.find(a => stunned(other, a.active, a.end + 1)) ?? tries.at(-1);
      // 本人も空中か行動不能なら、対空を選べる場面ではない。
      const ready = cells.slice(run.from, run.to).filter(cell => cell[player === 1 ? 'p1' : 'p2'] === 'free').length;
      if (!attack && ready < 10) continue;
      const hit = attack && stunned(other, attack.active, attack.end + 1);
      // 飛びの途中で見えなくなると、その後に対空が出たか分からない。
      const cut = !hit && end >= cells.length;
      found.push({ time: attack ? time(attack.active) : ended(run), kind: 'antiair',
        result: hit ? 'hit' : cut ? 'unknown' : attack ? 'no-hit' : 'none',
        startup: attack?.startup ?? null, selfStun: stunned(own, run.from, end + 3),
        unknown: cut ? ['result'] : [] });
    }

    for (const [result, down, attackers, risers] of [
      ['self', own, otherAttacks, ownAttacks], ['opponent', other, ownAttacks, otherAttacks],
    ] as const) {
      for (const run of down) {
        // ガードや通常のやられより長いものを、ダウンとみなす。
        if (run.state !== 'stun' || run.to - run.from < 40 || run.to >= cells.length) continue;
        const attack = attackers.find(a => a.end > run.to - 10 && a.active <= run.to + 20);
        const riser = risers.find(a => a.from >= run.to && a.from <= run.to + 20);
        if (!attack && !riser) continue;
        // 攻撃の硬直に反撃された場面も含めるため、起き上がった側の硬直が終わるまでを見る。
        const recovery = riser && (down === own ? own : other).find(r => r.from === riser.end && r.state === 'recovery');
        const last = Math.max(attack?.end ?? 0, recovery?.to ?? riser?.end ?? 0) + 3;
        found.push({ time: ended(run), kind: 'wakeup', result,
          attackStart: attack ? attack.active - run.to : null, attackEnd: attack ? attack.end - run.to : null,
          wait: riser ? riser.from - run.to : null, startup: riser?.startup ?? null,
          selfStun: stunned(own, run.to, last), unknown: [] });
      }
    }
  }
  return found.sort((a, b) => a.time - b.time)
    .map((scene, i) => ({ id: 's' + String(i + 1).padStart(2, '0'), ...scene }));
}

/** 動ける状態から出した地上の技を、相手がやられ中や空中のときを除いて分ける。 */
export function findPokes(sections: Cell[][], player: 1 | 2): Poke[] {
  const found: Poke[] = [];
  for (const cells of sections) {
    for (const [mine, theirs, who] of [['p1', 'p2', 1], ['p2', 'p1', 2]] as const) {
      const list = runs(cells, mine);
      for (const attack of attacks(list)) {
        const before = cells[attack.from - 1]?.[mine];
        if (before && before !== 'free') continue;
        if (['stun', 'air'].includes(cells[attack.from]![theirs])) continue;
        const recovery = list.find(run => run.from === attack.end && run.state === 'recovery');
        const end = recovery?.to ?? attack.end;
        const touch = cells.slice(attack.active, attack.end + 2).some(cell => cell[theirs] === 'stun');
        const punished = !touch && cells.slice(attack.from, end + 1).some(cell => cell[mine] === 'stun');
        found.push({ time: Math.round(cells[attack.active]!.frame / FPS * 100) / 100,
          player: who === player ? 'self' : 'opponent', startup: attack.startup,
          result: touch ? 'touch' : punished ? 'punished' : 'whiff' });
      }
    }
  }
  return found.sort((a, b) => a.time - b.time);
}

/** 連続技とダウンを除いた、立ち回りの区間（秒）を返す。歩きと間合いを画像で見る範囲に使う。 */
export function findNeutral(sections: Cell[][], unreadable: [number, number][], from: number, frames: number): [number, number][] {
  const busy = new Uint8Array(frames);
  const mark = (start: number, end: number) => { busy.fill(1, Math.max(0, start - from), Math.max(0, end - from)); };
  for (const [start, end] of unreadable) mark(start, end + 1);
  for (const cells of sections) {
    for (const player of ['p1', 'p2'] as const) {
      for (const run of runs(cells, player)) {
        // 弾をガードした程度の短い硬直は、近づき方を見るために残す。
        if (run.state === 'stun' && run.to - run.from >= 40) mark(cells[run.from]!.frame, cells[run.to - 1]!.frame + 1);
      }
    }
  }
  const found: [number, number][] = [];
  for (let i = 0; i < frames; i++) {
    if (busy[i]) continue;
    const start = i;
    while (i < frames && !busy[i]) i++;
    if (i - start >= FPS * 1.5) found.push([start, i]);
  }
  return found.map(([start, end]) => [Math.ceil((start + from) / FPS * 10) / 10, Math.floor((end + from) / FPS * 10) / 10]);
}

/** 読めなかったコマを秒にする。短くても場面の途中なら見落とすので省かず、近いものをまとめる。 */
export function gaps(unreadable: [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [from, to] of unreadable) {
    const last = merged.at(-1);
    if (last && from - last[1] <= FPS / 2) last[1] = to;
    else merged.push([from, to]);
  }
  return merged.map(([from, to]) => [Math.floor(from / FPS * 10) / 10, Math.ceil((to + 1) / FPS * 10) / 10]);
}

/** 導入の直後は PATH に反映されないので、WinGet のリンクの場所も探す。 */
export function findTool(name: 'ffmpeg' | 'ffprobe', env = process.env): string {
  const file = process.platform === 'win32' ? name + '.exe' : name;
  const folders = (env['PATH'] ?? env['Path'] ?? '').split(path.delimiter);
  if (env['LOCALAPPDATA']) folders.push(path.join(env['LOCALAPPDATA'], 'Microsoft', 'WinGet', 'Links'));
  // 相対の指定は、作業フォルダに置かれたファイルを実行しないように除く。
  const found = folders.filter(folder => path.isAbsolute(folder)).map(folder => path.join(folder, file))
    .find(candidate => fs.existsSync(candidate));
  if (!found) throw new VideoError('ffmpeg-not-found', name + ' が見つかりません。');
  return found;
}

type Video = { seconds: number; width: number; height: number; fps: number };

export function probe(video: string): Video {
  const result = spawnSync(findTool('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height,avg_frame_rate,duration:format=duration', '-of', 'json', video], { encoding: 'utf8' });
  let data: any;
  try { data = JSON.parse(result.stdout); } catch { /* 下で失敗にする */ }
  const stream = data?.streams?.[0];
  if (!stream) throw new VideoError('unsupported-video', '動画として読めません。');
  const [top, bottom] = String(stream.avg_frame_rate).split('/').map(Number);
  // 音声が映像より長いことがあるので、映像の長さが分かれば短い方を使う。
  const duration = Math.min(Number(data.format?.duration), Number(stream.duration) || Infinity);
  const info = { seconds: Math.round(duration * 10) / 10, width: stream.width,
    height: stream.height, fps: Math.round(top! / (bottom || 1) * 10) / 10 };
  if (Math.abs(info.width / info.height - 16 / 9) > 0.01 || !(info.fps >= 59) || !(info.seconds > 0)) {
    throw new VideoError('unsupported-video',
      `画面比16:9、毎秒60コマの動画が必要です（${info.width}x${info.height}、毎秒${info.fps}コマ）。`);
  }
  return info;
}

async function readTimeline(video: string, from: number, to: number): Promise<{ timeline: Timeline; life: Life[]; frames: number }> {
  const child = spawn(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-ss', String(from), '-i', video,
    '-t', String(to - from), '-an', '-filter_complex',
    `[0:v]fps=${FPS},scale=1920:1080,format=yuv420p,split=3[m][a][b];`
    + `[m]crop=${AREA.width}:${AREA.height}:${AREA.x}:${AREA.y}[meter];`
    + LIFE.x.map((x, i) => `[${'ab'[i]}]crop=${LIFE.width}:${LIFE_ROWS}:${x}:${LIFE.y},`
      + `scale=${LIFE.pixels}:${LIFE_ROWS}:flags=neighbor[life${i}];`).join('')
    // 重ねてから変換すると、ffmpeg の版によって体力の色が変わるので、先に rgb へ変換する。
    + '[life0][life1]hstack,format=rgb24[life];[meter]format=rgb24[m2];[m2][life]vstack',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => { errors = (errors + text).slice(-2000); });
  const closed = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  closed.catch(() => {});
  const timeline = new Timeline();
  const offset = Math.round(from * FPS);
  const life: Life[] = [];
  let last: Life = [null, null];
  const buffer = Buffer.alloc(FRAME_BYTES);
  let filled = 0;
  let frames = 0;
  for await (const chunk of child.stdout as AsyncIterable<Buffer>) {
    for (let i = 0; i < chunk.length;) {
      const size = Math.min(FRAME_BYTES - filled, chunk.length - i);
      chunk.copy(buffer, filled, i, i + size);
      filled += size;
      i += size;
      if (filled < FRAME_BYTES) continue;
      timeline.add(offset + frames++, readMeter(buffer));
      const now = readLife(buffer.subarray(METER_BYTES), last);
      last = [now[0] ?? last[0], now[1] ?? last[1]];
      life.push(now);
      filled = 0;
    }
  }
  if (await closed !== 0 || !frames) throw new VideoError('unsupported-video', '動画を読み取れません。' + errors.trim());
  return { timeline, life, frames };
}

/** 指定した時刻の前後4コマを、2列2段の1枚にする。 */
function makeShots(video: string, times: number[], out: string): string[] {
  fs.mkdirSync(out, { recursive: true });
  return times.map(time => {
    const file = path.join(out, `shot-${time.toFixed(2)}.jpg`);
    fs.rmSync(file, { force: true });
    const result = spawnSync(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-y', '-ss', String(Math.max(0, time - 0.3)),
      '-i', video, '-an', '-vf', 'fps=5,scale=960:540,tile=2x2', '-frames:v', '1', '-q:v', '3', file],
    { encoding: 'utf8' });
    if (result.status !== 0 || !fs.existsSync(file)) {
      throw new VideoError('unsupported-video', `${time}秒の画像を作れません。` + (result.stderr ?? '').trim());
    }
    return file;
  });
}

/** 立ち回りの区間を2秒ずつに分ける。動画の終わりをまたぐ組は、2秒が入るところまで前にずらす。残りが1秒以上なら、前の組と重ねて1組にする。1秒未満なら省く。 */
export function splitWalk(ranges: [number, number][], length = Infinity): number[] {
  return ranges.flatMap(([from, to]) => {
    const count = Math.max(1, Math.floor((to - from) / BLOCK.seconds + 0.5));
    return Array.from({ length: count }, (_, i) =>
      Math.max(0, Math.floor(Math.min(from + i * BLOCK.seconds, Math.max(from, to - BLOCK.seconds), length - BLOCK.seconds) * 10 + 0.001) / 10));
  });
}

/** 立ち位置（0.5秒ごとに4コマ）と、その終わりの入力履歴を並べた一覧を作る。 */
function makeSheets(video: string, starts: number[], player: 1 | 2, out: string): { file: string; blocks: number[] }[] {
  fs.mkdirSync(out, { recursive: true });
  const sheets: { file: string; blocks: number[] }[] = [];
  for (let i = 0; i < starts.length; i += BLOCK.perSheet) {
    const blocks = starts.slice(i, i + BLOCK.perSheet);
    const file = path.join(out, `walk-${sheets.length + 1}.jpg`);
    // 前に作った別の画像を、今回のものとして返さない。
    fs.rmSync(file, { force: true });
    const filter = blocks.map((_, k) => `[${k}:v]fps=${FPS},scale=1920:1080,split[a${k}][b${k}];`
      + `[a${k}]select='not(mod(n,${FPS / 2}))',scale=480:270,tile=2x2:nb_frames=4,trim=end_frame=1[c${k}];`
      + `[b${k}]select='eq(n,${BLOCK.seconds * FPS - 6})',crop=150:660:${player === 1 ? 35 : 1735}:225,scale=122:540,trim=end_frame=1[d${k}];`
      + `[c${k}][d${k}]hstack,setsar=1,setpts=0[e${k}];`).join('')
      + blocks.map((_, k) => `[e${k}]`).join('') + `concat=n=${blocks.length},tile=2x3:padding=8`;
    const result = spawnSync(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-y',
      ...blocks.flatMap(start => ['-ss', String(start), '-t', String(BLOCK.seconds + 0.2), '-i', video]),
      '-an', '-filter_complex', filter, '-frames:v', '1', '-q:v', '3', file], { encoding: 'utf8' });
    if (result.status !== 0 || !fs.existsSync(file)) {
      throw new VideoError('unsupported-video', '立ち回りの一覧を作れません。' + (result.stderr ?? '').trim());
    }
    sheets.push({ file, blocks });
  }
  return sheets;
}

function seconds(text: string | undefined, name: string, fallback: number, limit: number): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!text.trim() || !(value >= 0) || value > limit) {
    throw new VideoError('invalid-argument', `${name} には0から${limit}までの秒を指定してください。`);
  }
  return value;
}

async function main(args: string[]): Promise<object> {
  let values;
  try {
    ({ values } = parseArgs({ args, options: { video: { type: 'string' }, player: { type: 'string' },
      from: { type: 'string' }, to: { type: 'string' }, shots: { type: 'string' }, walk: { type: 'string' },
      detail: { type: 'boolean' }, out: { type: 'string' } } }));
  } catch (error) {
    throw new VideoError('invalid-argument', (error as Error).message);
  }
  const video = values.video && path.resolve(values.video);
  if (!video || !fs.statSync(video, { throwIfNoEntry: false })?.isFile()) {
    throw new VideoError('video-not-found', '動画のファイルが見つかりません。');
  }
  if (values.shots === undefined && values.player !== '1' && values.player !== '2') {
    throw new VideoError('player-required', '--player に、本人が PLAYER1 なら1、PLAYER2 なら2を指定してください。');
  }
  const info = probe(video);
  if (values.shots !== undefined) {
    if (!values.out) throw new VideoError('invalid-argument', '--out に画像の置き場所を指定してください。');
    const times = values.shots.split(',').map(text => seconds(text, '--shots', 0, info.seconds));
    if (times.length > MAX_SHOTS) throw new VideoError('invalid-argument', `画像は1回${MAX_SHOTS}枚までです。`);
    return { video: info, shots: makeShots(video, times, path.resolve(values.out)) };
  }
  const player = Number(values.player) as 1 | 2;
  if (values.walk !== undefined) {
    if (!values.out) throw new VideoError('invalid-argument', '--out に画像の置き場所を指定してください。');
    const ranges = values.walk.split(',').map(text => {
      const [start, end, extra] = text.split('-').map(value => seconds(value, '--walk', 0, info.seconds));
      if (end === undefined || extra !== undefined || end <= start!) {
        throw new VideoError('invalid-argument', '--walk には、始まり-終わりの秒をカンマ区切りで指定してください。');
      }
      return [start!, end] as [number, number];
    });
    const starts = splitWalk(ranges, info.seconds);
    // --detail は、本人が枚数を了承したときだけ付ける。
    if (!values.detail && starts.length > MAX_SHEETS * BLOCK.perSheet) {
      throw new VideoError('invalid-argument', `立ち回りの一覧は、2秒ずつの組で${MAX_SHEETS * BLOCK.perSheet}組までです（指定は${starts.length}組。2秒未満の区間も1組）。長い区間から選ぶか、本人が枚数を了承していれば --detail を付けてください。`);
    }
    return { video: info, sheets: makeSheets(video, starts, player, path.resolve(values.out)) };
  }
  const from = seconds(values.from, '--from', 0, info.seconds);
  const to = seconds(values.to, '--to', info.seconds, info.seconds);
  if (to <= from) throw new VideoError('invalid-argument', '--to は --from より後にしてください。');
  const { timeline, life, frames } = await readTimeline(video, from, to);
  const hidden = timeline.unreadable.reduce((sum, [a, b]) => sum + b - a + 1, 0);
  if (hidden === frames || !timeline.cells.length) {
    throw new VideoError('meter-not-found', 'フレームメーターが見つかりません。');
  }
  const sections = timeline.sections();
  const offset = Math.round(from * FPS);
  const damage = findDamage(life, player, offset);
  const neutral = findNeutral(sections, timeline.unreadable, offset, frames);
  return {
    video: info,
    coverage: { read: Math.round((1 - hidden / frames) * 1000) / 1000,
      unreadable: gaps(timeline.unreadable),
      unreadableLife: gaps(life.flatMap((value, i) => value[0] !== null || value[1] !== null ? [] : [[i + offset, i + offset] as [number, number]])) },
    rounds: findRounds(damage),
    damage,
    pokes: findPokes(sections, player),
    neutral,
    walkSheets: Math.ceil(splitWalk(neutral, info.seconds).length / BLOCK.perSheet),
    scenes: findScenes(sections, player),
  };
}

/** 一覧を1件1行で書く。読む量を減らし、途中で切れても1件ずつ読めるようにする。 */
export function format(result: object): string {
  return `{\n${Object.entries(result).map(([key, value]) => `  ${JSON.stringify(key)}: ${
    Array.isArray(value) && value.length ? `[\n${value.map(item => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]` : JSON.stringify(value)
  }`).join(',\n')}\n}`;
}

export function isMain(url: string): boolean {
  // --link で入れた場合は起動時のパスがリンクになるので、実際の場所で比べる。
  return !!process.argv[1] && fs.realpathSync.native(process.argv[1]) === fs.realpathSync.native(fileURLToPath(url));
}

if (isMain(import.meta.url)) {
  try {
    console.log(format(await main(process.argv.slice(2))));
  } catch (error) {
    const known = error instanceof VideoError;
    console.log(JSON.stringify({ error: known ? error.code : 'unexpected', message: (error as Error).message }));
    process.exitCode = 1;
  }
}
