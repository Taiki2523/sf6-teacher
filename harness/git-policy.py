"""Verify local development changes and the GitHub default branch policy."""
import json
import re
import subprocess
import sys
from urllib.parse import quote


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def api(path):
    return json.loads(output("gh", "api", "--hostname", "github.com", path))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def ruleset_protects(repo, branch):
    for rule in api(f"{repo}/rules/branches/{branch}"):
        if rule["type"] != "pull_request":
            continue
        detail = api(f"{repo}/rulesets/{int(rule['ruleset_id'])}")
        if detail["enforcement"] == "active" and detail.get("bypass_actors") == []:
            return True
    return False


def protected(repo, branch):
    try:
        if ruleset_protects(repo, branch):
            return True
    except subprocess.CalledProcessError:
        pass
    policy = api(f"{repo}/branches/{branch}/protection")
    reviews = policy.get("required_pull_request_reviews")
    if reviews is None:
        return False
    bypass = reviews.get("bypass_pull_request_allowances", {})
    return (policy.get("enforce_admins", {}).get("enabled") is True
            and not any(bypass.values()))


def verify_changes(branch, base, head):
    types = r"(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)"
    require(re.fullmatch(types + r"/[a-z0-9]+(?:[.-][a-z0-9]+)*", branch), "作業ブランチ名は type/topic 形式です")
    output("git", "merge-base", base, head)
    for commit in output("git", "rev-list", base + ".." + head).splitlines():
        subject = output("git", "show", "-s", "--format=%s", commit)
        require(re.fullmatch(types + r"(?:\([^()\n]+\))?!?: \S.*", subject),
                f"コミット {commit[:12]} の件名を type: summary 形式にしてください")


def verify(mode):
    origin = output("git", "remote", "get-url", "origin").removesuffix(".git")
    match = re.fullmatch(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+)", origin)
    require(match, "origin に GitHub リポジトリが必要です")
    repo = "repos/" + match[1]
    try:
        repository = api(repo)
    except subprocess.CalledProcessError as error:
        raise ValueError(f"GitHub リポジトリ情報を取得できません: {repo}") from error
    if mode == "protection":
        visibility = repository["visibility"]
        require(visibility in ("public", "private", "internal"), "GitHub リポジトリの公開範囲を確認できません")
        if visibility != "public":
            return
    default = repository["default_branch"]
    branch_path = quote(default, safe="")
    if mode == "protection":
        try:
            has_protection = protected(repo, branch_path)
        except subprocess.CalledProcessError as error:
            raise ValueError(f"公開リポジトリのブランチ保護を取得できません: {repo} / {default}") from error
        require(has_protection, "例外なしの PR 必須設定を確認してください (harness/github-protection.md)")
        return
    branch = output("git", "symbolic-ref", "--short", "HEAD")
    base = api(f"{repo}/branches/{branch_path}")["commit"]["sha"]
    if branch == default:
        require(output("git", "rev-parse", "HEAD") == base and not output("git", "status", "--porcelain"),
                "既定ブランチ上のローカル変更は作業ブランチに移してください")
        return
    verify_changes(branch, base, "HEAD")


if __name__ == "__main__":
    try:
        args = sys.argv[1:]
        if len(args) == 4 and args[0] == "pr":
            _, branch, base, head = args
            require(all(re.fullmatch(r"[0-9a-f]{40}", sha) for sha in (base, head)),
                    "PR の base と head には完全なコミット SHA が必要です")
            verify_changes(branch, base, head)
        elif args in (["changes"], ["protection"]):
            verify(args[0])
        else:
            sys.exit("Usage: git-policy.py changes|protection|pr BRANCH BASE_SHA HEAD_SHA")
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
