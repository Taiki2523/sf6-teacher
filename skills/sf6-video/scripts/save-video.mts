// 評価した動画を、保管庫の「動画」の中の試合ごとのフォルダへコピーし、場面ごとの短い動画を切り出す。元の動画と Git の設定は変えない。
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { VideoError, findTool, isMain, probe } from './analyze-video.mts';

const FOLDER = '動画';
const LIMIT = 10 * 1024 ** 3;
const MAX_CLIPS = 20;
// 場面の前後の秒数。きっかけと結果の両方が入る長さにする。
const CLIP = { before: 2, after: 4 };

// 前の版が「動画」の直下に置いた、試合の動画と短い動画の名前。
const MATCH = /^(\d{4}-\d\d-\d\d_.+?)(_\d+m\d\ds)?\.(?:mp4|mkv|mov|webm|m4v|avi|ts|flv)$/i;

/** name は「動画」からの相対パス（区切りは /）。 */
type Saved = { name: string; stat: fs.Stats };

/** 「動画」の直下と、その1つ下のフォルダのファイルを返す。 */
function listFiles(vault: string): Saved[] {
  const folder = path.join(vault, FOLDER);
  const read = (inner: string): Saved[] => fs.readdirSync(path.join(folder, inner), { withFileTypes: true })
    .flatMap(entry => {
      const name = path.posix.join(inner, entry.name);
      if (entry.isFile()) return [{ name, stat: fs.statSync(path.join(folder, name)) }];
      return entry.isDirectory() && !inner ? read(entry.name) : [];
    });
  return fs.existsSync(folder) ? read('') : [];
}

/** 直下にある動画と、移す先の試合のフォルダを返す。 */
function looseFiles(files: Saved[]): { name: string; match: string }[] {
  const flat = files.filter(file => !file.name.includes('/'));
  const names = files.map(file => path.posix.parse(file.name).name);
  return flat.flatMap(({ name }) => {
    const [, match, clip] = MATCH.exec(name) ?? [];
    // 短い動画は、元の試合の動画があるときだけ移す。
    return match && (!clip || names.includes(match)) ? [{ name, match }] : [];
  });
}

/** 直下の動画を試合ごとのフォルダに移す。名前は変えないので、名前だけの Obsidian のリンクはそのまま使える。 */
function tidy(vault: string): object {
  const moved: string[] = [];
  const skipped: { name: string; reason: string }[] = [];
  const loose = looseFiles(listFiles(vault));
  if (loose.length) checkIgnored(vault, '');
  for (const { name, match } of loose) {
    const target = path.join(vault, FOLDER, match, name);
    if (fs.existsSync(target)) {
      skipped.push({ name, reason: '移す先に同じ名前があります。' });
      continue;
    }
    const stem = path.parse(name).name;
    if (stem === match && listFiles(vault).some(file => file.name.startsWith(`${match}/`) && path.posix.parse(file.name).name === match)) {
      skipped.push({ name, reason: '移す先に、拡張子だけが違う別の動画があります。' });
      continue;
    }
    try {
      checkIgnored(vault, `${match}/${name}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.renameSync(path.join(vault, FOLDER, name), target);
      moved.push(`${match}/${name}`);
    } catch (error) {
      // 再生中の動画は移せないことがある。残りは続ける。
      skipped.push({ name, reason: (error as Error).message });
    }
  }
  return { moved, skipped };
}

function digest(file: string): string {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    for (let size; (size = fs.readSync(fd, buffer)) > 0;) hash.update(buffer.subarray(0, size));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/** コピーする前に、Git の対象から外れていることを確かめる。 */
function checkIgnored(vault: string, name: string): void {
  const result = spawnSync('git', ['-C', vault, 'check-ignore', '-q', '--', `${FOLDER}/${name}`], { encoding: 'utf8' });
  if (result.status === 0) return;
  if (result.status === 1) {
    throw new VideoError('not-ignored', `${FOLDER}フォルダが Git の対象から外れていないため、コピーしていません。`);
  }
  throw new VideoError('git-failed', 'Git で確認できないため、コピーしていません。' + (result.stderr ?? '').trim());
}

/** 指定した時刻の前後を、Obsidian で頭から再生できる短い動画にする。同じ時刻のものがあれば作り直さない。 */
function makeClips(vault: string, video: string, name: string, times: number[], files: Saved[]): { time: number; file: string }[] {
  const { name: stem, ext } = path.posix.parse(name);
  // 前の版は、拡張子だけが違う別の試合に同じ名前を付けた。短い動画の名前には拡張子も入れて分ける。
  const shared = files.some(file => file.name !== name && path.posix.parse(file.name).name === stem);
  const match = stem + (shared ? '_' + ext.slice(1) : '');
  return times.map(time => {
    const at = Math.floor(time);
    const clip = `${match}/${match}_${Math.floor(at / 60)}m${String(at % 60).padStart(2, '0')}s.mp4`;
    // 前の版が直下に作ったものがあれば、増やさずに使う。
    const old = path.posix.basename(clip);
    if (fs.existsSync(path.join(vault, FOLDER, old))) return { time, file: `${FOLDER}/${old}` };
    const target = path.join(vault, FOLDER, clip);
    if (!fs.existsSync(target)) {
      checkIgnored(vault, clip);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const from = Math.max(0, time - CLIP.before);
      // 途中で止まったファイルを完成したものと間違えないよう、別の名前で作ってから改める。
      const part = `${target}.part`;
      const result = spawnSync(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-y', '-ss', String(from), '-i', video,
        '-t', String(time + CLIP.after - from), '-vf', 'scale=1280:720', '-c:v', 'libx264', '-preset', 'veryfast',
        '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', '-f', 'mp4', part], { encoding: 'utf8' });
      if (result.status !== 0 || !fs.statSync(part, { throwIfNoEntry: false })?.size) {
        fs.rmSync(part, { force: true });
        throw new VideoError('clip-failed', `${time}秒の短い動画を作れません。` + (result.stderr ?? '').trim());
      }
      fs.renameSync(part, target);
    }
    return { time, file: `${FOLDER}/${clip}` };
  });
}

function save(args: string[], limit: number): object {
  let values;
  try {
    ({ values } = parseArgs({ args, options: { vault: { type: 'string' }, video: { type: 'string' },
      date: { type: 'string' }, opponent: { type: 'string' },
      clips: { type: 'string' }, tidy: { type: 'boolean' } } }));
  } catch (error) {
    throw new VideoError('invalid-argument', (error as Error).message);
  }
  const vault = values.vault && path.resolve(values.vault);
  if (!vault || !fs.existsSync(path.join(vault, 'キャラ設定.md'))) {
    throw new VideoError('not-a-vault', 'キャラ設定.md がある保管庫を指定してください。');
  }
  if (values.tidy) return tidy(vault);
  const video = values.video && path.resolve(values.video);
  const source = video ? fs.statSync(video, { throwIfNoEntry: false }) : undefined;
  if (!video || !source?.isFile()) throw new VideoError('video-not-found', '動画のファイルが見つかりません。');
  const date = values.date ?? '';
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new VideoError('invalid-argument', '--date は YYYY-MM-DD で指定してください。');
  }
  // Windows のファイル名と Obsidian のリンクで使えない文字を除く。
  const opponent = (values.opponent ?? '').replace(/[\\/:*?"<>|#^[\]\x00-\x1f]/g, '').trim().replace(/\.+$/, '');
  if (!opponent) throw new VideoError('invalid-argument', '--opponent に対戦キャラの名前を指定してください。');

  const times = values.clips === undefined ? [] : values.clips.split(',').map(text => text.trim() ? Number(text) : NaN);
  if (times.length > MAX_CLIPS || !times.every(time => time >= 0 && time < 86400)) {
    throw new VideoError('invalid-argument', `--clips には、場面の秒をカンマ区切りで${MAX_CLIPS}個まで指定してください。`);
  }
  if (times.length && Math.max(...times) >= probe(video).seconds) {
    throw new VideoError('invalid-argument', '--clips に、動画の長さを超える秒があります。');
  }

  const extension = path.extname(video).toLowerCase();
  const folder = path.join(vault, FOLDER);
  // 特定の名前だけが外れている場合を除くため、フォルダ自体（末尾が /）も確かめる。
  checkIgnored(vault, '');
  const before = listFiles(vault);
  const same = before.filter(file => file.stat.size === source.size);
  const sum = same.length ? digest(video) : '';
  let name = same.find(file => digest(path.join(folder, file.name)) === sum)?.name;
  const reused = name !== undefined;
  if (name) checkIgnored(vault, name);
  if (!name) {
    const { bavail, bsize } = fs.statfsSync(vault);
    if (bavail * bsize < source.size) throw new VideoError('no-space', '空き容量が足りないため、コピーしていません。');
    // 拡張子だけが違う動画や、残っている短い動画とも、フォルダと名前を分ける。別の試合の場面を取り違えないため。
    const used = new Set(before.flatMap(file => {
      const { dir, name: stem } = path.posix.parse(file.name);
      return [dir, stem.replace(/_\d+m\d\ds$/, '')].map(text => text.toLowerCase());
    }));
    for (let i = 1; !name; i++) {
      const match = `${date}_${opponent}${i === 1 ? '' : '_' + i}`;
      if (!used.has(match.toLowerCase())) name = `${match}/${match}${extension}`;
    }
    checkIgnored(vault, name);
    fs.mkdirSync(path.join(folder, path.posix.dirname(name)), { recursive: true });
    const target = path.join(folder, name);
    const part = `${target}.part`;
    try {
      fs.copyFileSync(video, part);
      if (fs.statSync(part).size !== source.size) throw new Error('コピーした動画の大きさが違います。');
      if (fs.existsSync(target)) throw new Error('同じ名前の動画が先に作られました。もう一度実行してください。');
      fs.renameSync(part, target);
    } catch (error) {
      fs.rmSync(part, { force: true });
      throw error;
    }
  }
  const clips = makeClips(vault, video, name, times, before);
  const files = listFiles(vault);
  const totalBytes = files.reduce((total, file) => total + file.stat.size, 0);
  const overLimit = totalBytes > limit;
  // コピーの日時ではなく、名前の先頭の日付で古い順に並べる。
  const oldest = overLimit ? files.filter(file => file.name !== name)
    .sort((a, b) => a.name.localeCompare(b.name, 'ja')).slice(0, 10)
    .map(file => ({ name: file.name, bytes: file.stat.size })) : [];
  return { saved: `${FOLDER}/${name}`, reused, clips, totalBytes, overLimit, oldest, loose: looseFiles(files).length };
}

export function run(args: string[], limit = LIMIT): { code: number; output: object } {
  try {
    return { code: 0, output: save(args, limit) };
  } catch (error) {
    const code = error instanceof VideoError ? error.code : 'unexpected';
    return { code: 1, output: { error: code, message: (error as Error).message } };
  }
}

if (isMain(import.meta.url)) {
  const { code, output } = run(process.argv.slice(2));
  console.log(JSON.stringify(output, null, 2));
  process.exitCode = code;
}
