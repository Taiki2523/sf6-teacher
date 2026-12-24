"""全 ref、PR、Issue を点検する。検出した本文や外部コマンドのエラーは出力しない。"""
import argparse
import codecs
import json
import os
import re
import subprocess
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from tempfile import NamedTemporaryFile

EMAIL = re.compile(r"(?<![\w.+%-])[\w.+%-]+@([\w-]+(?:\.[\w-]+)+)", re.ASCII)
LOCALHOST_EMAIL = re.compile(r"[\w.+%-]@localhost(?![\w-])", re.I)
USER_DIR = re.compile(r"""[a-z]:[\\/]+users[\\/]+[^\\/\s<>「」"'`]""", re.I)
DATED = re.compile(r"\d{4}-\d{2}-\d{2}")
ROOT = Path(__file__).resolve().parents[1]
RECORD_FOLDERS = {"練習記録", "週次レビュー", "成長管理", "キャラ対策", "ロードマップ", "コンボ", "アーカイブ", "動画"}
RECORD_FILES = {"育成プロフィール.md", "キャラ設定.md", "今日のタスク.html"}


@dataclass
class Result:
    commits: int = 0
    tags: int = 0
    blobs: int = 0
    prs: int = 0
    issues: int = 0
    found: bool = False
    non_commit_ref: bool = False
    texts: list = field(default=None, repr=False)

    def inspect_text(self, oid, label, text, *, identity=False):
        self.found |= scan(oid, label, text, check_path=False, identity=identity)
        if self.texts is not None:
            self.texts.append(text)


def allowed_email(address):
    address = address.lower()
    domain = address.partition("@")[2]
    return domain in {"example.com", "example.org", "example.net", "users.noreply.github.com",
                      "noreply.github.com"} or address in {"noreply@github.com", "noreply@anthropic.com"}


def text_kinds(line, *, identity=False):
    kinds = set()
    if USER_DIR.search(line):
        kinds.add("ユーザーフォルダ")
    if identity:
        # Git のメール欄はドメインの形式にかかわらず点検する。
        match = re.search(r"<([^<>]+)>", line)
        if match and not allowed_email(match[1]):
            kinds.add("メール")
    if "@" not in line:
        return kinds
    if LOCALHOST_EMAIL.search(line):
        kinds.add("メール")
    for match in EMAIL.finditer(line):
        if allowed_email(match.group()):
            continue
        if line.lower().lstrip().startswith("co-authored-by:") and (
                match[1].lower().startswith("noreply.") or match.group().lower().startswith("noreply@")):
            continue
        kinds.add("メール")
    return kinds


def path_kinds(path):
    path = path.replace("\\", "/")
    file = PurePosixPath(path)
    kinds = text_kinds(path)
    folders = file.parts[:-1]
    # ひな形にもともとある名前だけを除き、紛れ込んだ記録は次の検査で見つける。
    template = path.startswith("skills/sf6-setup/assets/vault/")
    if not template and (file.name.lower() in RECORD_FILES or RECORD_FOLDERS.intersection(folders)):
        kinds.add("保管庫の記録")
    if file.suffix.lower() != ".md":
        return kinds
    if DATED.search(file.stem):
        if "練習記録" in folders or file.stem.startswith("練習"):
            kinds.add("練習記録")
        if "週次レビュー" in folders or file.stem.startswith("週次"):
            kinds.add("週次レビュー")
    if re.fullmatch(r"C\d{2,}", file.stem, re.I):
        kinds.add("コンボ")
    if "フレームデータ" in folders:
        kinds.add("フレームデータ")
    if not template and "技術別ノート" in folders:
        kinds.add("技術ノート")
    return kinds


def scan(commit, path, text, *, check_path=True, identity=False):
    if not isinstance(text, str):
        raise TypeError("text")
    # 同じ行に複数の候補があっても、値は出さずに種類ごとに報告する。
    kinds = path_kinds(path) if check_path else set()
    location = "[非表示]" if text_kinds(path) else path
    location = re.sub(r"[\x00-\x1f\x7f]", "?", location)
    for kind in sorted(kinds):
        print(kind, commit, location, "-", sep="\t")
    found = bool(kinds)
    for number, line in enumerate(text.splitlines(), 1):
        for kind in sorted(text_kinds(line, identity=identity)):
            print(kind, commit, location, number, sep="\t")
            found = True
    return found


def run(*command, data=None):
    env = dict(os.environ, GIT_NO_REPLACE_OBJECTS="1") if command[0] == "git" else None
    return subprocess.run(command, input=data, capture_output=True, check=True, env=env).stdout


def decode(data):
    return data.decode("utf-8", errors="replace")


def decode_blob(data):
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return data.decode("utf-16", errors="replace")
    return data.decode("utf-8-sig", errors="replace")


def blobs(objects):
    # Windows でファイルごとに Git を起動しないようにまとめて読む。
    ids = list(objects)
    for start in range(0, len(ids), 64):
        group = ids[start:start + 64]
        data = run("git", "cat-file", "--batch", data=b"\n".join(group) + b"\n")
        offset = 0
        for oid in group:
            end = data.index(b"\n", offset)
            actual, kind, size = data[offset:end].split()
            offset = end + 1
            end = offset + int(size)
            if actual != oid or kind != b"blob" or data[end:end + 1] != b"\n":
                raise ValueError("blob")
            yield oid, decode_blob(data[offset:end])
            offset = end + 1


def history(result):
    if run("git", "rev-parse", "--is-shallow-repository").strip() != b"false":
        raise ValueError("shallow")
    objects = {}
    paths = set()
    trees = []
    log = run("git", "log", "--all", "-z", "--format=%H%x00%an <%ae>%x00%cn <%ce>%x00%B")
    fields = log.removesuffix(b"\0").split(b"\0") if log else []
    for index in range(0, len(fields), 4):
        commit, author, committer, message = map(decode, fields[index:index + 4])
        result.inspect_text(commit, "作者", author, identity=True)
        result.inspect_text(commit, "コミッター", committer, identity=True)
        result.inspect_text(commit, "メッセージ", message)
        result.commits += 1
        trees.append((commit, commit))

    # コミットを経由せずに tree や blob を指すタグも対象にする。
    refs = run("git", "for-each-ref", "--format=%(objecttype) %(objectname) %(refname)")
    seen_tags = set()
    for ref in refs.splitlines():
        kind, oid, name = ref.split()
        result.inspect_text(decode(oid), "ref 名", decode(name))
        while kind == b"tag" and oid not in seen_tags:
            seen_tags.add(oid)
            tag = decode(oid)
            header, message = run("git", "cat-file", "tag", tag).split(b"\n\n", 1)
            fields = dict(line.split(b" ", 1) for line in header.splitlines())
            result.inspect_text(tag, "タグ名", decode(fields.get(b"tag", b"")))
            result.inspect_text(tag, "タグ作成者", decode(fields.get(b"tagger", b"")), identity=True)
            result.inspect_text(tag, "タグメッセージ", decode(message))
            result.tags += 1
            kind, oid = fields[b"type"], fields[b"object"]
        if kind in (b"tree", b"blob"):
            result.non_commit_ref = True
        if kind == b"tree":
            trees.append(("-", decode(oid)))
        elif kind == b"blob":
            objects.setdefault(oid, ("-", decode(oid)))

    for commit, tree in trees:
        for entry in run("git", "ls-tree", "-rz", tree).split(b"\0"):
            if not entry:
                continue
            meta, raw_path = entry.split(b"\t", 1)
            _, kind, oid = meta.split()
            path = decode(raw_path)
            if path not in paths:
                result.found |= scan(commit, path, "")
                paths.add(path)
                if result.texts is not None:
                    result.texts.append(path)
            if kind == b"blob":
                objects.setdefault(oid, (commit, path))
    for oid, text in blobs(objects):
        commit, path = objects[oid]
        # パスは上で調べたので、ここでは本文だけを判定する。
        result.found |= scan(commit, path, text, check_path=False)
        result.blobs += 1


def api(endpoint):
    pages = json.loads(run("gh", "api", "--paginate", "--slurp",
                           "repos/{owner}/{repo}/" + endpoint))
    if not isinstance(pages, list):
        raise ValueError("pages")
    for page in pages:
        if not isinstance(page, list):
            raise ValueError("page")
        yield from page


def body(item):
    return "" if item["body"] is None else item["body"]


def github(result):
    # Issues API は終了済みのものも含めて PR と Issue をまとめて取得できる。
    for item in api("issues?state=all&per_page=100"):
        number = int(item["number"])
        is_pr = "pull_request" in item
        if is_pr:
            result.prs += 1
        else:
            result.issues += 1
        location = f"PR#{number}" if is_pr else f"Issue#{number}"
        result.inspect_text("-", location + " 題名", item["title"])
        result.inspect_text("-", location + " 本文", body(item))
        sources = [(f"issues/{number}/comments", "コメント")]
        if is_pr:
            sources.extend([(f"pulls/{number}/reviews", "レビュー"),
                            (f"pulls/{number}/comments", "行コメント")])
        for endpoint, label in sources:
            for index, comment in enumerate(api(endpoint + "?per_page=100"), 1):
                result.inspect_text("-", f"{location} {label}{index}", body(comment))


def export_text(target, texts):
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with NamedTemporaryFile("w", dir=target.parent, encoding="utf-8",
                                newline="\n", delete=False) as stream:
            temp = Path(stream.name)
            for text in texts:
                stream.write(text + "\n")
        # Windows の rename は既存の宛先を上書きしない。
        if os.name == "nt":
            temp.rename(target)
            temp = None
        else:
            os.link(temp, target)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export-text", type=Path, help="パス、ref 名などファイル本文以外の文章をリポジトリ外に保存")
    target = parser.parse_args(argv).export_text
    if target is not None:
        try:
            if target.resolve().is_relative_to(ROOT) or target.is_symlink():
                print("書き出し先にはリポジトリ外の通常ファイルを指定してください。")
                return 2
            if target.exists():
                print("書き出し先が既に存在します。")
                return 2
        except (OSError, RuntimeError, ValueError):
            print("書き出し先を準備できません。")
            return 2

    result = Result(texts=[] if target is not None else None)
    incomplete = []
    for label, check in [("Git", history), ("PR・Issue", github)]:
        try:
            check(result)
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
            incomplete.append(label)
    if result.non_commit_ref:
        incomplete.append("コミットを経由しない ref の Gitleaks 点検")
    if target is not None and not incomplete:
        try:
            export_text(target, result.texts)
        except (OSError, ValueError):
            print("書き出しに失敗しました。")
            return 2
    status = "検出あり" if result.found else "検出なし"
    if incomplete:
        status += "（" + "・".join(incomplete) + " 未確認）"
    print(f"コミット {result.commits} 件、タグ {result.tags} 件、ファイルの版 {result.blobs} 件、"
          f"PR {result.prs} 件、Issue {result.issues} 件：{status}")
    return 2 if incomplete else int(result.found)


if __name__ == "__main__":
    raise SystemExit(main())
