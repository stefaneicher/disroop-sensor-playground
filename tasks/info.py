"""Orientation: which docs exist, where does the project stand."""
from __future__ import annotations

from invoke import task

from ._lib import REPO_URL, ROOT, open_browser, say, sh


def doc_titles(docs_dir=ROOT / "docs") -> list[tuple[str, str]]:
    """(relative path, first heading) of README and docs/*.md."""
    files = [ROOT / "README.md", *sorted(docs_dir.glob("*.md")), ROOT / "tasks" / "README.md"]
    result = []
    for f in files:
        if f.exists():
            heading = next((line.lstrip("# ").strip() for line in f.read_text(encoding="utf-8").splitlines()
                            if line.startswith("#")), "")
            result.append((str(f.relative_to(ROOT)), heading))
    return result


def open_tasks(text: str) -> list[tuple[str, int]]:
    """(section, number of open tasks) from TODO.md."""
    result: list[tuple[str, int]] = []
    for line in text.splitlines():
        if line.startswith("### "):
            result.append((line[4:].split(" (")[0].strip(), 0))
        elif result and line.startswith(("- [ ]", "- [~]")):
            result[-1] = (result[-1][0], result[-1][1] + 1)
    return [row for row in result if row[1]]


@task(help={"web": "README auf GitHub im Browser öffnen"})
def docs(c, web=False):
    """Listet die Dokumentation – mit --web öffnet sie auf GitHub."""
    if web:
        open_browser(c, f"{REPO_URL}#readme")
        return
    for path, heading in doc_titles():
        say(f"📄 {path:<28} {heading}")
    say(f"\nOnline: {REPO_URL}")


@task
def status(c):
    """Projektstand: letzte Commits, offene Aufgaben aus TODO.md, Git-Änderungen."""
    sh(c, "git --no-pager log --oneline -5", pty=False)
    say("\nOffene Aufgaben (TODO.md):")
    for section, count in open_tasks((ROOT / "TODO.md").read_text(encoding="utf-8")):
        say(f"  {count:>3}  {section}")
    say("")
    sh(c, "git status --short", pty=False)
