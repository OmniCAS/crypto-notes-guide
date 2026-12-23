"""List the images the copied Markdown refers to (relative paths), for copying them next to the Markdown.

  python3 scripts/assets.py > playground-assets.txt      paths relative to the repository root of crypto-notes
  Copy from a full clone, e.g. on the server:  tar cf - -T list | tar xf - -C data/upstream
"""
import pathlib, posixpath, re
UP = pathlib.Path(__file__).resolve().parent.parent / "data/upstream"
seen = set()
for md in sorted(UP.rglob("*.md")):
    rel = md.parent.relative_to(UP).as_posix()
    text = md.read_text()
    for src in re.findall(r"!\[[^\]]*\]\(([^)\s]+)", text) + re.findall(r"<img[^>]*?src=\"([^\"]+)\"", text):
        if re.match(r"^[a-z]+:", src) or src.startswith("#"):
            continue
        p = posixpath.normpath(posixpath.join(rel, src))
        if p not in seen:
            seen.add(p); print(p)
