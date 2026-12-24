"""公開前の判定だけを、Git と GitHub に接続せずに確認する。"""
import codecs
import io
import json
import os
import subprocess
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "harness"))
import public_audit as audit


class AuditTests(unittest.TestCase):
    def test_email(self):
        for address in ("player@example.com", "test@example.org", "user@users.noreply.github.com",
                        "noreply@github.com", "noreply@anthropic.com",
                        "Co-Authored-By: Bot <bot@" + "noreply.anthropic.com>"):
            self.assertFalse(audit.text_kinds(address))
        for address in ("player@" + "anthropic.com", "noreply@" + "sub.anthropic.com",
                        "xnoreply@" + "anthropic.com"):
            self.assertEqual(audit.text_kinds(address), {"メール"})
        private = "player@" + "mail.invalid"
        self.assertEqual(audit.text_kinds("player@example.com " + private), {"メール"})
        self.assertTrue(audit.text_kinds("Co-Authored-By: Player " + private))

    def test_localhost_in_text(self):
        for name in ("player", "名前"):
            self.assertEqual(audit.text_kinds(name + "@" + "LOCALHOST."), {"メール"})
        for text in ("npm@" + "12", "@" + "AGENTS.md", "gitleaks@" + "latest",
                     "@" + "staticmethod", "@" + "localhost", "player@" + "localhost-dev",
                     "player@" + "localhost2", "player@" + "workstation"):
            self.assertFalse(audit.text_kinds(text))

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
            ("練習 2026-01-01.md", "練習記録"),
            ("週次 2026-01-01.md", "週次レビュー"),
            ("C02.md", "コンボ"),
            ("技術別ノート/技術 テスト.md", "技術ノート"),
            ("フレームデータ/技.md", "フレームデータ"),
            ("コンボ/フレームデータ/技.md", "フレームデータ"),
        ]:
            self.assertIn(kind, audit.path_kinds("保管庫/" + path))

    def test_vault_paths(self):
        for path in ("練習記録/一覧.base", "週次レビュー/週次レビュー一覧.md", "成長管理/履歴.csv",
                     "キャラ対策/画像.png", "動画/対戦.mp4", "ロードマップ/計画", "コンボ/フレームデータ/.gitkeep",
                     "アーカイブ/過去/メモ.txt", "育成プロフィール.md", "キャラ設定.md",
                     "今日のタスク.html", "育成プロフィール.MD", "今日のタスク.HTML",
                     "成長管理/技術別ノート/技術 対空.md"):
            with self.subTest(path=path):
                self.assertTrue(audit.path_kinds("保管庫/" + path))
                self.assertFalse(audit.path_kinds("skills/sf6-setup/assets/vault/" + path))
        for path in ("練習記録/練習 2026-01-01.md", "週次レビュー/週次 2026-01-01.md",
                     "コンボ/コンボレシピ/C01.md", "コンボ/フレームデータ/技.md"):
            with self.subTest(path=path):
                self.assertTrue(audit.path_kinds("skills/sf6-setup/assets/vault/" + path))
        for path in ("docs/手順.md", "AGENTS.md", ".gitignore", "docs/コンボ一覧.md"):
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
        private = b"hidden@" + b"localhost"
        log = (b"abc\0Author <" + private + b">\0Committer <other@" + b"mail.invalid>"
               b"\0message\n" + private + b"\0")
        entries = ("100644 blob def\tnote.md\0"
                   "100644 blob def\tコンボ/C02.md\0").encode()
        blob = b"def blob %d\n" % len(private) + private + b"\n"
        run.side_effect = [b"false\n", log, b"commit abc refs/heads/main\n", entries, blob]
        result = audit.Result()
        with redirect_stdout(io.StringIO()) as output:
            audit.history(result)
        self.assertTrue(result.found)
        self.assertEqual((result.commits, result.blobs), (1, 1))
        self.assertIn("--all", run.call_args_list[1].args)
        self.assertIn("%cn <%ce>", run.call_args_list[1].args[-1])
        self.assertEqual(run.call_args.kwargs["data"], b"def\n")
        for location in ("作者", "コミッター", "メッセージ", "note.md", "コンボ/C02.md"):
            self.assertIn(location, output.getvalue())
        self.assertNotIn("hidden", output.getvalue())

        self.assertNotIn("other@", output.getvalue())

    @patch.object(audit, "run")
    def test_export_refs_and_unique_history_paths(self, run):
        log = b"abc\0A\0A\0new\0def\0A\0A\0old\0"
        branch = "refs/heads/hidden@" + "mail.invalid"
        tag = "refs/tags/private@" + "localhost"
        refs = f"commit abc {branch}\ncommit abc {tag}\n".encode()
        common = b"100644 blob aaa\tcommon.md\0"
        old = common + "100644 blob aaa\t過去.txt\0".encode()
        run.side_effect = [b"false", log, refs, common, old, b"aaa blob 2\nok\n", b"[]"]
        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()) as output:
            target = Path(folder) / "text.txt"
            self.assertEqual(audit.main(["--export-text", str(target)]), 1)
            exported = target.read_text(encoding="utf-8").splitlines()
        self.assertIn("%(refname)", run.call_args_list[2].args[-1])
        self.assertEqual(output.getvalue().count("メール"), 2)
        self.assertNotIn("hidden", output.getvalue())
        self.assertNotIn("private", output.getvalue())
        for value in (branch, tag, "common.md", "過去.txt"):
            self.assertEqual(exported.count(value), 1)

    @patch.object(audit, "run")
    def test_identity_addresses(self, run):
        for address, expected in [(b"hidden@" + b"workstation", True),
                                  (b"hidden@" + b"localhost", True),
                                  (b"hidden@" + b"example.org", False),
                                  (b"noreply@" + b"github.com", False),
                                  (b"noreply@" + b"anthropic.com", False),
                                  (b"hidden@" + b"anthropic.com", True)]:
            identity = b"Test <" + address + b">"
            log = b"abc\0" + identity + b"\0" + identity + b"\0ok\0"
            tag = b"object abc\ntype commit\ntag v1\ntagger " + identity + b" 0 +0000\n\nok"
            run.side_effect = [b"false", log, b"tag def refs/tags/v1", tag, b""]
            result = audit.Result()
            with redirect_stdout(io.StringIO()) as output:
                audit.history(result)
            self.assertEqual(result.found, expected)
            self.assertNotIn("hidden", output.getvalue())
            for label in ("作者", "コミッター", "タグ作成者"):
                self.assertEqual(output.getvalue().count("\t" + label + "\t"), int(expected))

    @patch.object(audit, "run")
    def test_history_utf16_blobs(self, run):
        text = "hidden@" + "mail.invalid\n" + "\\".join(["D:", "Users", "sample"])
        for bom, encoding in ((codecs.BOM_UTF16_LE, "utf-16-le"),
                              (codecs.BOM_UTF16_BE, "utf-16-be")):
            with self.subTest(encoding=encoding):
                data = bom + text.encode(encoding) + b"\xff"
                blob = b"def blob %d\n" % len(data) + data + b"\n"
                log = b"abc\0Author\0Committer\0message\0"
                entries = b"100644 blob def\tnote.md\0"
                run.side_effect = [b"false", log, b"commit abc refs/heads/main\n", entries, blob]
                result = audit.Result()
                with redirect_stdout(io.StringIO()) as output:
                    audit.history(result)
                self.assertTrue(result.found)
                self.assertIn("メール", output.getvalue())
                self.assertIn("ユーザーフォルダ", output.getvalue())

    @patch.object(audit, "run")
    def test_committer_only(self, run):
        log = b"abc\0Author <a@example.org>\0Other <hidden@" + b"mail.invalid>\0ok\0"
        run.side_effect = [b"false", log, b"", b"", b"[]"]
        with redirect_stdout(io.StringIO()) as output:
            self.assertEqual(audit.main([]), 1)
        self.assertIn("コミッター", output.getvalue())
        self.assertIn("コミット 1 件、タグ 0 件、ファイルの版 0 件、PR 0 件、Issue 0 件：検出あり",
                      output.getvalue())
        self.assertNotIn("hidden", output.getvalue())

    @patch.object(audit, "run")
    def test_nested_tags(self, run):
        private = b"hidden@" + b"mail.invalid"
        outer = b"object bbb\ntype tag\ntag outer\ntagger A <a@example.org> 0 +0000\n\nouter"
        inner = (b"object ccc\ntype blob\ntag inner\ntagger B <" + private +
                 b"> 0 +0000\n\ninner\n" + private)
        refs = b"tag aaa refs/tags/outer\ntag bbb refs/tags/inner\n"
        run.side_effect = [b"false", b"", refs, outer, inner, b"ccc blob 2\nok\n"]
        result = audit.Result(texts=[])
        with redirect_stdout(io.StringIO()) as output:
            audit.history(result)
        self.assertEqual((result.tags, result.blobs), (2, 1))
        self.assertIn("bbb\tタグ作成者", output.getvalue())
        self.assertIn("bbb\tタグメッセージ", output.getvalue())
        self.assertNotIn("hidden", output.getvalue())
        self.assertIn("outer", result.texts)
        self.assertIn("inner\n" + private.decode(), result.texts)

    @patch.object(audit, "run")
    def test_embedded_tag_name(self, run):
        # ref の名前を変えても、タグのオブジェクトには元の名前が残る。
        private = b"hidden@" + b"mail.invalid"
        tag = b"object abc\ntype commit\ntag " + private + b"\ntagger A <a@example.org> 0 +0000\n\nok"
        run.side_effect = [b"false", b"", b"tag aaa refs/tags/renamed", tag]
        result = audit.Result(texts=[])
        with redirect_stdout(io.StringIO()) as output:
            audit.history(result)
        self.assertTrue(result.found)
        self.assertIn("aaa\tタグ名", output.getvalue())
        self.assertNotIn("hidden", output.getvalue())
        self.assertIn(private.decode(), result.texts)

    def test_replaced_objects_are_scanned_in_original_form(self):
        private = b"hidden@" + b"mail.invalid"
        with TemporaryDirectory() as folder:
            env = {"GIT_DIR": str(Path(folder) / "repo.git"), "GIT_CONFIG_GLOBAL": os.devnull,
                   "GIT_CONFIG_NOSYSTEM": "1"}
            for role in ("AUTHOR", "COMMITTER"):
                env[f"GIT_{role}_NAME"] = "Test"
                env[f"GIT_{role}_EMAIL"] = "test@example.org"

            def git(*args, data=b""):
                return subprocess.run(("git",) + args, input=data, capture_output=True,
                                      check=True).stdout.strip().decode()

            with patch.dict(os.environ, env):
                git("init", "--bare", env["GIT_DIR"])
                commits = []
                for data in (private, b"clean"):
                    blob = git("hash-object", "-w", "--stdin", data=data)
                    tree = git("mktree", data=f"100644 blob {blob}\tnote.md\n".encode())
                    commits.append(git("commit-tree", tree, "-m", "ok"))
                git("update-ref", "refs/heads/main", commits[0])
                git("replace", commits[0], commits[1])
                result = audit.Result()
                with redirect_stdout(io.StringIO()) as output:
                    audit.history(result)
        self.assertTrue(result.found)
        self.assertIn(commits[0] + "\tnote.md", output.getvalue())
        self.assertNotIn("hidden", output.getvalue())

    @patch.object(audit, "run")
    def test_non_commit_refs_are_scanned_but_incomplete(self, run):
        private = b"hidden@" + b"mail.invalid"
        blob = b"def blob %d\n" % len(private) + private + b"\n"
        issue = dict(number=1, title="ok", body=None)
        for ref in (b"tree abc", b"blob def"):
            for nested in (False, True):
                responses = [b"false", b""]
                if nested:
                    kind, oid = ref.split()
                    responses.extend([b"tag aaa refs/tags/outer", b"object bbb\ntype tag\n\nouter",
                                      b"object %s\ntype %s\n\ninner" % (oid, kind)])
                else:
                    responses.append(ref + b" refs/tags/direct")
                if ref.startswith(b"tree"):
                    responses.append(b"100644 blob def\tnote.md\0")
                run.side_effect = responses + [blob, json.dumps([[issue]]).encode(), b"[]"]
                with self.subTest(ref=ref, nested=nested), TemporaryDirectory() as folder:
                    target = Path(folder) / "text.txt"
                    with redirect_stdout(io.StringIO()) as output:
                        self.assertEqual(audit.main(["--export-text", str(target)]), 2)
                    self.assertIn("メール", output.getvalue())
                    self.assertIn("Issue 1 件", output.getvalue())
                    self.assertIn("Gitleaks 点検 未確認", output.getvalue())
                    self.assertFalse(target.exists())

    @patch.object(audit, "history")
    @patch.object(audit, "run")
    def test_empty(self, run, history):
        run.return_value = b"[[]]"
        with redirect_stdout(io.StringIO()) as output:
            self.assertEqual(audit.main([]), 0)
        self.assertIn("PR 0 件、Issue 0 件：検出なし", output.getvalue())

    @patch.object(audit, "run")
    def test_export_and_pagination(self, run):
        private = "hidden@" + "localhost"
        log = b"abc\0Author\0Committer\0message\0"
        tag = b"object abc\ntype commit\ntag v1\ntagger Tagger 0 +0000\n\nrelease"
        pr = dict(number=7, title="提案", body="変更点", pull_request={})
        issue = dict(number=8, title="質問", body=private)
        pages = {
            "issues?state=all&per_page=100": [[pr], [issue]],
            "issues/7/comments?per_page=100": [[dict(body="会話")]],
            "pulls/7/reviews?per_page=100": [[dict(body=None)], [dict(body="意見")]],
            "pulls/7/comments?per_page=100": [[dict(body="差分")], [dict(body=private)]],
            "issues/8/comments?per_page=100": [[dict(body="返答")]],
        }
        git = iter([b"false", log, b"tag def refs/tags/v1\n", tag, b""])

        def fake_run(*args):
            if args[0] == "git":
                return next(git)
            self.assertEqual(args[:4], ("gh", "api", "--paginate", "--slurp"))
            endpoint = args[4].removeprefix("repos/{owner}/{repo}/")
            return json.dumps(pages.pop(endpoint)).encode()

        run.side_effect = fake_run
        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()) as output:
            target = Path(folder) / "new" / "text.txt"
            self.assertEqual(audit.main(["--export-text", str(target)]), 1)
            exported = target.read_text(encoding="utf-8").splitlines()
        self.assertFalse(pages)
        for text in ("Author", "Committer", "message", "release", "提案", "変更点", "会話",
                     "意見", "差分", private, "質問", "返答"):
            self.assertIn(text, exported)
        self.assertIn("Tagger", "\n".join(exported))
        self.assertIn("PR#7 行コメント2", output.getvalue())
        self.assertIn("Issue#8 本文", output.getvalue())
        self.assertIn("PR 1 件、Issue 1 件：検出あり", output.getvalue())
        self.assertNotIn("hidden", output.getvalue())

    @patch.object(audit, "history")
    @patch.object(audit, "run")
    def test_failed_fetch_prevents_export(self, run, history):
        pr = dict(number=1, title="ok", body=None, pull_request={})
        responses = [json.dumps([[pr]]).encode(), b"[[]]", b"[[]]"]
        with TemporaryDirectory() as folder:
            target = Path(folder) / "text.txt"
            for index in range(4):
                run.side_effect = responses[:index] + [subprocess.CalledProcessError(1, "hidden")]
                with self.subTest(index=index), redirect_stdout(io.StringIO()) as output:
                    self.assertEqual(audit.main(["--export-text", str(target)]), 2)
                    self.assertFalse(target.exists())
                    self.assertIn("未確認", output.getvalue())
                    self.assertNotIn("hidden", output.getvalue())

    @patch.object(audit, "run")
    def test_tag_fetch_failure_prevents_export(self, run):
        run.side_effect = [b"false", b"", b"tag aaa refs/tags/v1\n",
                           subprocess.CalledProcessError(1, "git"), b"[[]]"]
        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()) as output:
            target = Path(folder) / "text.txt"
            self.assertEqual(audit.main(["--export-text", str(target)]), 2)
            self.assertFalse(target.exists())
        self.assertIn("Git 未確認", output.getvalue())

    @patch.object(audit, "run")
    def test_existing_target_stops_before_checks(self, run):
        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            target = Path(folder) / "text.txt"
            target.write_bytes(b"old")
            for path in (target, Path(folder)):
                self.assertEqual(audit.main(["--export-text", str(path)]), 2)
            self.assertEqual(target.read_bytes(), b"old")
            run.assert_not_called()

    @patch.object(audit, "history")
    @patch.object(audit, "github")
    def test_target_created_during_checks(self, github, history):
        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            target = Path(folder) / "text.txt"
            github.side_effect = lambda result: target.write_bytes(b"keep")
            self.assertEqual(audit.main(["--export-text", str(target)]), 2)
            self.assertEqual(target.read_bytes(), b"keep")
            self.assertEqual(list(Path(folder).iterdir()), [target])

    @patch.object(audit, "history")
    @patch.object(audit, "github")
    def test_export_write_failure(self, github, history):
        # 1 件目を書いた後、2 件目で UTF-8 への変換に失敗させる。
        history.side_effect = lambda result: result.texts.extend(["hidden", "\ud800"])
        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()) as output:
            target = Path(folder) / "text.txt"
            self.assertEqual(audit.main(["--export-text", str(target)]), 2)
            self.assertEqual(list(Path(folder).iterdir()), [])
        self.assertIn("書き出しに失敗", output.getvalue())
        self.assertNotIn("hidden", output.getvalue())

    @patch.object(audit, "run")
    def test_reject_repository_path(self, run):
        with TemporaryDirectory() as folder, patch.object(audit, "ROOT", Path(folder).resolve()):
            target = Path(folder) / "keep.txt"
            target.write_text("keep", encoding="utf-8")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(audit.main(["--export-text", str(target)]), 2)
            self.assertEqual(target.read_text(encoding="utf-8"), "keep")
            run.assert_not_called()

    @patch.object(audit, "run")
    def test_incomplete(self, run):
        run.side_effect = [b"true", subprocess.CalledProcessError(1, "gh")]
        with redirect_stdout(io.StringIO()) as output:
            self.assertEqual(audit.main([]), 2)
        self.assertIn("Git・PR・Issue 未確認", output.getvalue())


if __name__ == "__main__":
    unittest.main()
