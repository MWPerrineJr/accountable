"""Where code may live ("How the code is laid out" in docs/spec.md), so it can't slip unnoticed.

Each business area has its own folder with its own `tables.py`. What any area needs is at the
top level, and never imports an area.
"""

import ast
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1] / "backend"
# These put the app together, so they know every area.
MAY_IMPORT_AREAS = {"main.py", "seed.py", "migrations/env.py"}


def find_areas(package: Path) -> set[str]:
    """Each area's folder, found by its tables, so a later area is held to the rules too."""
    return {path.parent.name for path in package.glob("*/tables.py")}


def imported_names(source: str) -> set[str]:
    """Every module a file imports, with its names: `from backend import crm` is `backend.crm`."""
    names: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            names |= {alias.name for alias in node.names}
        elif isinstance(node, ast.ImportFrom):
            assert node.level == 0, "Import from `backend`, so this test can follow it."
            names |= {f"{node.module}.{alias.name}" for alias in node.names}
    return names


def wrong_imports(package: Path) -> list[str]:
    """Each import of an area by a file that's outside it and doesn't put the app together."""
    areas = find_areas(package)
    found = []
    for path in sorted(package.rglob("*.py")):
        file = path.relative_to(package)
        if file.as_posix() in MAY_IMPORT_AREAS:
            continue
        imported = {name.split(".")[1] for name in imported_names(path.read_text()) if "." in name}
        found += [
            f"{file.as_posix()} imports {area}" for area in areas & imported - {file.parts[0]}
        ]
    return sorted(found)


def test_only_the_files_that_put_the_app_together_import_an_area() -> None:
    assert find_areas(BACKEND) == {"crm"}
    assert wrong_imports(BACKEND) == []


def test_the_files_that_may_import_an_area_exist_and_do() -> None:
    for file in MAY_IMPORT_AREAS:
        assert any(
            n.startswith("backend.crm") for n in imported_names((BACKEND / file).read_text())
        )


@pytest.mark.parametrize(
    "line",
    [
        "import backend.crm.tables",
        "from backend import crm",
        "from backend import (\n    db,\n    crm,\n)",
        "from backend.crm import deals as deal_rules",
        "def late():\n    from backend.crm.tables import deals",
    ],
)
@pytest.mark.parametrize("file", ["edits.py", "products/products.py"])
def test_a_wrong_import_is_found(tmp_path, file, line) -> None:
    for area in ("crm", "products"):
        (tmp_path / area).mkdir()
        (tmp_path / area / "tables.py").write_text("from backend.tables import metadata\n")
    assert wrong_imports(tmp_path) == []
    (tmp_path / file).write_text(line)
    assert wrong_imports(tmp_path) == [f"{file} imports crm"]
