#!/usr/bin/env python3
"""Render public/index.html from template.html + content.json, and a page for each film (public/<slug>.html, served at
/<slug>): the same site with that film open, so a link to a film previews as that film.

Edit content.json (add a film, reorder, change credits), then run:  python3 build.py
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent
SITE = "https://charliepainterdp.vercel.app"   # the address search and link previews are pointed at
content = json.loads((ROOT / "content.json").read_text())
esc = html.escape

LABELS = {"narrative": "Narrative", "commercial": "Commercial"}
KINDS = {"Short": "Short film", "Feature": "Feature film"}
FILMS = {f["slug"]: f for g in ("narrative", "commercial") for f in content[g]}
# work that isn't out yet: a frame and a name, shown as coming soon, with no page of its own
SOON = {s["slug"]: {**s, "kind": "Coming soon", "stills": [s["still"]]} for s in content.get("soon", [])}
GROUP = {f["slug"]: g for g in ("narrative", "commercial") for f in content[g]}   # which half of the work a film is in
GROUP.update({s["slug"]: s["group"] for s in SOON.values()})
WORK = {**FILMS, **SOON}
# the four films shown for each half, in the grid's order (the rest are in the CV, and keep their own pages)
FEATURED = {g: [WORK[s] for s in content["featured"][g]] for g in ("narrative", "commercial")}
PICKS = {s["slug"]: s["stills"] for s in content["showcase"]}   # the stills chosen for each film on the first screen
# the first screen plays the same four, in an order of its own where content.json gives one (reel)
ORDER = content.get("reel", content["featured"])
assert all(sorted(ORDER[g]) == sorted(content["featured"][g]) for g in ("narrative", "commercial")), "reel and featured must be the same films"
REEL = [{"slug": s, "stills": PICKS[s]} for g in ("narrative", "commercial") for s in ORDER[g]]


def title_of(f):
    return f["title"] + (f" ‘{f['subtitle']}’" if f.get("subtitle") else "")


def credit_line(f):
    return " / ".join(x for x in (f.get("director"), f.get("production")) if x)


def jpeg_size(name):
    """A still's width and height, from its JPEG frame header — so the page can hold its space before it loads."""
    data = (ROOT / "public" / "media" / "stills" / f"{name}.jpg").read_bytes()
    i = 2
    while i + 9 < len(data):
        marker, size = data[i + 1], int.from_bytes(data[i + 2:i + 4], "big")
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return [int.from_bytes(data[i + 7:i + 9], "big"), int.from_bytes(data[i + 5:i + 7], "big")]
        i += 2 + size
    raise ValueError(f"no frame header in {name}.jpg")


def srcset(name):
    """A still at both its sizes: 1200 wide (media/mid) and as it is (up to 2400 wide)."""
    return f"/media/mid/{name}.jpg 1200w, /media/stills/{name}.jpg {jpeg_size(name)[0]}w"


def shape(name):
    """A still's shape: its width over its height."""
    w, h = jpeg_size(name)
    return f"{w / h:.4f}"


def projects():
    """Every project in page order (narrative first) — the data the project view is built from."""
    return [{"slug": f["slug"], "group": group, "title": title_of(f), "name": f["title"], "kind": f["kind"], "note": f.get("note", ""),
             "accolade": f.get("accolade", ""), "director": f.get("director", ""), "production": f.get("production", ""),
             "video": f.get("video"), "stills": f["stills"], "dims": [jpeg_size(s) for s in f["stills"]]}
            for group in ("narrative", "commercial") for f in content[group]]


TILE_SIZES = "(max-width: 760px) calc(100vw - 32px), 50vw"


def film_tile(f, eager):
    """A frame per film: its one best still, and under it, always there, its title and what it won (or failing that who
    made it). Work that isn't out yet has its frame and its name, and says it's coming soon; it opens nothing. (A film
    can name a different frame for the grid than the one it opens on: tile)"""
    s = f.get("tile") or f["stills"][0]
    pic = (f'<img src="/media/stills/{s}.jpg" srcset="{srcset(s)}" sizes="{TILE_SIZES}" alt="" loading="{"eager" if eager else "lazy"}" '
           f'decoding="async" draggable="false" />')
    if f["slug"] in SOON:
        return f'''        <article class="tile is-soon" data-still="{s}">
          <div class="tile-pic">{pic}</div>
          <div class="tile-cap"><h3 class="tile-title">{esc(f["title"])}</h3><p class="tile-credit">Coming soon</p></div>
        </article>'''
    under = f.get("accolade") or credit_line(f) or KINDS.get(f["kind"], f["kind"])
    return f'''        <article class="tile" data-slug="{f["slug"]}" data-still="{s}">
          <div class="tile-pic">{pic}<span class="tile-view label" aria-hidden="true">View film ↗&#xFE0E;</span></div>
          <div class="tile-cap"><h3 class="tile-title"><a href="/{f["slug"]}">{esc(title_of(f))}</a></h3><p class="tile-credit">{esc(under)}</p></div>
        </article>'''


def group_section(group, first):
    films = FEATURED[group]
    tiles = "\n".join(film_tile(f, first and i < 2) for i, f in enumerate(films))
    return f'''      <section class="group" data-group="{group}" aria-label="{LABELS[group]}"{"" if first else " hidden"}>
        <div class="grid">
{tiles}
        </div>
      </section>'''


def screen():
    """The first screen's stills, the ones chosen for each of the four films, one after another, each at its own shape
    (--a, its width over its height: styles.css fits it into the room there is); each knows its half of the work, so
    the switch can change the reel (narrative to start with). Work that's coming soon carries its name, as it has no
    page to look it up from"""
    shots = []
    for show in REEL:
        f = WORK[show["slug"]]
        soon = f' data-soon data-name="{esc(f["title"])}"' if show["slug"] in SOON else ""
        for s in show["stills"]:
            first = not shots
            on = ' class="is-on"' if first else ""
            # only the first loads with the page; main.js gives the rest their source as they're coming up
            src = (f'src="/media/stills/{s}.jpg" srcset="{srcset(s)}" loading="eager"' if first
                   else f'data-src="/media/stills/{s}.jpg" data-srcset="{srcset(s)}"')
            shots.append(f'<img {src} sizes="100vw" alt="" data-slug="{show["slug"]}" data-group="{GROUP[show["slug"]]}"{soon} '
                         f'decoding="async" draggable="false"{on} style="--a: {shape(s)}" />')
    return "\n          ".join(shots)


def ticker():
    """Which film you're looking at: a segment for each that fills while its stills play (its name is there for screen
    readers). Only the reel that's showing has its dashes out (narrative to start with)"""
    current = ' aria-current="true"'
    start = GROUP[REEL[0]["slug"]]
    return "".join(
        f'<li{"" if GROUP[show["slug"]] == start else " hidden"}><button class="tick" data-slug="{show["slug"]}" data-group="{GROUP[show["slug"]]}"{current if i == 0 else ""}>'
        f'<span class="seg"><i></i></span><span class="tick-name">{esc(WORK[show["slug"]]["title"])}</span></button></li>'
        for i, show in enumerate(REEL)
    )


def press():
    return "\n".join(
        f'''      <a class="press-item" href="{esc(a["url"])}" target="_blank" rel="noopener">
        <span class="press-title" data-split>{esc(a["title"])}</span>
        <span class="press-stand">{esc(a["standfirst"])}</span>
        <span class="press-read label">Read in {esc(a["outlet"])} <span class="fly" aria-hidden="true"><i>↗&#xFE0E;</i></span></span>
      </a>'''
        for a in content["press"]
    )


def film_of(title):
    """The film a line of the CV is, where it's one of the four shown for its half (Charlie keeps the links to his best:
    the rest are listed, not linked). Found by its name (If is listed with its star, in brackets)."""
    plain = lambda t: re.sub(r"[^a-z0-9]", "", t.lower())
    shown = {s for g in ("narrative", "commercial") for s in content["featured"][g] if s in FILMS}
    names = {plain(FILMS[slug]["title"]): slug for slug in shown}
    return names.get(plain(title.split(" (")[0]))


def cv_rows(rows):
    """The CV's lines: the film, then who directed it and for whom. One of the four on each side is a link to it (an arrow
    comes in at its left under the pointer: styles.css)."""
    out = []
    for t, d, p in rows:
        credit = esc(" / ".join(x for x in (d, p) if x))
        slug = film_of(t)
        if slug:
            out.append(f'          <li class="cv-film"><a class="cv-row" href="/{slug}"><span class="cv-go" aria-hidden="true">→&#xFE0E;</span>'
                       f'<span class="cv-t">{esc(t)}</span><span class="cv-c">{credit}</span></a></li>')
        else:
            out.append(f'          <li><span class="cv-t">{esc(t)}</span><span class="cv-c">{credit}</span></li>')
    return "\n".join(out)


def cv():
    blocks = []
    for key, label in (("feature", "Feature film"), ("short", "Short film"), ("commercial", "Commercial")):
        blocks.append(f'''      <div class="cv-block">
        <h3 class="label">{label}</h3>
        <ul class="cv-list rv-stagger">
{cv_rows(content["cv"][key])}
        </ul>
      </div>''')
    return "\n".join(blocks)


def awards():
    """Each award: won or nominated, what for, then the film it was for and where."""
    return "\n".join(
        f'          <li><span class="label">{esc(r)}</span><span class="cv-t">{esc(a)}</span><span class="cv-c">{esc(film)} / {esc(f)}</span></li>'
        for r, a, f, film in content["awards"]
    )


def name_text(name="Charlie Painter"):
    """His name as it's set: at the name's tight tracking three pairs run into one another (each a's tail into the
    stem after it, in Charlie and in Painter, and the r's arm into the l), so the first letter of each is marked to be
    given a little more room after it."""
    out = esc(name)
    for pair, cls in (("ar", "k-a"), ("rl", "k-rl"), ("ai", "k-a")):
        out = out.replace(pair, f'<span class="{cls}">{pair[0]}</span>{pair[1]}', 1)
    return out


def name_mark(name="Charlie Painter"):
    """The wordmark: his name, in one piece, so it can rise out of its mask."""
    return f'<span aria-hidden="true">{name_text(name)}</span>'


first = FILMS[REEL[0]["slug"]]
out = (ROOT / "template.html").read_text()
out = out.replace("{{NAME}}", name_mark())
out = out.replace("{{NAME_TEXT}}", name_text())
out = out.replace("{{SCREEN}}", screen()).replace("{{FIRST_SHAPE}}", shape(REEL[0]["stills"][0]))
out = out.replace("{{TICKER}}", ticker())
out = out.replace("{{FIRST_SLUG}}", first["slug"]).replace("{{FIRST_TITLE}}", esc(first["title"]))
out = out.replace("{{FIRST_KIND}}", esc(KINDS.get(first["kind"], first["kind"])))
out = out.replace("{{WORK_COUNT}}", f"{len(FEATURED['narrative']):02d}")
out = out.replace("{{GROUPS}}", group_section("narrative", True) + "\n" + group_section("commercial", False))
# the switch on the bar: narrative or commercial work
# (one Tab stop: the one that's on; the arrow keys move between them)
off = ' tabindex="-1"'
toggle = "".join(
    f'<button class="opt" role="radio" aria-checked="{"true" if g == "narrative" else "false"}"{"" if g == "narrative" else off} data-group="{g}">{LABELS[g]}</button>'
    for g in ("narrative", "commercial")
)
out = out.replace("{{TOGGLE}}", toggle)
out = out.replace("{{CV}}", cv())
out = out.replace("{{AWARDS}}", awards())
out = out.replace("{{ABOUT}}", esc(content["about"]))
out = out.replace("{{PRESS}}", press())
out = out.replace("{{KINDS}}", json.dumps(KINDS))
out = out.replace("{{PROJECTS}}", json.dumps(projects(), ensure_ascii=False).replace("</", "<\\/"))


def person():
    """Who the site is about, for search: only what the page itself says."""
    data = {
        "@context": "https://schema.org", "@type": "Person", "name": "Charlie Painter", "jobTitle": "Director of Photography",
        "description": content["about"], "url": f"{SITE}/", "image": f"{SITE}/media/portrait-2.jpg", "email": "mailto:charlie@charliepainterdp.com",
        "address": {"@type": "PostalAddress", "addressLocality": "London", "addressCountry": "GB"},
        "sameAs": ["https://vimeo.com/charliepainterdp", "https://www.instagram.com/charliepainter_dp", "https://www.imdb.com/name/nm15809574/"],
        "award": [f"{a}, {f} ({film})" for r, a, f, film in content["awards"] if r == "Winner"],
    }
    return '\n  <script type="application/ld+json">' + json.dumps(data, ensure_ascii=False) + "</script>"


def about_film(f):
    """A film's page, in a sentence: what it is, who made it, what it won."""
    kind = KINDS.get(f["kind"], f["kind"]).lower()
    line = f"{title_of(f)}, {'an' if kind[0] in 'aeiou' else 'a'} {kind}"
    if f.get("director"):
        line += f" directed by {f['director']}"
    if f.get("production"):
        line += f" for {f['production']}"
    line += ". Cinematography by Charlie Painter."
    if f.get("accolade"):
        line += f" {f['accolade']}."
    return line


def page(film=None):
    """The site's head for the whole site, or for one film's own page."""
    if film is None:
        still, title = "operationdynamo-c2", "Charlie Painter — Director of Photography, London"
        meta = {"TITLE": title, "OG_TITLE": "Charlie Painter — Director of Photography", "URL": f"{SITE}/",
                "DESCRIPTION": "Charlie Painter is a London-based cinematographer working across narrative features, shorts and commercials. "
                               "Winner of Best Cinematography at SSIFF 2025 and a British Society of Cinematographers mentee.",
                "OG_DESCRIPTION": "Narrative features, shorts and commercials. London.", "OG_IMAGE_ALT": "A still from Operation Dynamo, shot by Charlie Painter",
                "JSONLD": person(), "FILM_ATTR": ""}
    else:
        still, title = film["stills"][0], f"{title_of(film)} — Charlie Painter"
        meta = {"TITLE": title, "OG_TITLE": title, "URL": f"{SITE}/{film['slug']}", "DESCRIPTION": about_film(film), "OG_DESCRIPTION": about_film(film),
                "OG_IMAGE_ALT": f"A still from {title_of(film)}", "JSONLD": "", "FILM_ATTR": f' data-film="{film["slug"]}"'}
    w, h = jpeg_size(still)
    meta.update({"OG_IMAGE": f"{SITE}/media/stills/{still}.jpg", "OG_IMAGE_W": str(w), "OG_IMAGE_H": str(h)})
    head = out
    for k, v in meta.items():
        head = head.replace("{{" + k + "}}", v if k in ("JSONLD", "FILM_ATTR") else esc(v))
    return head


(ROOT / "public" / "index.html").write_text(page())
for f in FILMS.values():
    (ROOT / "public" / f"{f['slug']}.html").write_text(page(f))
print(f"Built public/index.html and {len(FILMS)} film pages")
