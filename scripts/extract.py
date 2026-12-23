"""Read the clone in upstream/crypto-notes and write what the site needs:

  data/upstream.json   the commit the site describes
  data/notes.json      one entry per note: title, group, section on its index page, the index blurb, abstract, top-level files
  data/index.json      the three index pages of note 000017 as sections with their notes
  data/upstream/       a copy of every Markdown file (root README, licences, notes/<slug>/*.md); MIT or CC0 upstream

Only Markdown blobs and the tree are needed, so the partial clone from scripts/sync.sh is enough.
Python 3.8 or later, standard library only.   python3 scripts/extract.py [--src upstream/crypto-notes]
"""
import json, pathlib, re, shutil, subprocess, sys  # noqa

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(sys.argv[sys.argv.index("--src") + 1]) if "--src" in sys.argv else ROOT / "upstream/crypto-notes"
DATA = ROOT / "data"
PAGES = [("encryption", "encryption.md"), ("cryptography", "cryptography.md"), ("mathematics", "mathematics.md")]


def git(*a):
    return subprocess.run(["git", "-C", str(SRC)] + list(a), capture_output=True, text=True, check=True).stdout


def note_id(slug):
    return slug[:6]


def strip_md(s):
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)
    return re.sub(r"[*`]", "", s).strip()


def first_paragraphs(text, n=1):
    """The first n paragraphs after the title and the "By Claude." line."""
    out, para = [], []
    for line in text.splitlines()[1:]:
        if line.startswith("#"):
            if out or para:
                break
            continue
        if not line.strip():
            if para:
                out.append(" ".join(para)); para = []
                if len(out) >= n:
                    break
            continue
        para.append(line.strip())
    if para and len(out) < n:
        out.append(" ".join(para))
    return [p for p in out if p != "By Claude."][:n]


def parse_index(path, page):
    """Sections of one index page: heading, level, intro paragraphs, and for each note the block that names it."""
    lines = path.read_text().splitlines()
    title = lines[0].lstrip("# ").strip()
    intro, sections, blocks = [], [], []
    cur = None
    para = []

    def flush():
        nonlocal para
        if para:
            blocks.append((cur, "p", " ".join(para))); para = []

    for line in lines[1:]:
        m = re.match(r"^(#{2,3})\s+(.*)", line)
        if m:
            flush()
            cur = {"title": strip_md(m[2]), "level": len(m[1]), "intro": [], "notes": []}
            sections.append(cur)
        elif re.match(r"^[-*]\s", line):
            flush(); blocks.append((cur, "li", line[2:].strip()))
        elif line.startswith("  ") and blocks and blocks[-1][1] == "li" and line.strip():
            c, k, t = blocks.pop(); blocks.append((c, k, t + " " + line.strip()))
        elif not line.strip():
            flush()
        else:
            para.append(line.strip())
    flush()
    member = {}
    # a note's own block opens with its link and names it as "[000018]"; other mentions are cross-references
    for level in (0, 1, 1.5, 2):   # 1: a list item naming it; 1.5: any block naming it; 2: any link to it
        for sec, kind, text in blocks:
            ids = re.findall(r"\]\((?:\.\./)?(\d{6})-[^)]*\)", text)
            if not ids:
                if level == 0:
                    (sec["intro"] if sec else intro).append(text)
                continue
            for n in dict.fromkeys(ids):
                if n in member or (level == 0 and (ids[0] != n or f"[{n}]" not in text)) or (level == 1 and (kind != "li" or f"[{n}]" not in text)) or (level == 1.5 and f"[{n}]" not in text):
                    continue
                member[n] = {"page": page, "section": sec["title"] if sec else None, "blurb": text, "kind": kind,
                             "starter": bool(sec and re.match(r"(four|three|two|five)( notes)? to start|starting points|where to start", sec["title"].lower()))}
                if sec is not None:
                    sec["notes"].append(n)
    return {"page": page, "title": title, "intro": intro, "sections": sections}, member


def main():
    commit = git("rev-parse", "HEAD").strip()
    date = git("log", "-1", "--format=%cs").strip()
    notes_dir = SRC / "notes"
    slugs = sorted(p.name for p in notes_dir.iterdir() if p.is_dir() and re.match(r"\d{6}-", p.name))
    idx_dir = next(notes_dir.glob("000017-*"))

    # INDEX.md lists every theory note once, under the page it belongs to
    home, cur = {}, None
    for line in (idx_dir / "INDEX.md").read_text().splitlines():
        m = re.match(r"## \[.*\]\((\w+)\.md\)", line)
        if m:
            cur = m[1]
        elif cur:
            for n in re.findall(r"\]\((?:\.\./)?(\d{6})-", line):
                home.setdefault(n, cur)
    index, found = [], {}
    for page, fname in PAGES:
        info, m = parse_index(idx_dir / fname, page)
        index.append(info)
        for k, v in m.items():
            found.setdefault(k, []).append(v)
    member = {}
    for k, vs in found.items():   # prefer the block on the note's own page
        own = [v for v in vs if v["page"] == home.get(k)]
        member[k] = dict((own or vs)[0], page=home.get(k, (own or vs)[0]["page"]))
    for info in index:            # section lists keep only the notes that belong to the page
        for s in info["sections"]:
            s["notes"] = [n for n in s["notes"] if home.get(n) == info["page"]]

    # the tree: top-level entries of each note with the number of files under each
    tree = {}
    for path in git("ls-tree", "-r", "--name-only", "HEAD", "notes").splitlines():
        parts = path.split("/")
        if len(parts) < 3:
            continue
        slug, top = parts[1], parts[2]
        t = tree.setdefault(slug, {})
        e = t.setdefault(top, {"name": top, "dir": len(parts) > 3, "n": 0, "lean": 0})
        e["n"] += 1
        if path.endswith(".lean"):
            e["lean"] += 1

    notes = []
    for slug in slugs:
        nid = note_id(slug)
        readme = notes_dir / slug / "README.md"
        text = readme.read_text() if readme.exists() else ""
        head = text.splitlines()[0] if text else ""
        title = re.sub(r"^#\s*(\d{6}:\s*)?", "", head).strip()
        if nid == "000000":
            group = "readme"
        elif nid <= "000016":
            group = "applied"
        elif nid == "000017":
            group = "index"
        else:
            group = member.get(nid, {}).get("page", "other")
        entries = sorted(tree.get(slug, {}).values(), key=lambda e: (not e["dir"], e["name"].lower()))
        notes.append({
            "id": nid, "slug": slug, "title": title, "group": group,
            "section": member.get(nid, {}).get("section"), "starter": member.get(nid, {}).get("starter", False),
            "blurb": member.get(nid, {}).get("blurb"),
            "abstract": first_paragraphs(text, 2),
            "md": sorted((p.relative_to(notes_dir / slug).as_posix() for p in (notes_dir / slug).rglob("*.md")), key=lambda s: (s.count("/"), s)),
            "files": entries,
            "pdf": [e["name"] for e in entries if e["name"].endswith(".pdf")],
            "lean_files": sum(e["lean"] for e in entries),
            "file_count": sum(e["n"] for e in entries),
        })

    # a copy of the Markdown layer
    out = DATA / "upstream"     # figures copied by scripts/assets.py stay; the Markdown is replaced
    for f in list(out.rglob("*.md")) + list(out.glob("LICENSE*")):
        f.unlink()
    (out / "notes").mkdir(parents=True, exist_ok=True)
    for f in list(SRC.glob("*.md")) + list(SRC.glob("LICENSE*")):
        shutil.copy2(f, out / f.name)
    for slug in slugs:
        d = out / "notes" / slug
        for f in (notes_dir / slug).rglob("*.md"):
            target = d / f.relative_to(notes_dir / slug)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, target)

    DATA.mkdir(exist_ok=True)
    (DATA / "upstream.json").write_text(json.dumps({"repository": "anthropics/crypto-notes", "commit": commit, "date": date}, indent=1) + "\n")
    (DATA / "notes.json").write_text(json.dumps(notes, ensure_ascii=False, indent=1) + "\n")
    (DATA / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n")
    by = {}
    for n in notes:
        by[n["group"]] = by.get(n["group"], 0) + 1
    print(f"{commit[:7]} {date}: {len(notes)} folders {by}; index pages {[len(sum((s['notes'] for s in p['sections']), [])) for p in index]}")


if __name__ == "__main__":
    main()
