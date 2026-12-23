// 公式フレーム表のページで実行し、技別ノート用の行データを作る。使い方は ../SKILL.md。
(() => {
  const ICON = {
    'key-u': '↑', 'key-d': '↓', 'key-l': '←', 'key-r': '→', 'key-ul': '↖', 'key-ur': '↗', 'key-dl': '↙', 'key-dr': '↘',
    'key-plus': '＋', 'key-nutral': 'N', 'key-or': 'または', arrow_3: '⇒',
    icon_punch: 'P', icon_kick: 'K', icon_punch_l: '弱P', icon_punch_m: '中P', icon_punch_h: '強P',
    icon_kick_l: '弱K', icon_kick_m: '中K', icon_kick_h: '強K',
    modern_l: '弱', modern_m: '中', modern_h: '強', modern_sp: 'SP', modern_auto: 'アシスト', modern_dl: 'DI', modern_dp: 'パリィ', 'key-all': '攻撃',
  };
  const unknown = new Set(), warnings = [];
  const clean = s => s.replace(/\s+/g, ' ').replace(/\|/g, '｜').trim();
  const table = document.querySelector('table');
  if (!table) return { error: '表が見つからない' };

  function input(p) {
    let out = '', icon = '', button = false;
    const walk = n => {
      if (n.nodeType === 3) {
        // 強弱はアイコンの直後に文字でも書かれているので、重複を除く。
        let t = n.data.replace(/\s+/g, '');
        if (/^[弱中強]/.test(icon) && t.startsWith(icon[0])) t = t.slice(1);
        if (t) { out += t; button = false; }
        icon = '';
      } else if (n.nodeName === 'IMG') {
        const key = n.getAttribute('src').split('/').pop().replace(/\.\w+$/, '');
        const v = ICON[key] || `[${key}]`;
        if (!ICON[key]) unknown.add(key);
        const isButton = /^(icon|modern)_|^key-all$/.test(key);
        if (isButton && button) out += '＋';
        out += v; icon = v; button = isButton;
      } else n.childNodes.forEach(walk);
    };
    if (p) walk(p);
    return clean(out) || '（入力なし）';
  }
  const signed = s => /^\d+$/.test(s) && s !== '0' ? '+' + s : s || '—';
  const list = td => [...td.querySelectorAll('li')].map(x => clean(x.innerText)).filter(Boolean);

  const head = ['order', 'file', 'name', 'group', 'input', 'startup', 'active', 'recovery', 'hit', 'guard_min', 'guard_max', 'guard_note',
    'cancel', 'damage', 'attribute', 'scaling', 'drive_gain', 'drive_guard', 'drive_pc', 'sa'];
  const rows = [], notes = [], files = {};
  let section = '';
  for (const tr of table.rows) {
    const c = [...tr.cells];
    if (c[0].tagName === 'TH') continue;
    if (c.length === 1) { section = clean(c[0].innerText); continue; }
    if (c.length !== 15) { warnings.push(`列数が${c.length}: ${clean(c[0].innerText)}`); continue; }
    const v = c.map(x => clean(x.innerText));
    // 多段技の持続は、折りたたまれた詳細のほうに判定のある区間が書かれている。
    const detail = c[2].querySelector('label ~ div');
    if (detail) v[2] = clean(detail.textContent);
    const name = clean(c[0].querySelector('span').innerText);
    let file = name, group = section;
    if (section === '通常技') {
      file = name.replace(/（.*$/, '');
      const m = file.match(/^(立ち|しゃがみ|ジャンプ)/);
      if (m) group = m[1] + '通常技';
    } else if (section === '必殺技') {
      group = name.replace(/^\[[^\]]*\]\s*/, '').replace(/^(弱|中|強|OD)\s*(?=\S)/, '').replace(/（.*$/, '').trim();
    }
    // ファイル名とObsidianのリンクで使えない文字を置き換える。
    const safe = s => s.replace(/\[/g, '【').replace(/\]/g, '】').replace(/[\\/:*?"<>|#^]/g, x => String.fromCharCode(x.charCodeAt(0) + 0xfee0));
    file = safe(file); group = safe(group);
    files[file] = (files[file] || 0) + 1;
    if (files[file] > 1) { file += `（${files[file]}）`; warnings.push(`同名の技: ${file}`); }

    const startup = /^\d*$/.test(v[1]) ? v[1] : '';
    if (v[1] && !startup) warnings.push(`発生が数値でない: ${file} = ${v[1]}`);
    let min = '', max = '', gnote = '';
    const range = v[5].match(/^([+-]?\d+)(?:[～~]([+-]?\d+))?$/);
    if (range) {
      const n = [range[1], range[2] === undefined ? range[1] : range[2]].map(Number).sort((a, b) => a - b);
      min = n[0]; max = n[1];
    } else if (v[5]) { gnote = v[5]; warnings.push(`ガード差が数値でない: ${file} = ${v[5]}`); }

    rows.push([rows.length + 1, file, name, group, input(c[0].querySelector('p')), startup, v[2] || '—', v[3] || '—', signed(v[4]), min, max, gnote,
      v[6] || '—', v[7] || '—', v[13] || '—', list(c[8]).join('／') || '—', v[9] || '—', v[10] || '—', v[11] || '—', v[12] || '—'].join('|'));
    const li = list(c[14]);
    if (li.length) notes.push(`${file}: ${li.join('／')}`);
  }
  const lines = [head.join('|'), ...rows];
  // 書き写しの確認用。import-frames.ps1 が同じ計算で照合する。
  let sum = 0;
  for (const ch of lines.join('\n')) for (let i = 0; i < ch.length; i++) sum = (sum * 31 + ch.charCodeAt(i)) % 4294967291;
  return { count: rows.length, sum, unknownIcons: [...unknown], warnings, lines, notes };
})()
