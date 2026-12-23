"""全 ref と PR を点検する。検出した本文や外部コマンドのエラーは出力しない。"""
import json
import re
import subprocess
from dataclasses import dataclass
from pathlib import PurePosixPath

EMAIL = re.compile(r"(?<![\w.+%-])[\w.+%-]+@([\w-]+(?:\.[\w-]+)+)", re.ASCII)
USER_DIR = re.compile(r"""[a-z]:[\\/]+users[\\/]+[^\\/\s<>「」"'`]""", re.I)
DATED = re.compile(r"\d{4}-\d{2}-\d{2}")
PR_LIMIT = 1000


@dataclass
class Result:
    commits: int = 0
    blobs: int = 0
    prs: int = 0
    found: bool = False


def text_kinds(line):
    kinds = set()
    if USER_DIR.search(line):
        kinds.add("ユーザーフォルダ")
    if "@" not in line:
        return kinds
    for match in EMAIL.finditer(line):
        address = match.group().lower()
        domain = match[1].lower()
        if domain in {"example.com", "example.org", "example.net", "users.noreply.github.com",
                      "noreply.github.com"} or address == "noreply@github.com":
            continue
        if line.lower().lstrip().startswith("co-authored-by:") and (
                domain.startswith("noreply.") or address.startswith("noreply@")):
            continue
        kinds.add("メール")
    return kinds


def path_kinds(path):
    path = path.replace("\\", "/")
    file = PurePosixPath(path)
    kinds = text_kinds(path)
    if file.suffix.lower() != ".md":
        return kinds
    folders = file.parts[:-1]
    if DATED.search(file.stem):
        if "練習記録" in folders or file.stem.startswith("練習"):
            kinds.add("練習記録")
        if "週次レビュー" in folders or file.stem.startswith("週次"):
            kinds.add("週次レビュー")
    if re.fullmatch(r"C\d{2,}", file.stem, re.I):
        kinds.add("コンボ")
    if "フレームデータ" in folders:
        kinds.add("フレームデータ")
    if not path.startswith("skills/sf6-setup/assets/vault/"):
        if file.name == "育成プロフィール.md":
            kinds.add("育成プロフィール")
        if "技術別ノート" in folders:
            kinds.add("技術ノート")
        if "キャラ対策" in folders:
            kinds.add("対策メモ")
    return kinds


def scan(commit, path, text, *, check_path=True):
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
        for kind in sorted(text_kinds(line)):
            print(kind, commit, location, number, sep="\t")
            found = True
    return found


def run(*command, data=None):
    return subprocess.run(command, input=data, capture_output=True, check=True).stdout


def decode(data):
    return data.decode("utf-8", errors="replace")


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
            yield oid, decode(data[offset:end])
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
        result.found |= scan(commit, "作者", author)
        result.found |= scan(commit, "コミッター", committer)
        result.found |= scan(commit, "メッセージ", message)
        result.commits += 1
        trees.append((commit, commit))

    # コミットを経由せずに tree や blob を指すタグも対象にする。
    refs = run("git", "for-each-ref", "--format=%(objecttype) %(objectname)")
    for ref in refs.splitlines():
        kind, oid = ref.split()
        if kind == b"tag":
            oid = run("git", "rev-parse", decode(oid) + "^{}").strip()
            kind = run("git", "cat-file", "-t", decode(oid)).strip()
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
            if kind == b"blob":
                objects.setdefault(oid, (commit, path))
    for oid, text in blobs(objects):
        commit, path = objects[oid]
        # パスは上で調べたので、ここでは本文だけを判定する。
        result.found |= scan(commit, path, text, check_path=False)
        result.blobs += 1


def pull_requests(result):
    prs = json.loads(run("gh", "pr", "list", "--state", "all", "--limit", str(PR_LIMIT),
                         "--json", "number,title,body,comments,reviews"))
    if not isinstance(prs, list):
        raise ValueError("PR")
    for pr in prs:
        location = f"PR#{int(pr['number'])}"
        result.found |= scan("-", location + " 題名", pr["title"])
        result.found |= scan("-", location + " 本文", pr["body"] or "")
        for key, label in (("comments", "コメント"), ("reviews", "レビュー")):
            if not isinstance(pr[key], list):
                raise ValueError(key)
            for index, item in enumerate(pr[key], 1):
                result.found |= scan("-", f"{location} {label}{index}", item["body"] or "")
        result.prs += 1
    if len(prs) >= PR_LIMIT:
        raise ValueError("PR limit")


def main():
    result = Result()
    incomplete = []
    for label, check in [("Git", history), ("PR", pull_requests)]:
        try:
            check(result)
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
            incomplete.append(label)
    status = "検出あり" if result.found else "検出なし"
    if incomplete:
        status += "（" + "・".join(incomplete) + " 未確認）"
    print(f"コミット {result.commits} 件、ファイルの版 {result.blobs} 件、PR {result.prs} 件：{status}")
    return 2 if incomplete else int(result.found)


if __name__ == "__main__":
    raise SystemExit(main())
