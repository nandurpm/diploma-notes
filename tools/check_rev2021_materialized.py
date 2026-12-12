#!/usr/bin/env python3
"""Validate all six numbered REV2021 sections and the one syllabus exception."""
import json
import re

from materialize_rev2021_subjects import POST_SEMESTER_TRAINING, ROOT

NUMBERED_SEMESTERS = [f"Semester {number}" for number in range(1, 7)]
TOOL_AND_DIE = "tool-and-die-engineering.html"
SECTION = re.compile(r'<section\b[^>]*\bdata-semester-section="([^"]+)"[^>]*>(.*?)</section>', re.S)
ARTICLE_CODE = re.compile(r'<article\b[^>]*\bdata-subject-code="([^"]+)"[^>]*\bdata-revision="2021"')


def validate_page(name: str, text: str) -> None:
    sections = SECTION.findall(text)
    expected = NUMBERED_SEMESTERS.copy()
    if name == TOOL_AND_DIE:
        # SITTTR REV2021 rules §3.1: six semesters plus 12 months of in-plant training.
        expected.append(POST_SEMESTER_TRAINING)
    if [label for label, _ in sections] != expected:
        raise ValueError(f"{name}: expected ordered section labels {expected}")
    if not all(ARTICLE_CODE.search(body) for _, body in sections):
        raise ValueError(f"{name}: a materialized section has no REV2021 courses")
    if name == TOOL_AND_DIE:
        if ARTICLE_CODE.findall(sections[-1][1]) != ["IP301"] or any(
            "IP301" in ARTICLE_CODE.findall(body) for _, body in sections[:-1]
        ):
            raise ValueError(f"{name}: IP301 must appear once in Post-semester training only")


def main() -> None:
    dataset = json.loads((ROOT / "assets/data/revision-2021-subjects.json").read_text(encoding="utf-8"))
    records = dataset.get("subjects", [])
    if dataset.get("scheme") != "REV2021" or len(records) < 2500 or len({r["department"] for r in records}) < 44:
        raise ValueError("REV2021 dataset is missing expected departments or subjects")
    training = [r["semester"] for r in records if r["code"] == "IP301" and r["department"] == "Tool & Die Engineering"]
    if training != [POST_SEMESTER_TRAINING]:
        raise ValueError("REV2021 dataset must contain one Tool & Die IP301 training record")
    pages = sorted(path for path in (ROOT / "revision-2021").glob("*.html") if path.name != "department-view.html")
    if len(pages) != 43:
        raise ValueError(f"Expected 43 REV2021 department pages, found {len(pages)}")
    for path in pages:
        validate_page(path.name, path.read_text(encoding="utf-8"))
    print(f"Validated REV2021 dataset={len(records)} pages={len(pages)} (six numbered semesters plus Tool & Die IP301 training).")


if __name__ == "__main__":
    main()
