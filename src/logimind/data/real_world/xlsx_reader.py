"""Minimal streaming XLSX reader using only the Python standard library.

This module is intentionally limited to the simple worksheet layout needed for
the UCI Online Retail workbook: shared strings, inline strings, numeric cells,
and plain cell references (for example ``A1``). It avoids adding a heavy
spreadsheet dependency to the repository.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Iterator
from pathlib import Path

MAIN_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
CELL_REF_RE = re.compile(r"^([A-Z]+)(\d+)$")


def _column_index(letters: str) -> int:
    index = 0
    for char in letters:
        index = index * 26 + (ord(char) - ord("A") + 1)
    return index - 1


def _read_shared_strings(archive: zipfile.ZipFile) -> list[str]:
    try:
        stream = archive.open("xl/sharedStrings.xml")
    except KeyError:
        return []
    strings: list[str] = []
    with stream:
        for _, element in ET.iterparse(stream, events=("end",)):
            if element.tag != MAIN_NS + "si":
                continue
            text = "".join(node.text or "" for node in element.iter(MAIN_NS + "t"))
            strings.append(text)
            element.clear()
    return strings


def read_xlsx_rows(path: Path, sheet_xml: str = "xl/worksheets/sheet1.xml") -> Iterator[list[str | None]]:
    """Yield rows from the first worksheet as lists of string-or-None cells."""
    with zipfile.ZipFile(path) as archive:
        shared_strings = _read_shared_strings(archive)
        with archive.open(sheet_xml) as stream:
            for _, element in ET.iterparse(stream, events=("end",)):
                if element.tag != MAIN_NS + "row":
                    continue
                row: dict[int, str | None] = {}
                for cell in element.findall(MAIN_NS + "c"):
                    ref = cell.get("r") or ""
                    match = CELL_REF_RE.match(ref)
                    if match is None:
                        continue
                    col_index = _column_index(match.group(1))
                    cell_type = cell.get("t")
                    value_node = cell.find(MAIN_NS + "v")
                    inline_node = cell.find(MAIN_NS + "is")
                    if cell_type == "s" and value_node is not None and value_node.text is not None:
                        idx = int(value_node.text)
                        value: str | None = shared_strings[idx] if 0 <= idx < len(shared_strings) else None
                    elif cell_type == "inlineStr" and inline_node is not None:
                        value = "".join(node.text or "" for node in inline_node.iter(MAIN_NS + "t"))
                    elif value_node is not None:
                        value = value_node.text
                    else:
                        value = None
                    row[col_index] = value
                width = max(row) + 1 if row else 0
                yield [row.get(index) for index in range(width)]
                element.clear()


def read_xlsx_dicts(path: Path) -> Iterator[dict[str, str | None]]:
    """Yield rows keyed by the first-row header names."""
    rows = read_xlsx_rows(path)
    try:
        header = next(rows)
    except StopIteration:
        return
    headers = [str(name).strip() if name is not None else "" for name in header]
    for values in rows:
        record: dict[str, str | None] = {}
        for index, name in enumerate(headers):
            if name:
                record[name] = values[index] if index < len(values) else None
        yield record
