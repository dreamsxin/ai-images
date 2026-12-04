"""Organize top-level images by SHA-1 and remove .crdownload files."""

import argparse
import hashlib
import sys
from pathlib import Path


IMAGE_EXTENSIONS = {
    ".apng", ".avif", ".bmp", ".gif", ".heic", ".heif", ".ico",
    ".jpeg", ".jpg", ".jxl", ".png", ".svg", ".tif", ".tiff", ".webp",
}


def sha1_digest(path: Path) -> str:
    digest = hashlib.sha1()
    with path.open("rb") as image:
        for block in iter(lambda: image.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dry-run", action="store_true", help="Show planned moves and deletions only."
    )
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    failed = False

    for source in sorted(root.iterdir()):
        partial_download = source.name.lower().endswith(".crdownload")
        if not partial_download and source.suffix.lower() not in IMAGE_EXTENSIONS:
            continue
        if source.is_symlink() or not source.is_file():
            continue

        try:
            if partial_download:
                if args.dry_run:
                    print(f"Would delete {source.name}")
                else:
                    try:
                        source.unlink()
                    except FileNotFoundError:
                        continue  # The browser may have finished and renamed the file.
                    print(f"Deleted {source.name}")
                continue

            digest = sha1_digest(source)
            directory = root / digest[:4]
            destination = directory / f"{digest}{source.suffix}"
            if directory.resolve() != directory or (
                directory.exists() and not directory.is_dir()
            ):
                raise OSError(f"Invalid destination directory: {directory.name}")
            if not args.dry_run:
                directory.mkdir(exist_ok=True)
                source.replace(destination)
        except OSError as error:
            print(f"Error processing {source.name}: {error}", file=sys.stderr)
            failed = True
        else:
            action = "Would move" if args.dry_run else "Moved"
            print(f"{action} {source.name} -> {destination.relative_to(root)}")

    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
