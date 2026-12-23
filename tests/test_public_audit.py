"""公開前の判定だけを、Git と GitHub に接続せずに確認する。"""
import io
import json
import subprocess
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "harness"))
import public_audit as audit


class AuditTests(unittest.TestCase):
    def test_email(self):
        for address in ("player@example.com", "test@example.org", "user@users.noreply.github.com",
                        "noreply@github.com", "Co-Authored-By: Bot <bot@" + "noreply.anthropic.com>"):
            self.assertFalse(audit.text_kinds(address))
        private = "player@" + "mail.invalid"
        self.assertEqual(audit.text_kinds("player@example.com " + private), {"メール"})
        self.assertTrue(audit.text_kinds("Co-Authored-By: Player " + private))

    def test_windows(self):
        for sep in ("\\", "\\\\", "/"):
            self.assertIn("ユーザーフォルダ", audit.text_kinds(sep.join(["D:", "Users", "sample"])))
        self.assertFalse(audit.text_kinds("C:" + "\\Users\\<名前>"))

    def test_records(self):
        for path, kind in [
            ("練習記録/練習 2026-01-01.md", "練習記録"),
            ("週次レビュー/週次 2026-01-01.md", "週次レビュー"),
            ("コンボ/コンボレシピ/C01.md", "コンボ"),
            ("成長管理/技術別ノート/技術 テスト.md", "技術ノート"),
            ("キャラ対策/メモ.md", "対策メモ"),
            ("コンボ/フレームデータ/技.md", "フレームデータ"),
        ]:
            self.assertIn(kind, audit.path_kinds("保管庫/" + path))
        for path in ("週次レビュー/週次レビュー一覧.md", "コンボ/フレームデータ/.gitkeep",
                     "skills/sf6-setup/assets/vault/成長管理/技術別ノート/技術 対空.md"):
            self.assertFalse(audit.path_kinds(path))

    def test_private_values_never_printed(self):
        private = "hidden@" + "mail.invalid"
        output = io.StringIO()
        with redirect_stdout(output):
            self.assertTrue(audit.scan("abc", private + "/note.md", "first\n" + private))
        self.assertNotIn("hidden", output.getvalue())
        self.assertIn("abc", output.getvalue())
        self.assertIn("\t2", output.getvalue())

    @patch.object(audit, "run")
    def test_history(self, run):
        private = b"hidden@" + b"mail.invalid"
        log = b"abc\0Name <" + private + b">\0message\n" + private + b"\0"
        entries = ("100644 blob def\tnote.md\0"
                   "100644 blob def\tコンボ/C02.md\0").encode()
        blob = b"def blob %d\n" % len(private) + private + b"\n"
        run.side_effect = [b"false\n", log, b"commit abc\n", entries, blob]
        with redirect_stdout(io.StringIO()) as output:
            self.assertTrue(audit.history())
        self.assertIn("--all", run.call_args_list[1].args)
        self.assertEqual(run.call_args.kwargs["data"], b"def\n")
        for location in ("作者", "メッセージ", "note.md", "コンボ/C02.md"):
            self.assertIn(location, output.getvalue())
        self.assertNotIn("hidden", output.getvalue())

    @patch.object(audit, "history", return_value=False)
    @patch.object(audit, "run")
    def test_pr_status(self, run, history):
        with redirect_stdout(io.StringIO()) as output:
            run.return_value = b"[[]]"
            self.assertEqual(audit.main(), 0)
            run.return_value = json.dumps([[], [{"number": 7, "body": "hidden@" + "mail.invalid"}]]).encode()
            self.assertEqual(audit.main(), 1)
            self.assertIn("PR#7", output.getvalue())
            self.assertNotIn("hidden", output.getvalue())
            run.side_effect = subprocess.CalledProcessError(1, "gh")
            self.assertEqual(audit.main(), 2)


if __name__ == "__main__":
    unittest.main()
