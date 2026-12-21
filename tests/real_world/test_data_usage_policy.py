"""Enforce the repository data-usage policy on committed real-world datasets."""

from __future__ import annotations

import json
import shutil
import subprocess
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
UCI_DIR = REPO_ROOT / "data" / "real_world"
OLIST_DIR = REPO_ROOT / "data" / "real_world" / "olist"
POLICY_PATH = REPO_ROOT / "docs" / "data-usage-policy.md"
NOTICES_PATH = REPO_ROOT / "THIRD_PARTY_DATA_NOTICES.md"
SOURCES_PATH = REPO_ROOT / "docs" / "data-sources.md"
MANIFEST_PATH = REPO_ROOT / "reports" / "real-world-data" / "raw_data_manifest.json"
OLIST_MANIFEST_PATH = REPO_ROOT / "reports" / "real-world-data" / "olist_raw_data_manifest.json"

REQUIRED_METADATA = {
    "source",
    "source_url",
    "source_license",
    "downloaded_at",
    "data_period",
    "is_synthetic",
    "is_derived",
    "transformation_version",
    "field_provenance",
    "assumptions",
    "limitations",
}
FORBIDDEN_PII_KEYS = {
    "customerid",
    "customer_id",
    "customer_unique_id",
    "customer_zip_code_prefix",
    "customer_city",
    "zip_code_prefix",
    "city",
}
EXPECTED_FLAGS = {
    "observed_data_subset": (False, False),
    "derived_data": (False, True),
    "operational_simulation": (True, True),
    "controlled_infeasible": (True, True),
}
ALLOWED_PROVENANCE_KEYS = {"observed", "derived", "simulated", "assumed"}


def _canonical_datasets() -> list[tuple[Path, str]]:
    datasets: list[tuple[Path, str]] = []
    datasets.extend((path, "CC BY 4.0") for path in sorted(UCI_DIR.glob("*.json")))
    datasets.extend((path, "CC BY-NC-SA 4.0") for path in sorted(OLIST_DIR.glob("*.json")))
    return datasets


def _assert_no_pii_keys(testcase: unittest.TestCase, value: object, path: str) -> None:
    if isinstance(value, dict):
        for key, item in value.items():
            testcase.assertNotIn(key.lower(), FORBIDDEN_PII_KEYS, f"PII key {key!r} at {path}")
            _assert_no_pii_keys(testcase, item, f"{path}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            _assert_no_pii_keys(testcase, item, f"{path}[{index}]")


class DataUsagePolicyTests(unittest.TestCase):
    def test_real_world_datasets_have_complete_provenance_and_correct_license(self) -> None:
        datasets = _canonical_datasets()
        self.assertEqual(len(datasets), 8)
        for path, expected_license in datasets:
            with self.subTest(dataset=path.name):
                data = json.loads(path.read_text(encoding="utf-8"))
                metadata = data["metadata"]
                self.assertTrue(REQUIRED_METADATA.issubset(metadata.keys()))
                self.assertIn(expected_license, metadata["source_license"])
                self.assertEqual(metadata["transformation_version"], "1.0.0")
                self.assertTrue(metadata["assumptions"])
                self.assertTrue(metadata["limitations"])
                scenario = metadata["scenario_type"]
                self.assertIn(scenario, EXPECTED_FLAGS)
                self.assertEqual(
                    (metadata["is_synthetic"], metadata["is_derived"]),
                    EXPECTED_FLAGS[scenario],
                )
                provenance = metadata["field_provenance"]
                self.assertTrue(set(provenance.keys()).issubset(ALLOWED_PROVENANCE_KEYS))
                self.assertTrue(provenance.get("observed"))

    def test_real_world_datasets_contain_no_customer_pii_or_raw_files(self) -> None:
        for path, _expected_license in _canonical_datasets():
            with self.subTest(dataset=path.name):
                data = json.loads(path.read_text(encoding="utf-8"))
                _assert_no_pii_keys(self, data, path.name)
        for directory in (UCI_DIR, OLIST_DIR):
            suffixes = {p.suffix for p in directory.iterdir() if p.is_file()}
            self.assertTrue(suffixes.issubset({".json", ".md"}))

    def test_usage_policy_and_third_party_notices_contain_required_attribution(self) -> None:
        policy = POLICY_PATH.read_text(encoding="utf-8")
        notices = NOTICES_PATH.read_text(encoding="utf-8")
        sources = SOURCES_PATH.read_text(encoding="utf-8")
        for text in (policy, notices, sources):
            self.assertIn("CC BY 4.0", text)
            self.assertIn("CC BY-NC-SA 4.0", text)
        self.assertIn("10.24432/C5BW33", policy)
        self.assertIn("olistbr/brazilian-ecommerce", policy)
        self.assertIn("THIRD_PARTY_DATA_NOTICES.md", policy)
        self.assertIn("docs/data-usage-policy.md", notices)
        self.assertIn("10.24432/C5BW33", notices)
        self.assertIn("https://creativecommons.org/licenses/by/4.0/", notices)
        self.assertIn("https://creativecommons.org/licenses/by-nc-sa/4.0/", notices)
        self.assertIn("Modifications made by LogiMind", notices)
        self.assertIn("not imply endorsement", notices)
        for manifest_path in (MANIFEST_PATH, OLIST_MANIFEST_PATH):
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertIn("attribution", manifest)
            self.assertTrue(manifest["attribution"])

    def test_raw_directories_are_gitignored_and_untracked(self) -> None:
        gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
        self.assertIn("data/raw/*", gitignore)
        git = shutil.which("git")
        if git is None:
            self.skipTest("git executable not available")
        result = subprocess.run(
            [git, "ls-files", "data/raw"],
            cwd=REPO_ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.stdout.strip(), "")


if __name__ == "__main__":
    unittest.main()
