'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { project, temporaryHome, install } = require('./helpers');
const { version } = require('../package.json');

const destinations = home => ['.claude', '.agents'].flatMap(root =>
  ['sf6-coach', 'sf6-setup', 'sf6-task'].map(name => join(home, root, 'skills', name)));
const marker = dir => join(dir, '.sf6-skills.json');
const read = file => fs.readFileSync(file, 'utf8');

function checkCopy(dir) {
  assert.ok(!fs.lstatSync(dir).isSymbolicLink());
  const mark = JSON.parse(read(marker(dir)));
  assert.deepEqual(mark, { package: 'sf6-skills', version, digest: mark.digest });
  assert.match(mark.digest, /^[0-9a-f]{64}$/);
  assert.ok(read(join(dir, 'SKILL.md')));
}

for (const force of [false, true]) {
  for (const uninstall of [false, true]) {
    const args = [...(uninstall ? ['--uninstall'] : []), ...(force ? ['--force'] : [])];
    test('6状態を確認 ' + args.join(' '), t => {
      const home = temporaryHome(t);
      const [empty, clean, edited, foreign, link, other] = destinations(home);
      assert.equal(install(home).code, 0);
      destinations(home).forEach(checkCopy);
      for (const dir of [empty, link, other]) fs.rmSync(dir, { recursive: true });
      const old = JSON.parse(read(marker(clean)));
      fs.writeFileSync(marker(clean), JSON.stringify({ ...old, version: '0.0.1' }));
      fs.writeFileSync(join(edited, 'SKILL.md'), '編集');
      fs.unlinkSync(marker(foreign));
      fs.writeFileSync(join(foreign, 'SKILL.md'), '別物');
      const source = join(home, '開発', 'skills/sf6-setup');
      fs.cpSync(join(project, 'skills/sf6-setup'), source, { recursive: true });
      fs.copyFileSync(join(project, 'package.json'), join(home, '開発', 'package.json'));
      const original = read(join(source, 'SKILL.md'));
      fs.symlinkSync(source, link, 'junction');
      const target = join(home, '別の場所');
      fs.mkdirSync(target);
      fs.writeFileSync(join(target, 'note'), '残す');
      fs.symlinkSync(target, other, 'junction');

      const result = install(home, args);
      assert.equal(result.code, force ? 0 : 1, result.output);
      for (const dir of force ? destinations(home) : [empty, clean, link]) {
        if (uninstall) assert.ok(!fs.existsSync(dir));
        else checkCopy(dir);
      }
      if (!force) {
        assert.equal(read(join(edited, 'SKILL.md')), '編集');
        assert.equal(read(join(foreign, 'SKILL.md')), '別物');
        assert.ok(fs.lstatSync(other).isSymbolicLink());
      }
      assert.equal(read(join(source, 'SKILL.md')), original);
      assert.equal(read(join(target, 'note')), '残す');
    });
  }
}

for (const args of [[], ['--uninstall']]) {
  test('別パッケージとリンク切れを保護する ' + args.join(' '), t => {
    const home = temporaryHome(t);
    const [, other, broken] = destinations(home);
    fs.mkdirSync(join(home, '.claude', 'skills'), { recursive: true });
    const source = join(home, '別', 'skills', 'sf6-setup');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(join(home, '別', 'package.json'), JSON.stringify({ name: 'other' }));
    fs.writeFileSync(join(source, 'SKILL.md'), '残す');
    const missing = join(home, '開発', 'skills', 'sf6-task');
    fs.mkdirSync(join(home, '開発', 'skills'), { recursive: true });
    fs.copyFileSync(join(project, 'package.json'), join(home, '開発', 'package.json'));
    fs.symlinkSync(source, other, 'junction');
    fs.symlinkSync(missing, broken, 'junction');

    const result = install(home, args);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /別の場所へのリンク/);
    assert.match(result.output, /確認できません/);
    assert.equal(fs.readlinkSync(other), source);
    assert.equal(fs.readlinkSync(broken), missing);
    assert.equal(install(home, [...args, '--force']).code, 0);
    assert.equal(read(join(source, 'SKILL.md')), '残す');
    assert.ok(!fs.existsSync(missing));
  });
}

test('置き換えに失敗しても前の版が残る', t => {
  const home = temporaryHome(t);
  assert.equal(install(home).code, 0);
  const [dir] = destinations(home);
  const before = read(marker(dir));
  const preload = join(home, 'fail.js');
  fs.writeFileSync(preload, `
    const fs = require('fs');
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (to === ${JSON.stringify(dir)}) {
        fs.renameSync = rename;
        throw Error('置き換え試験');
      }
      rename(from, to);
    };`);
  const result = install(home, [], { preload });
  assert.equal(result.code, 1);
  assert.match(result.output, /置き換え試験/);
  assert.equal(read(marker(dir)), before);
  checkCopy(dir);
  assert.equal(fs.readdirSync(join(dir, '..')).length, 3);
});

test('配布物からのリンクは書き込む前に止める', t => {
  const root = temporaryHome(t);
  for (const file of ['bin', 'skills', 'package.json']) {
    fs.cpSync(join(project, file), join(root, file), { recursive: true });
  }
  const home = temporaryHome(t);
  const result = install(home, ['--link'], { root });
  assert.equal(result.code, 1);
  assert.match(result.output, /開発/);
  assert.deepEqual(fs.readdirSync(home), []);
});

test('Windows 以外や不正な指定は書き込む前に止める', t => {
  const preload = join(temporaryHome(t), 'platform.js');
  fs.writeFileSync(preload, "Object.defineProperty(process, 'platform', {value:'linux'});");
  for (const [args, options, reason] of [
    [[], { preload }, /Windows 専用/],
    [['--link', '--uninstall'], {}, /同時/],
    [['--unknown'], {}, /使えない/],
  ]) {
    const home = temporaryHome(t);
    const result = install(home, args, options);
    assert.equal(result.code, 1);
    assert.match(result.output, reason);
    assert.deepEqual(fs.readdirSync(home), []);
  }
});

test('導入、更新、取り外しの表示と保管庫の保護', t => {
  const home = temporaryHome(t);
  const vault = join(home, '練習 保管庫');
  fs.mkdirSync(vault);
  fs.writeFileSync(join(vault, 'メモ.md'), '保存');
  for (const args of [[], [], ['--uninstall']]) {
    const { code, output } = install(home, args);
    assert.equal(code, 0, output);
    assert.deepEqual(fs.readdirSync(vault), ['メモ.md']);
    assert.equal(read(join(vault, 'メモ.md')), '保存');
    for (const dir of destinations(home)) {
      assert.ok(output.includes(args.length ? '外しました: ' + dir : '入れました: ' + dir + '（' + version + '）'));
    }
    if (!args.length) {
      assert.match(output, /Claude.*Codex.*新しいセッション/);
      assert.match(output, /保管庫を作って/);
      assert.ok(output.includes('https://github.com/Taiki2523/sf6-teacher'));
    }
  }
});

test('飛ばした場所と理由、編集が失われる指定を知らせる', t => {
  const home = temporaryHome(t);
  const [dir] = destinations(home);
  fs.mkdirSync(dir, { recursive: true });
  const result = install(home);
  assert.equal(result.code, 1);
  assert.ok(result.output.includes('飛ばしました: ' + dir));
  assert.match(result.output, /別のスキル.*--force.*編集.*失/);
});

test('開発用リンクを更新して外せる', t => {
  const home = temporaryHome(t);
  assert.equal(install(home, ['--link']).code, 0);
  const result = install(home, ['--link']);
  assert.equal(result.code, 0, result.output);
  for (const dir of destinations(home)) {
    assert.ok(fs.lstatSync(dir).isSymbolicLink());
    assert.ok(read(join(dir, 'SKILL.md')));
  }
  assert.equal(install(home, ['--uninstall']).code, 0);
  for (const dir of destinations(home)) assert.ok(!fs.existsSync(dir));
});
