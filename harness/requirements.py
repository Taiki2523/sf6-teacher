"""Validate the project requirements before starting feature specification."""
import re
from datetime import date
from pathlib import Path

HEADINGS = ("背景・目的", "利用者・利用場面", "対象範囲・対象外", "機能要件",
            "制約・非機能要件", "成功条件", "未決事項・合意記録")


def validate(path):
    source = re.sub(r"<!--.*?-->", "", path.read_text(), flags=re.S)
    parts = re.split(r"^## (.+?)\s*$", source, flags=re.M)
    if tuple(parts[1::2]) != HEADINGS or not all(body.strip() for body in parts[2::2]):
        raise ValueError("要件定義書の必須7節を順に記入してください")
    record = parts[-1]
    agreement = re.search(r"^利用者合意日：[0-9]{4}-[0-9]{2}-[0-9]{2}$", record, re.M)
    if not agreement or not re.search(r"^Grillingでの決定：\S.+$", record, re.M):
        raise ValueError("Grillingでの決定と利用者確認後の合意日を記録してください")
    date.fromisoformat(agreement.group().split("：")[1])


if __name__ == "__main__":
    try:
        validate(Path("要件定義書.md"))
    except (OSError, ValueError) as error:
        raise SystemExit(str(error))
