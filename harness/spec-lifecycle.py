#!/usr/bin/env python3
"""Check the Feature lifecycle from the project root."""

import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote


FEATURE_NAME = r"(?:[0-9]{8}-[0-9]{6}|[0-9]{3,})-[\w-]+"
FEATURE = re.compile(FEATURE_NAME)
REFERENCE = re.compile(
    rf"(?<![\w./-])(?:\.{{1,2}}/|/)*(specs(?:-archive)?)/({FEATURE_NAME})"
    r'''(?=$|[\s/`'"<>|)\]}]|[.,:;!?](?![\w-]))'''
)
# Inline links and reference definitions share destination and title syntax.
DESTINATION = r'<[^<>\n]*>|(?:[^\s<>()\\]|\\[^\n]|\((?:[^\s()\\]|\\[^\n])*\))+'
TITLE = r"""[ \t]+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\))"""
LINK_TARGET = rf"(?P<destination>{DESTINATION})(?:{TITLE})?"
MARKDOWN_LINK = re.compile(rf"(?<!!)\[[^\]\n]*\]\([ \t]*{LINK_TARGET}[ \t]*\)")
REFERENCE_DEFINITION = re.compile(rf"^ {{0,3}}\[(?P<label>[^\]\n]+)\]:[ \t]*{LINK_TARGET}[ \t]*$")
REFERENCE_LINK = re.compile(r"\[([^\]]+)\](?:\[([^\]]*)\])?")
EXTERNAL = r"(?:[a-zA-Z][a-zA-Z0-9+.-]*:|//)"
EXTERNAL_URL = re.compile(rf"""(?<![\w./-]){EXTERNAL}[^\s<>`"'|]+""")
TABLE_SEPARATOR = re.compile(r":?-+:?")
TASK = re.compile(r"^\s*(?:[-+*]|\d+[.)])\s+\[([ xX])\](?=\s|$)", re.MULTILINE)
EXCLUDED = {".agents", ".claude", ".specify", "specs-archive"}


def markdown_links(line):
    definition = REFERENCE_DEFINITION.fullmatch(line)
    if definition:
        yield definition
    else:
        yield from MARKDOWN_LINK.finditer(line)


def resolve_destination(source, destination, root, *, markdown=True):
    if markdown and destination.startswith("<"):
        destination = destination[1:-1]
    if re.match(EXTERNAL, destination):
        return None, destination
    if markdown:
        destination = unquote(re.split(r"[?#]", destination, maxsplit=1)[0])
    if not destination:
        return None, destination
    base = root if destination.startswith("/") else root / source.parent
    return (base / destination.lstrip("/")).resolve(), destination


def reference_label(label):
    return " ".join(label.split()).casefold()


def link_problem(target, root, active):
    if target is None or not target.is_relative_to(root):
        return None
    components = target.relative_to(root).parts
    if components[:1] == ("specs-archive",):
        return "アーカイブへの参照"
    if (len(components) >= 2 and components[0] == "specs"
            and FEATURE.fullmatch(components[1]) and components[1] not in active):
        return "存在しない Feature への参照"
    return None


def table_cells(line):
    return re.split(r"(?<!\\)\|", line.strip().strip("|"))


def is_separator(cells):
    return all(TABLE_SEPARATOR.fullmatch(cell.strip()) for cell in cells)


def feature_dirs(folder):
    return {
        path.name: path for path in sorted(folder.glob("*"))
        if path.is_dir() and FEATURE.fullmatch(path.name)
    }


def has_project_files(folder):
    # 移動後に __pycache__ などの無視ファイルだけが残ったディレクトリは Feature に数えない。
    result = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", str(folder)],
        capture_output=True,
    )
    return result.returncode != 0 or bool(result.stdout)


def check_numbering():
    options = Path(".specify/init-options.json")
    try:
        settings = json.loads(options.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        yield f"{options}: 採番の設定を読み込めません ({error})"
        return
    if not isinstance(settings, dict) or settings.get("feature_numbering") != "timestamp":
        yield f"{options}: feature_numbering を timestamp にしてください"


def check_completed(active):
    for folder in active.values():
        tasks = folder / "tasks.md"
        if tasks.is_file():
            try:
                states = TASK.findall(tasks.read_text(encoding="utf-8"))
            except (OSError, UnicodeError) as error:
                yield f"{tasks}: タスクを読み込めません ({error})"
                continue
            if states and " " not in states:
                yield f"{tasks}: 全タスクが完了した Feature が specs/ に残っています"


def check_feature_pointer():
    pointer = Path(".specify/feature.json")
    try:
        settings = json.loads(pointer.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return
    except (OSError, ValueError) as error:
        yield f"{pointer}: JSON を読み込めません ({error})"
        return
    if not isinstance(settings, dict) or "feature_directory" not in settings:
        return
    directory = settings["feature_directory"]
    if not isinstance(directory, str) or not directory.strip():
        yield f"{pointer}: feature_directory にディレクトリのパスを指定してください"
        return
    try:
        target = Path(directory).resolve()
        if target.is_relative_to(Path("specs-archive").resolve()):
            yield f"{pointer}: feature_directory がアーカイブを指しています ({directory})"
        # Spec Kit は元のパスを使うため、解決前のパスで存在を確認する。
        elif not Path(directory).is_dir():
            yield f"{pointer}: feature_directory のディレクトリが存在しません ({directory})"
    except (OSError, ValueError, RuntimeError) as error:
        yield f"{pointer}: feature_directory を確認できません ({error})"


def check_references(active):
    root = Path.cwd()
    try:
        result = subprocess.run(
            ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
            capture_output=True,
        )
    except OSError as error:
        yield f".: 参照の検査に Git を実行できません ({error})"
        return
    if result.returncode:
        error = result.stderr.decode(errors="replace").strip()
        yield f".: 参照の検査対象を Git から取得できません ({error})"
        return
    for entry in sorted(set(result.stdout.split(b"\0")) - {b""}):
        path = Path(os.fsdecode(entry))
        if path.parts[0] in EXCLUDED or path.is_symlink() or not path.is_file():
            continue
        try:
            data = path.read_bytes()
        except OSError as error:
            yield f"{path}: 参照の検査で読み込めません ({error})"
            continue
        if b"\0" in data:
            continue
        try:
            content = data.decode("utf-8")
        except UnicodeError:
            continue
        for number, line in enumerate(content.splitlines(), 1):
            parts = []
            start = 0
            for link in markdown_links(line):
                target, destination = resolve_destination(path, link["destination"], root)
                problem = link_problem(target, root, active)
                if problem:
                    yield f"{path}:{number}: {problem} ({destination})"
                parts.extend((line[start:link.start("destination")], " "))
                start = link.end()
            parts.append(line[start:])
            prose = EXTERNAL_URL.sub(" ", "".join(parts))
            for match in REFERENCE.finditer(prose):
                directory, feature = match.groups()
                if directory == "specs-archive":
                    yield f"{path}:{number}: アーカイブへの参照 ({match[0]})"
                elif feature not in active:
                    yield f"{path}:{number}: 存在しない Feature への参照 ({match[0]})"


def check_index(index):
    documents = {
        path.name for path in index.parent.glob("*.md")
        if path != index and path.is_file()
    }
    listed = set()
    in_list = False
    try:
        lines = index.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeError) as error:
        yield f"{index}: 領域の一覧を読み込めません ({error})"
        return
    root = Path.cwd()
    directory = root / index.parent
    definitions = {}
    for line in lines:
        match = REFERENCE_DEFINITION.fullmatch(line)
        if match:
            definitions.setdefault(reference_label(match["label"]), match["destination"])

    for offset, line in enumerate(lines):
        line = line.strip()
        if line.startswith("#"):
            in_list = line == "## 領域の一覧"
        if not in_list or "|" not in line or REFERENCE_DEFINITION.fullmatch(line):
            continue
        cells = table_cells(line)
        next_cells = table_cells(lines[offset + 1]) if offset + 1 < len(lines) else []
        if is_separator(cells) or (len(next_cells) == len(cells) and is_separator(next_cells)):
            continue
        cell = cells[0].strip()
        link = MARKDOWN_LINK.fullmatch(cell)
        reference = REFERENCE_LINK.fullmatch(cell)
        if link:
            destination = link["destination"]
        elif reference:
            destination = definitions.get(reference_label(reference[2] or reference[1]), "")
        else:
            destination = cell.removeprefix("`").removesuffix("`")
        target, display = resolve_destination(index, destination, root, markdown=bool(link or reference))
        if (target is None or not target.is_relative_to(directory) or target == root / index
                or target.suffix != ".md" or not target.is_file()):
            yield f"{index}: 領域一覧に対応する文書がありません ({display or cell})"
        else:
            listed.add(target.relative_to(directory).as_posix())
    for name in sorted(documents - listed):
        yield f"{index.parent / name}: {index} の領域一覧に未掲載"


def main():
    index = Path("docs/specs/README.md")
    if not index.is_file():
        print(f"未移行: {index} がありません")
        return 0

    active = {name: path for name, path in feature_dirs(Path("specs")).items()
              if has_project_files(path)}
    archived = feature_dirs(Path("specs-archive"))
    failures = [
        *check_numbering(),
        *check_feature_pointer(),
        *check_completed(active),
        *check_references(active),
        *check_index(index),
    ]
    for name in sorted(active.keys() & archived.keys()):
        failures.append(f"{active[name]} と {archived[name]}: Feature が二重配置されています")
    for failure in failures:
        print(failure)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
