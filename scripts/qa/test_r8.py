from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from check_r8 import check_mapping


class ReleaseMappingTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.mapping = Path(folder.name) / "mapping.txt"
        self.bundle = Path(folder.name) / "app.aab"

    def test_missing_empty_or_only_member_changes(self):
        with self.assertRaises(FileNotFoundError):
            check_mapping(self.mapping)
        for data in ("", "# compiler: R8\nexample.Foo -> example.Foo:\n    int x -> a\n"):
            self.mapping.write_text(data)
            with self.assertRaises(ValueError):
                check_mapping(self.mapping)

    def test_bundle_must_include_matching_mapping(self):
        self.mapping.write_text("example.Foo -> a:\nexample.Bar -> example.Bar:\n")
        with ZipFile(self.bundle, "w") as archive:
            archive.write(self.mapping, "BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map")
        self.assertEqual(check_mapping(self.mapping, self.bundle), 1)
        self.mapping.write_text("example.Other -> b:\n")
        with self.assertRaises(ValueError):
            check_mapping(self.mapping, self.bundle)
