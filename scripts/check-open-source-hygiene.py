"""Read-only scan of distributable files; exit 1 on findings, 2 on scan errors.

Includes tracked files, non-ignored untracked files and ZIP members, as bytes.
--history also scans all reachable blobs and author/committer metadata.
Ignored local dependencies, captures and Git administration files are excluded.
Findings print locations and rule names only, never credential values.
"""
from __future__ import annotations

import argparse
import collections
import io
from pathlib import Path
import re
import subprocess
import sys
import zipfile


RULES = {
    "credential_prefix": re.compile(
        rb"\b(?:AKIA[0-9A-Z]{16}|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}|"
        rb"sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{20,}|"
        rb"AIza[A-Za-z0-9_-]{30,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})"
    ),
    "private_key": re.compile(rb"-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----"),
    "credential_assignment": re.compile(
        rb"(?i)[\"']?\b(?:api[_-]?key|api[_-]?secret|access[_-]?token|auth[_-]?token|token|secret|"
        rb"client[_-]?secret|private[_-]?key|password|cookie)\b[\"']?\s*[:=]\s*[\"'][^\"'\r\n]{12,}[\"']"
    ),
    "bearer_value": re.compile(rb"(?i)\bBearer\s+[A-Za-z0-9_./+~-]{16,}"),
    "connection_password": re.compile(rb"(?i)\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^\s/:]+:[^\s/@]+@"),
    "local_user_path": re.compile(rb"(?<![\w/.$])(?:/(?:Users|home)/|[A-Za-z]:\\Users\\)(?![<$~])[^\s/\\\"'`<>;|)]+"),
    "agent_home": re.compile(rb"(?:~/|\$HOME/|\$\{HOME\}/)\.hermes(?:[/\s\"'`]|$)"),
    "private_ipv4": re.compile(rb"(?<![\d.])(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?![\d.])"),
    "private_ipv6": re.compile(rb"(?i)(?<![\w:])(?:f[cd][0-9a-f]{2}|fe80):[0-9a-f:]+"),
    "private_host": re.compile(rb"(?i)(?<![\w.-])(?!env\.local\b)[a-z0-9][a-z0-9-]*\.(?:local|internal|lan)\b"),
}


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--history", action="store_true")
    args = parser.parse_args()
    root = Path(git("rev-parse", "--show-toplevel").decode().strip())
    counts: collections.Counter[str] = collections.Counter()
    units = collections.Counter()

    def scan(label: str, raw: bytes, kind: str, archives: bool = True) -> None:
        units[kind] += 1
        # UTF-16 strings in native binaries/metadata, plus the original bytes.
        views = [raw]
        if b"\x00" in raw:
            views.append(raw.replace(b"\x00", b""))
        seen = set()
        for data in views:
            for rule, pattern in RULES.items():
                for match in pattern.finditer(data):
                    line = data.count(b"\n", 0, match.start()) + 1
                    item = (rule, line, match.group())
                    if item not in seen:
                        seen.add(item)
                        counts[rule] += 1
                        print(f"FINDING {label}:{line} [{rule}] (value redacted)")
        if archives and raw.startswith(b"PK\x03\x04"):
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                for entry in archive.infolist():
                    if not entry.is_dir():
                        scan(f"{label}!{entry.filename}", archive.read(entry), "zip_members", False)

    deleted = set(git("ls-files", "-z", "--deleted").split(b"\0")) - {b""}
    units["deleted_worktree_files"] = len(deleted)
    files = sorted(set(git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split(b"\0")) - {b""} - deleted)
    for name in files:
        relative = name.decode("utf-8")
        scan(relative, (root / relative).read_bytes(), "worktree_files")
    if args.history:
        for row in git("rev-list", "--objects", "--all").splitlines():
            oid, _, name = row.partition(b" ")
            sha = oid.decode()
            if git("cat-file", "-t", sha).strip() == b"blob":
                scan(f"blob:{sha[:12]}:{name.decode('utf-8', 'replace')}", git("cat-file", "blob", sha), "history_blobs")
        for oid in git("rev-list", "--all").splitlines():
            sha = oid.decode()
            metadata = git("show", "-s", "--format=%an <%ae>%n%cn <%ce>", sha)
            scan(f"commit:{sha[:12]}", metadata, "commit_identities")
    print("SCANNED " + " ".join(f"{k}={v}" for k, v in sorted(units.items())))
    print("COUNTS " + " ".join(f"{rule}={counts[rule]}" for rule in RULES))
    print(f"RESULT findings={sum(counts.values())}")
    return 1 if counts else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, subprocess.CalledProcessError, zipfile.BadZipFile) as exc:
        print(f"SCAN ERROR: {type(exc).__name__}", file=sys.stderr)
        sys.exit(2)
