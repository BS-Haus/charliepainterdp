# Charlie Painter — Director of Photography

Portfolio site for cinematographer Charlie Painter (narrative features, shorts and commercials).
Sister site to [Painter.Studio](https://github.com/BS-Haus/Painterstudio), his content studio.

Static HTML/CSS/JS, deployed on Vercel. No framework.

## Editing work

Films live in `content.json` (title, credits, Vimeo/YouTube id, stills). After editing, rebuild the page:

```bash
python3 build.py
```

This renders `template.html` + `content.json` into `public/index.html`.

- `public/media/stills/` — full-size frames (up to 2400px wide); `public/media/mid/` — the same frames at 1200px (phones and small places pick these); `public/media/thumbs/` — small copies for the intro and the CV's hover
- Work that isn't out yet goes in `soon` (a name and a frame): it can be one of the four, shown as coming soon, with no page
- `featured` is the four on each side, in the grid's order; `reel` is the same four in the order the first screen plays them. Only those films are links in the CV
- A film's `tile` names a different frame for the grid than the one its page opens on (66°North's jacket close-up)
- `public/media/reel-*.mp4` — muted narrative and commercial showreels that play up top
- Unlisted Vimeo films need their private hash in `video.hash`

## Local preview

```bash
npx serve public
```
