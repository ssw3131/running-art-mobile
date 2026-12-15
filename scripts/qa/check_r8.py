"""Check release obfuscation evidence. Only Play can report its DEX score."""
import argparse
from pathlib import Path
import re
from zipfile import ZipFile


def check_mapping(mapping, bundle=None):
    renamed = 0
    with mapping.open(encoding="utf-8") as lines:
        for line in lines:
            match = re.fullmatch(r"(\S+) -> (\S+):\s*", line)
            if match and match[1] != match[2]:
                renamed += 1
    if not renamed:
        raise ValueError("No renamed classes in the R8 mapping")
    if bundle:
        with ZipFile(bundle) as archive:
            embedded = archive.read("BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map")
            if embedded != mapping.read_bytes():
                raise ValueError("Bundle and local R8 mapping differ")
    return renamed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mapping", type=Path)
    parser.add_argument("--bundle", type=Path)
    args = parser.parse_args()
    print("R8 renamed class entries:", check_mapping(args.mapping, args.bundle))
