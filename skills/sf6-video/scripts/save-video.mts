// 評価した動画を、保管庫の「動画」フォルダへコピーし、場面ごとの短い動画を切り出す。元の動画と Git の設定は変えない。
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
function makeClips(vault: string, video: string, name: string, times: number[]): { time: number; file: string }[] {
  return times.map(time => {
    const at = Math.floor(time);
    const clip = `${path.parse(name).name}_${Math.floor(at / 60)}m${String(at % 60).padStart(2, '0')}s.mp4`;
    const target = path.join(vault, FOLDER, clip);
    if (!fs.existsSync(target)) {
      checkIgnored(vault, clip);
      const from = Math.max(0, time - CLIP.before);
      const result = spawnSync(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-n', '-ss', String(from), '-i', video,
        '-t', String(time + CLIP.after - from), '-vf', 'scale=1280:720', '-c:v', 'libx264', '-preset', 'veryfast',
        '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', target], { encoding: 'utf8' });
      if (result.status !== 0 || !fs.statSync(target, { throwIfNoEntry: false })?.size) {
        fs.rmSync(target, { force: true });
        throw new VideoError('clip-failed', `${time}秒の短い動画を作れません。` + (result.stderr ?? '').trim());
      }
    }
    return { time, file: `${FOLDER}/${clip}` };
  });
}

function save(args: string[], limit: number): object {
  let values;
  try {
    ({ values } = parseArgs({ args, options: { vault: { type: 'string' }, video: { type: 'string' },
      date: { type: 'string' }, opponent: { type: 'string' },
      clips: { type: 'string' } } }));
  } catch (error) {
    throw new VideoError('invalid-argument', (error as Error).message);
  }
  const vault = values.vault && path.resolve(values.vault);
  if (!vault || !fs.existsSync(path.join(vault, 'キャラ設定.md'))) {
    throw new VideoError('not-a-vault', 'キャラ設定.md がある保管庫を指定してください。');
  }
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
  const list = () => !fs.existsSync(folder) ? [] : fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile())
    .map(entry => ({ name: entry.name, stat: fs.statSync(path.join(folder, entry.name)) }));

  const before = list();
  const same = before.filter(file => file.stat.size === source.size);
  const sum = same.length ? digest(video) : '';
  let name = same.find(file => digest(path.join(folder, file.name)) === sum)?.name;
  const reused = name !== undefined;
  if (name) checkIgnored(vault, name);
  if (!name) {
    const { bavail, bsize } = fs.statfsSync(vault);
    if (bavail * bsize < source.size) throw new VideoError('no-space', '空き容量が足りないため、コピーしていません。');
    const used = new Set(before.map(file => file.name.toLowerCase()));
    for (let i = 1; !name; i++) {
      const candidate = `${date}_${opponent}${i === 1 ? '' : '_' + i}${extension}`;
      if (!used.has(candidate.toLowerCase())) name = candidate;
    }
    checkIgnored(vault, name);
    fs.mkdirSync(folder, { recursive: true });
    const target = path.join(folder, name);
    try {
      fs.copyFileSync(video, target, fs.constants.COPYFILE_EXCL);
      if (fs.statSync(target).size !== source.size) throw new Error('コピーした動画の大きさが違います。');
    } catch (error) {
      // 自分が作りかけたファイルだけを消す。同じ名前が先にあった場合は触らない。
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') fs.rmSync(target, { force: true });
      throw error;
    }
  }
  const clips = makeClips(vault, video, name, times);
  const files = list();
  const totalBytes = files.reduce((total, file) => total + file.stat.size, 0);
  const overLimit = totalBytes > limit;
  // コピーの日時ではなく、名前の先頭の日付で古い順に並べる。
  const oldest = overLimit ? files.filter(file => file.name !== name)
    .sort((a, b) => a.name.localeCompare(b.name, 'ja')).slice(0, 10)
    .map(file => ({ name: file.name, bytes: file.stat.size })) : [];
  return { saved: `${FOLDER}/${name}`, reused, clips, totalBytes, overLimit, oldest };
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
