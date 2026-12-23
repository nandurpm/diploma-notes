# Purpose: Build public site - Descriptive comment added for clarity
#!/usr/bin/env python3
"""Build the public-only POLY PMNA deployment artifact from tracked files."""
from __future__ import annotations

import argparse
import html
import re
import shutil
import subprocess
import sys
from pathlib import Path

# Resolve sibling helpers for CLI execution and importlib-loaded build callers.
TOOLS_DIR = Path(__file__).resolve().parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

# Root directory of the project
ROOT = Path(__file__).resolve().parents[1]

# Directories that should not be included in the public build
EXCLUDED_ROOTS = {
    ".git", ".github", "android", "android-app", "docs", "reports", "supabase",
    "tools", "tests", "workers", "node_modules", "_site", "previews",
}

# File extensions considered source code and excluded by default
SOURCE_SUFFIXES = {
    ".py", ".pyc", ".cjs", ".mjs", ".ts", ".tsx", ".sql", ".yml",
    ".yaml", ".md", ".lock", ".toml", ".patch",
}

# Specific files that must be copied even if they match excluded patterns
EXPLICIT = {
    "CNAME", "_headers", "_redirects", "robots.txt", "sitemap.xml",
    "build-info.json", "site.webmanifest",
}

# These synchronized JSON catalogues are public runtime data, not internal docs.
PUBLIC_PDF_CATALOGUES = {
    "docs/pdf-archive/manifests/archive-index.json",
    "docs/pdf-archive/manifests/notes-2021.json",
    "docs/pdf-archive/manifests/notes-2026.json",
}

# GitHub Pages upload must include the well-known Android association and
# .nojekyll, but no other dotfiles. Fail closed for any new hidden output.
PUBLIC_HIDDEN_FILES = {".well-known/assetlinks.json", ".nojekyll"}

# Critical files that must exist for a successful deployment
REQUIRED = {
    "index.html", "revision-2026.html", "revision-2021.html", "ask-poly.html",
    "daily-quiz.html", "tools.html", "privacy.html", "sitemap.xml",
    "build-info.json", "site.webmanifest",
}

REQUIRED.update(PUBLIC_PDF_CATALOGUES)
REQUIRED.add(".well-known/assetlinks.json")

INDEPENDENCE_CSS_TAG = '<link rel="stylesheet" href="/assets/css/independence-day-theme.css?v=annual-tricolour-circuit-2">'
INDEPENDENCE_JS_TAG = '<script defer src="/assets/js/independence-day-theme.js?v=annual-tricolour-circuit-2"></script>'
PRE_ONAM_CSS_TAG = '<link rel="stylesheet" href="/assets/css/pre-onam-theme.css?v=20260819-pre-onam-perf3">'
PRE_ONAM_JS_TAG = '<script defer src="/assets/js/pre-onam-theme.js?v=20260819-pre-onam-perf3"></script>'
LEARNING_SPRINT_CSS_TAG = '<link rel="stylesheet" href="/assets/css/learning-sprint-theme.css?v=20260827-learning-sprint-v2">'
LEARNING_SPRINT_JS_TAG = '<script defer src="/assets/js/learning-sprint-theme.js?v=20260827-learning-sprint-v2"></script>'
NEW_YEAR_CSS_TAG = '<link rel="stylesheet" href="/assets/css/new-year-theme.css?v=20260819-new-year-v1">'
NEW_YEAR_JS_TAG = '<script defer src="/assets/js/new-year-theme.js?v=20260819-new-year-v1"></script>'


def inject_independence_assets(relative: str, content: str) -> str:
    """Load the centralized annual theme on every public HTML page.

    Cloudflare Pages may serve this repository as a static artifact without
    executing the source-level Functions middleware. Build-time injection keeps
    the same client-side date controller available in that deployment mode.
    """
    if Path(relative).suffix.lower() != ".html":
        return content
    if "independence-day-theme.css" in content or "independence-day-theme.js" in content:
        return content
    marker = "</head>"
    if marker not in content:
        return content
    tags = f"    {INDEPENDENCE_CSS_TAG}\n    {INDEPENDENCE_JS_TAG}\n"
    return content.replace(marker, tags + marker, 1)


def inject_pre_onam_assets(relative: str, content: str) -> str:
    """Load the date-driven pre-Onam controller in the public artifact."""
    if Path(relative).suffix.lower() != ".html" or "pre-onam-theme.js" in content:
        return content
    marker = "</head>"
    if marker not in content:
        return content
    tags = f"    {PRE_ONAM_CSS_TAG}\n    {PRE_ONAM_JS_TAG}\n"
    return content.replace(marker, tags + marker, 1)


def inject_learning_sprint_assets(relative: str, content: str) -> str:
    """Load the recurring IST 10th-day Learning Sprint theme."""
    if Path(relative).suffix.lower() != ".html" or "learning-sprint-theme.js" in content:
        return content
    marker = "</head>"
    if marker not in content:
        return content
    tags = f"    {LEARNING_SPRINT_CSS_TAG}\n    {LEARNING_SPRINT_JS_TAG}\n"
    return content.replace(marker, tags + marker, 1)


def inject_new_year_assets(relative: str, content: str) -> str:
    """Load the date-driven New Year controller in the public artifact."""
    if Path(relative).suffix.lower() != ".html" or "new-year-theme.js" in content:
        return content
    marker = "</head>"
    if marker not in content:
        return content
    tags = f"    {NEW_YEAR_CSS_TAG}\n    {NEW_YEAR_JS_TAG}\n"
    return content.replace(marker, tags + marker, 1)



def normalize_generated_revision_label(relative: str, content: str) -> str:
    """Repair legacy TITLE_VAL substitutions that also replaced REV_TITLE_VAL.

    Restrict migration to the known generated lesson template and its owning
    curriculum folder; never infer a revision from the shared subject code.
    """
    if relative.startswith("revision-2026-content/lessons/"):
        revision = "2026"
    elif relative.startswith("lessons/"):
        revision = "2021"
    else:
        return content
    match = re.search(r"<title>[^<]*Kerala Polytechnic (REV_[^<]+?) Study Hub</title>", content)
    if not match:
        return content
    label = match.group(1)
    return content.replace(label, f"Revision {revision}").replace(html.unescape(label), f"Revision {revision}")


def inject_public_runtime_assets(relative: str, content: str) -> str:
    # Standalone previews own their theme state machines and must not receive
    # autonomous production seasonal controllers during the public build.
    if relative.startswith("previews/"):
        return content
    content = normalize_generated_revision_label(relative, content)
    content = re.sub(r"<meta\b[^>]*>", lambda match: match[0].replace("\uf0b7", "").replace("&#61623;", ""), content, flags=re.I)
    # Strip old eager imports, including ones already embedded in source pages.
    themes = r"(?:independence-day|learning-sprint|pre-onam|new-year)-theme"
    content = re.sub(r'<link\b[^>]*href=["\'][^"\']*/' + themes + r'\.css[^"\']*["\'][^>]*>', '', content, flags=re.I)
    content = re.sub(r'<script\b[^>]*src=["\'][^"\']*/' + themes + r'\.js[^"\']*["\'][^>]*>\s*</script>', '', content, flags=re.I)
    tag = '<script defer src="/assets/js/seasonal-theme-loader.js?v=20260924"></script>\n'
    return content.replace('</head>', tag + '</head>', 1)



# Retrieves a list of all files currently tracked by Git
def tracked_files() -> list[str]:
    output = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    return [value for value in output.decode().split("\0") if value]


# Determines if a file should be copied to the public build directory
def should_copy(relative: str) -> bool:
    path = Path(relative)
    if not path.parts:
        return False
    if relative in PUBLIC_PDF_CATALOGUES:
        return True
    # Dotfiles are excluded unless intentionally public and allowlisted.
    if any(part.startswith(".") for part in path.parts):
        return relative in PUBLIC_HIDDEN_FILES
    if path.parts[0] in EXCLUDED_ROOTS:
        return False
    # Skip source files unless explicitly required
    if path.suffix.lower() in SOURCE_SUFFIXES and relative not in EXPLICIT:
        return False
    return True


def build(target: Path, optimize: bool) -> None:
    target = target.resolve()
    if target == ROOT or ROOT in target.parents and target.name not in {"_site", "_site_test", "public-build"}:
        raise ValueError(f"Refusing unsafe target directory: {target}")
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    copied = 0
    for relative in tracked_files():
        if not should_copy(relative):
            continue
        source = ROOT / relative
        if not source.is_file():
            continue
        destination = target / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        if source.suffix.lower() == ".html":
            html = source.read_text(encoding="utf-8")
            from externalize_public_scripts import externalize_scripts
            html = inject_public_runtime_assets(relative, html)
            destination.write_text(externalize_scripts(html, target), encoding="utf-8")
        else:
            shutil.copy2(source, destination)
        copied += 1
    from restore_archived_pdfs import restore
    copied += restore(ROOT, target, should_copy)
    for relative in EXPLICIT:
        source = ROOT / relative
        if source.is_file():
            destination = target / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
    (target / ".nojekyll").write_text("", encoding="utf-8")
    missing = sorted(relative for relative in REQUIRED if not (target / relative).is_file())
    if missing:
        raise FileNotFoundError("Missing deployment files: " + ", ".join(missing))
    if optimize:
        subprocess.check_call(
            ["python", str(ROOT / "tools/optimize_public_build.py"), "--root", str(target)],
            cwd=ROOT,
        )
    hidden = {p.relative_to(target).as_posix() for p in target.rglob("*")
              if p.is_file() and any(part.startswith(".") for part in p.relative_to(target).parts)}
    if hidden != PUBLIC_HIDDEN_FILES:
        raise ValueError(f"Unexpected public hidden files: {sorted(hidden ^ PUBLIC_HIDDEN_FILES)}")
    print(f"Prepared {copied} tracked public files in {target} (optimize={optimize}).")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", type=Path, default=ROOT / "_site")
    parser.add_argument("--no-optimize", action="store_true")
    args = parser.parse_args()
    build(args.target, optimize=not args.no_optimize)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
