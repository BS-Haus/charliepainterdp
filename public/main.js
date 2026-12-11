(() => {
  window.CP = true;   // (the page checks the script arrived; if it didn't, the page lets the first screen in itself)
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const pad = (n) => String(n).padStart(2, "0");
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // whatever the visitor sets moving goes at once and settles, coming or going (nothing eases in)
  const OUT = "cubic-bezier(.23, 1, .32, 1)";
  // the browser can tie motion to the scroll itself; where it can't (or with less motion asked for), script does
  const scrollLinked = !reduceMotion && window.CSS?.supports?.("animation-timeline: scroll()");
  const PROJECTS = window.PROJECTS || [];
  const KINDS = window.KINDS || {};
  const bySlug = new Map(PROJECTS.map((p) => [p.slug, p]));

  $$(".year").forEach((y) => { y.textContent = new Date().getFullYear(); });

  const html = document.documentElement;
  const hero = $(".hero"), stage = $("#stage"), screen = $("#screen"), allShots = $$("img", screen);
  // (the phone trial's light, ?phone=spill: each still has a small copy here, loaded when it first comes up, which
  // shows while it does)
  if (html.classList.contains("phone-spill")) {
    const spill = document.createElement("div");
    spill.className = "spill";
    spill.setAttribute("aria-hidden", "true");
    allShots.forEach((img) => {
      const copy = document.createElement("img");
      copy.alt = "";
      copy.decoding = "async";
      const follow = () => {
        const on = img.classList.contains("is-on");
        if (on && !copy.getAttribute("src")) copy.src = (img.dataset.src || img.getAttribute("src")).replace("/media/stills/", "/media/thumbs/");
        copy.classList.toggle("is-on", on);
      };
      follow();
      new MutationObserver(follow).observe(img, { attributes: true, attributeFilter: ["class"] });
      spill.append(copy);
    });
    hero.prepend(spill);
  }
  // the reel that's showing: the stills from whichever half of the work is switched on (narrative to start with)
  let shots = allShots.filter((s) => s.dataset.group === allShots[0].dataset.group);
  const work = $("#work"), groupsEl = $("#groups"), bar = $("#bar");
  let openSheet = null;

  // the intro plays once per visit (the page marks it before anything paints); the stills start once it's done
  let introDone = !html.classList.contains("intro");

  /* ======================================================================
     COMING IN — the first screen is held back as the page opens (.enter, set before anything paints) and let go here:
     after the intro on the first page of a visit, otherwise as soon as the first still and the type are in (it never
     waits long). styles.css brings each piece in. His name comes up a letter at a time: each letter is set as its own
     piece, exactly where it sits in the name set whole (measured from the name's place on the first screen, so the
     spacing between each pair is kept); once they're up, the whole name takes over again
     ====================================================================== */
  const nameSlot = $("#hero-name"), nameBig = $("#name");
  let letters = null, came = !html.classList.contains("enter");
  // (what's under the first screen waits for it: where the selected works start on the same screen, their pictures
  // develop once the first screen is in, not before it)
  let settled = came, onSettled = null;
  if (!came) {
    letters = document.createElement("span");
    letters.className = "name-letters";
    let i = 0;
    [...$(".name-whole", nameBig).textContent].forEach((ch, k) => {
      if (!ch.trim()) { i += 2; return; }   // (a beat between his names)
      const el = document.createElement("i");
      el.textContent = ch;
      el.dataset.k = k;
      el.style.setProperty("--i", i++);
      letters.appendChild(el);
    });
    nameBig.appendChild(letters);
  }
  const layLetters = () => {
    if (!letters) return;
    // every character of the name where it stands on the first screen (the name is in more than one piece of text:
    // two of its letters are marked for a little more room)
    const chars = [], walk = document.createTreeWalker(nameSlot, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (let i = 0; i < n.length; i++) chars.push([n, i]);
    const size = parseFloat(getComputedStyle(nameSlot).fontSize), x0 = nameSlot.getBoundingClientRect().left;
    const range = document.createRange();
    if ([...letters.children].some((el) => !chars[+el.dataset.k])) return;
    [...letters.children].forEach((el) => {
      const [node, i] = chars[+el.dataset.k];
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      el.style.left = `${((range.getBoundingClientRect().left - x0) / size).toFixed(4)}em`;
    });
    nameBig.classList.add("is-split");
  };
  const come = () => {
    if (came) return;
    came = true;
    html.classList.remove("enter", "intro");
    setTimeout(() => { settled = true; onSettled?.(); }, 950);
    // (once it's all in: the whole name takes over from its letters, and the frame stops masking its picture)
    setTimeout(() => { html.classList.remove("opening"); nameBig.classList.remove("is-split"); letters?.remove(); letters = null; }, 2600);
  };

  /* ======================================================================
     THE SCREEN — three stills from each of the four films, each at its own shape, one dissolving into the next: the
     narrative films, or the commercial ones, whichever the switch is on. Top left is the film that's up, and a line
     for each film that fills while its stills are up; click one to go to that film, click the picture to open it. It
     rests while it's covered, while a film is open, and while the page is hidden
     ====================================================================== */
  const SHOT = 2160;   // how long each still is up, where a film has several
  const ALONE = 4680;  // and where it has the one
  const allTicks = $$(".tick"), tickNow = $("#ticker"), tickIndex = $("#ticker-index"), tickTitle = $("#ticker-title"), tickKind = $("#ticker-kind");
  let reelGroup = shots[0].dataset.group, ticks, segs, runs;
  // the dashes for the reel that's showing, and each film's stills in it
  const cast = () => {
    ticks = allTicks.filter((tk) => tk.dataset.group === reelGroup);
    segs = ticks.map((tk) => $(".seg i", tk));
    runs = ticks.map((tk) => shots.filter((s) => s.dataset.slug === tk.dataset.slug));
    allTicks.forEach((tk) => { tk.parentElement.hidden = tk.dataset.group !== reelGroup; });
  };
  cast();
  let at = 0, t = 0, last = 0, frame = 0, covered = false, filled = -1, cur = shots[0];
  // the frame is the still that's up: it takes that still's shape (styles.css fits it), and View film, which sits in
  // its corner, is out for the moment the frame changes and comes back in its new place
  const viewFilm = $(".view-film", screen);
  const reframe = (shot, quietly) => {
    const a = shot.style.getPropertyValue("--a").trim();
    if (!a || stage.style.getPropertyValue("--ar").trim() === a) return;
    stage.style.setProperty("--ar", a);
    if (quietly) return;
    viewFilm.style.transition = "none";
    viewFilm.style.opacity = "0";
    viewFilm.getBoundingClientRect();   // commit it
    viewFilm.style.transition = viewFilm.style.opacity = "";
  };

  const film = () => ticks.findIndex((tk) => tk.dataset.slug === shots[at].dataset.slug);
  const dwell = () => (runs[film()]?.length > 1 ? SHOT : ALONE);
  // the films before are full and those after empty (set when the film changes); only the one that's up moves
  // a still gets its source when it's coming up (only the first has one from the start)
  const load = (img) => {
    if (!img || img.getAttribute("src") || !img.dataset.src) return;
    if (img.dataset.srcset) img.srcset = img.dataset.srcset;
    img.src = img.dataset.src;
  };
  const loaded = (img) => { load(img); return (img.complete ? Promise.resolve() : img.decode()).catch(() => {}); };
  const fill = () => {
    const f = film(), run = runs[f], k = run.indexOf(shots[at]);
    if (f !== filled) {
      segs.forEach((seg, i) => { if (i !== f) seg.style.transform = `scaleX(${i < f ? 1 : 0})`; });
      filled = f;
    }
    segs[f].style.transform = `scaleX(${((k + t / dwell()) / run.length).toFixed(4)})`;
  };
  const show = (i) => {
    const prev = cur;
    at = (i + shots.length) % shots.length;
    const shot = shots[at];
    cur = shot;
    t = 0;
    if (prev !== shot) {
      allShots.forEach((s) => s.classList.remove("was-on"));
      prev.classList.replace("is-on", "was-on");
      shot.classList.add("is-on");
      reframe(shot);
      // the one underneath goes once the new one has covered it
      setTimeout(() => { if (!prev.classList.contains("is-on")) prev.classList.remove("was-on"); }, reduceMotion ? 0 : 1000);
    }
    // the next stills start loading before they're needed
    load(shot);
    [1, 2].forEach((d) => load(shots[(at + d) % shots.length]));
    const f = film(), p = bySlug.get(shot.dataset.slug), soon = !p && "soon" in shot.dataset;
    allTicks.forEach((tk) => (tk === ticks[f] ? tk.setAttribute("aria-current", "true") : tk.removeAttribute("aria-current")));   // (the other reel's too)
    if (p || soon) {
      // (work that's coming soon has no page: the picture opens nothing, and says it's coming soon where the kind goes)
      const name = p ? p.name : shot.dataset.name, kind = p ? KINDS[p.kind] || p.kind : "Coming soon";
      if (p) {
        screen.href = `/${p.slug}`;
        screen.setAttribute("aria-label", `Open ${p.title}`);
      } else {
        screen.removeAttribute("href");
        screen.removeAttribute("aria-label");
      }
      if (tickTitle.textContent !== name || tickKind.textContent !== kind) {
        const set = () => { tickIndex.textContent = pad(f + 1); tickTitle.textContent = name; tickKind.textContent = kind; };
        // the film that's up changes over with a small lift: out, then in under its new name
        if (reduceMotion || !introDone) set();
        else { tickNow.classList.add("swap"); setTimeout(() => { set(); tickNow.classList.remove("swap"); }, 180); }
      }
    }
    fill();
  };
  const step = (now) => {
    t += Math.min(now - last, 100);   // a dropped frame doesn't skip a still
    last = now;
    if (t >= dwell()) show(at + 1);
    else fill();
    frame = requestAnimationFrame(step);
  };
  const playing = () => introDone && !reduceMotion && !covered && !openSheet && !document.hidden;   // with less motion, it holds on the first
  function wake() {
    cancelAnimationFrame(frame);
    if (!playing()) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  }
  allTicks.forEach((tk) => tk.addEventListener("click", () => {
    const to = shots.find((s) => s.dataset.slug === tk.dataset.slug);
    if (to) loaded(to).then(() => { if (shots.includes(to)) { show(shots.indexOf(to)); wake(); } });
  }));
  document.addEventListener("visibilitychange", wake);
  show(0);

  /* ---------- The intro, as on Painter.Studio: a small frame flicks through the work while a count runs up, then opens
     out into the picture on the first screen, and the rest of the first screen comes in. It never waits long for a
     slow network ---------- */
  if (!introDone) {
    const frame = $("#loader-frame"), count = $("#loader-count"), scr = $(".screen", screen);
    // the small frame sits in the middle of the screen, which on a wide screen is inside the picture. Where the
    // picture is somewhere else (a phone, an upright window: it's up under the header), the frame sits in the middle
    // of the picture's place instead, so that it still opens out from inside the picture
    const sit = () => {
      frame.style.translate = "";
      const r = frame.getBoundingClientRect(), s = scr.getBoundingClientRect();
      if (!r.width || (r.top >= s.top && r.bottom <= s.bottom && r.left >= s.left && r.right <= s.right)) return;
      const dx = s.left + s.width / 2 - r.left - r.width / 2, dy = s.top + s.height / 2 - r.top - r.height / 2;
      frame.style.translate = dx.toFixed(1) + "px " + dy.toFixed(1) + "px";
    };
    sit();
    window.addEventListener("resize", sit);
    const names = [...new Set($$(".tile").map((tl) => tl.dataset.still).filter(Boolean))];
    const imgs = names.map((n) => {
      const img = new Image();
      img.src = `/media/thumbs/${n}.jpg`;   // (the frame is small: each film's frame at its small size)
      img.alt = "";
      frame.appendChild(img);
      return img;
    });
    const firstReady = Promise.race([loaded(shots[0]), pause(5000)]);
    const finish = () => {
      // the screen takes the frame's shape, then lets go: it opens out to the whole picture
      window.removeEventListener("resize", sit);
      const r = frame.getBoundingClientRect(), s = scr.getBoundingClientRect();
      scr.style.transition = "none";
      scr.style.clipPath = `inset(${r.top - s.top}px ${s.right - r.right}px ${s.bottom - r.bottom}px ${r.left - s.left}px)`;
      scr.getBoundingClientRect();   // commit the start
      scr.style.transition = "";
      come();
      try { sessionStorage.setItem("cp-intro", "1"); } catch (e) {}
      requestAnimationFrame(() => requestAnimationFrame(() => { scr.style.clipPath = "inset(0px 0px 0px 0px)"; }));
      setTimeout(() => { scr.style.clipPath = ""; introDone = true; wake(); }, 1500);
    };
    const FLICKS = 24;
    let n = 0;
    const flick = () => {
      imgs.forEach((im) => im.classList.remove("on"));
      imgs[n % imgs.length]?.classList.add("on");
      n++;
      count.textContent = pad(Math.min(100, Math.round((n / FLICKS) * 100)));
      // fast in the middle, easing out towards the end
      if (n < FLICKS) setTimeout(flick, n < 4 ? 140 : n > FLICKS - 5 ? 110 + (n - (FLICKS - 5)) * 40 : 70);
      else firstReady.then(() => { imgs.forEach((im) => im.classList.remove("on")); setTimeout(finish, 60); });
    };
    Promise.race([Promise.all(imgs.map((im) => im.decode().catch(() => {}))), pause(2500)]).then(() => setTimeout(flick, 250));
  } else if (!came) {
    // no intro this time: the first screen comes in once its first still and the type are there
    Promise.race([Promise.all([loaded(shots[0]), document.fonts.ready]), pause(1200)])
      .then(() => requestAnimationFrame(() => requestAnimationFrame(come)));
  }
  // the switch changes the reel: the other half's films from the first, its first still dissolving in over what was up
  // (once it's loaded; the other half's first stills load early, once the page has settled, with each film's first)
  let reeling = 0;
  const reel = (group) => {
    if (group === reelGroup) return;
    const my = ++reeling;
    reelGroup = group;
    shots = allShots.filter((s) => s.dataset.group === group);
    cast();
    segs.forEach((seg) => { seg.style.transform = "scaleX(0)"; });
    at = 0; t = 0; filled = -1;
    cancelAnimationFrame(frame);
    loaded(shots[0]).then(() => { if (my === reeling) { show(0); wake(); } });
  };
  const warm = () => setTimeout(() => {
    ticks.forEach((tk) => load(shots.find((s) => s.dataset.slug === tk.dataset.slug)));   // each film's first, so a dash goes straight to it
    allShots.filter((s) => s.dataset.group !== reelGroup).slice(0, 2).forEach(load);       // and the other half's first, for the switch
  }, 1500);
  if (document.readyState === "complete") warm();
  else window.addEventListener("load", warm, { once: true });

  /* ======================================================================
     THE HEADER — the page slides up over the pinned screen, which dims, goes out of focus and then rests. As it comes
     it pushes his name up off the first screen and into the header, where it shrinks into the left; nothing else goes
     with it. The name is the header's all along, laid over the place kept for it on the first screen; here that place
     is measured, and the header told where the name starts and ends. The move itself is styles.css's, tied to the
     scroll where the browser can do that; where it can't, it's given how far the page has come (--p). Once the page
     is under the header, the header takes its ground. The switch isn't the header's: it's on the top line of the
     selected works, and where the browser can tie motion to the scroll it waits in its place on the first screen for
     that line to come and pick it up (styles.css); here that's measured too
     ====================================================================== */
  const shade = $(".hero-shade"), heroTop = $(".hero-top"), mark = $(".mark", bar);
  const carried = $("#work-switch"), switchSlot = $(".hero-foot .toggle");
  const phone = window.matchMedia("(max-width: 760px)");
  // how far the page travels before it covers the screen (span), before it's under the header (travel), and before it
  // has covered the first screen's switch (away): measured, not read on every scroll
  let span = 1, travel = 1, away = 1;
  const seat = () => {
    const h = hero.getBoundingClientRect(), b = bar.getBoundingClientRect();
    const n0 = nameSlot.getBoundingClientRect(), n1 = mark.getBoundingClientRect();
    const scale = parseFloat(getComputedStyle(mark).fontSize) / parseFloat(getComputedStyle(nameBig).fontSize);
    const set = (k, v) => bar.style.setProperty(k, `${v.toFixed(2)}px`);
    set("--nx0", n0.left - h.left); set("--ny0", n0.top - h.top);       // his name: from its place on the first screen…
    set("--nx1", n1.left - b.left); set("--ny1", n1.top - b.top);       // …to the small name's place, at its size
    bar.style.setProperty("--ns", scale.toFixed(5));
    layLetters();
    html.classList.add("docks");   // from here the header's name is the one that's seen
  };
  // the switch on the works' top line: how far the page comes before that line is level with the switch's place on
  // the first screen (till then it waits there), how far before it holds under the header, and how far across
  const carry = () => {
    html.classList.remove("carries");
    // (otherwise the first screen keeps its own switch, which the page covers; on a phone the works' switch then
    // rises at the foot of the screen instead: styles.css)
    if (!scrollLinked || phone.matches || !switchSlot.getClientRects().length) return;
    html.classList.add("measuring");   // (the switch where it rests in the page)
    const a = switchSlot.getBoundingClientRect(), b = $(".toggle", carried).getBoundingClientRect();
    // (measured from the line the switch rides on, and from its place less whatever it's shifted by while coming in)
    const rests = carried.getBoundingClientRect().top + window.scrollY, holds = parseFloat(getComputedStyle(carried).top) || 0;
    const place = a.top - new DOMMatrixReadOnly(getComputedStyle(switchSlot).transform).m42;
    html.classList.remove("measuring");
    const s1 = Math.max(1, rests - place), s2 = Math.max(s1 + 1, rests - holds);
    carried.style.setProperty("--s1", `${s1.toFixed(1)}px`);
    carried.style.setProperty("--s2", `${s2.toFixed(1)}px`);
    carried.style.setProperty("--dx", `${(a.left - b.left).toFixed(1)}px`);
    html.classList.add("carries");
  };
  const measure = () => {
    span = Math.max(1, hero.offsetHeight);
    travel = Math.max(1, span - bar.offsetHeight);
    const sw = switchSlot.getBoundingClientRect(), h = hero.getBoundingClientRect();
    away = span - (sw.top - h.top + sw.height / 2);   // (the page's top edge is then halfway over it)
    seat();
    carry();
  };
  const onScroll = () => {
    const y = window.scrollY, c = clamp(y / span, 0, 1), p = clamp(y / travel, 0, 1);
    if (!scrollLinked) {
      shade.style.opacity = c.toFixed(3);
      bar.style.setProperty("--p", p.toFixed(4));
      hero.style.setProperty("--p", p.toFixed(4));
    }
    bar.classList.toggle("is-docking", p > 0.99);   // the small name can be reached once it's there
    bar.classList.toggle("is-solid", y >= travel - 0.5);
    heroTop.classList.toggle("is-gone", p > 0.8);   // (the film's line can't be reached once it's faded away)
    html.classList.toggle("switch-away", y > away);  // (the first screen's switch is covered: on a phone the works' one takes over)
    hero.classList.toggle("is-leaving", y > 4);     // (View film goes at once: his name is about to cross its corner)
    if ((c >= 0.999) !== covered) {
      covered = c >= 0.999;
      wake();
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => { measure(); onScroll(); });
  document.fonts.ready.then(() => { measure(); onScroll(); });   // (the labels' widths settle with their face)

  /* ======================================================================
     THE SWITCH — narrative or commercial work. The pill slides under the one that's on, and the frames change over
     to that half. There are two, kept in step: the one in the details on the first screen, and the one on the works'
     top line (only one of them is seen at a time)
     ====================================================================== */
  const toggles = $$(".toggle"), opts = $$(".opt");
  const groups = $$(".group", groupsEl);
  let switching = 0;
  const place = () => toggles.forEach((tg) => {
    const all = $$(".opt", tg), on = all.find((o) => o.getAttribute("aria-checked") === "true"), thumb = $(".thumb", tg);
    if (!on || !tg.offsetWidth) return;   // a switch that isn't showing is placed when it shows (on resize)
    thumb.style.setProperty("--tw", `${on.offsetWidth}px`);
    thumb.style.setProperty("--tx", `${on.offsetLeft}px`);
    thumb.style.setProperty("--lean", on === all[0] ? "4px" : "-4px");   // on hover it leans towards the other half
  });
  // the half that's going dims away quickly; the frames of the one coming develop in, in reading order
  const choose = async (group) => {
    const my = ++switching;
    groups.forEach((g) => g.getAnimations().forEach((a) => a.cancel()));
    const was = groups.find((g) => !g.hidden), next = groups.find((g) => g.dataset.group === group);
    opts.forEach((o) => { const on = o.dataset.group === group; o.setAttribute("aria-checked", String(on)); o.tabIndex = on ? 0 : -1; });
    place();
    if (was === next) return;
    reel(group);   // the reel on the first screen follows
    if (!reduceMotion) {
      await was.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: OUT, fill: "forwards" }).finished.catch(() => {});
      if (my !== switching) return;
    }
    // if you're down in the work, come back to its top so you see the change
    const workTop = work.getBoundingClientRect().top + window.scrollY - bar.offsetHeight;
    if (window.scrollY > workTop + 4) window.scrollTo({ top: workTop, behavior: "instant" });
    const y = window.scrollY;
    was.getAnimations().forEach((a) => a.cancel());
    was.hidden = true;
    next.hidden = false;
    // the browser would keep a frame from the half that's gone in view (scroll anchoring); stay where you were
    if (window.scrollY !== y) window.scrollTo({ top: y, behavior: "instant" });
    $$(".tile", next).forEach((tile) => { tile.classList.remove("in", "rising"); reveal.observe(tile); });
  };
  // either half flips it, like a switch: the other half, or the one that's on (which hands over to the other)
  const other = (group) => (group === "narrative" ? "commercial" : "narrative");
  opts.forEach((o) => o.addEventListener("click", () => choose(o.getAttribute("aria-checked") === "true" ? other(o.dataset.group) : o.dataset.group)));
  toggles.forEach((tg) => tg.addEventListener("keydown", (e) => {
    const to = { ArrowRight: "commercial", ArrowLeft: "narrative" }[e.key];
    if (!to) return;
    e.preventDefault();
    choose(to);
    $(`.opt[data-group="${to}"]`, tg).focus();
  }));
  place();
  document.fonts.ready.then(place);
  window.addEventListener("resize", place);
  requestAnimationFrame(() => toggles.forEach((tg) => tg.classList.add("is-set")));   // from here on the pill slides

  /* ======================================================================
     FRAMES — the pictures develop in their frames as you reach them, those that arrive together in reading order,
     each once it's in (never an empty frame, nor one that's still arriving); click one and its film opens (its first
     stills start loading as the pointer arrives on it)
     ====================================================================== */
  // a picture that's loaded and ready to paint (waiting no more than a moment: on a slow connection it comes in as it can)
  const inView = (img, ms = 2500) => (!img ? Promise.resolve()
    : Promise.race([img.complete && img.naturalWidth ? Promise.resolve() : img.decode().catch(() => {}), pause(ms)]));
  const develop = (tile, delay) => {
    const asked = performance.now();
    inView($(".tile-pic img", tile)).then(() => {
      const d = Math.max(0, delay - (performance.now() - asked));   // (those that arrive together keep their order)
      tile.style.setProperty("--d", `${Math.round(d)}ms`);
      tile.classList.add("rising", "in");
      // once it's settled, hovering it answers at once
      setTimeout(() => { tile.classList.remove("rising"); tile.style.removeProperty("--d"); }, d + 2400);
    });
  };
  const reveal = new IntersectionObserver((entries) => {
    if (!settled) return;   // (the first screen is still coming in: they're looked at again once it's in)
    entries.filter((e) => e.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
      .forEach((e, i) => { develop(e.target, Math.min(i, 5) * 120); reveal.unobserve(e.target); });
  }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });

  onSettled = () => $$(".tile:not(.in)").forEach((tile) => { reveal.unobserve(tile); reveal.observe(tile); });
  $$(".tile").forEach((tile) => {
    if (reduceMotion) tile.classList.add("in");
    else reveal.observe(tile);
    if (!tile.dataset.slug) return;   // (coming soon: it opens nothing)
    tile.addEventListener("click", (e) => {
      e.preventDefault();
      go(tile.dataset.slug);
    });
    tile.addEventListener("pointerenter", () => {
      bySlug.get(tile.dataset.slug)?.stills.slice(0, 3).forEach((s) => { new Image().src = `/media/stills/${s}.jpg`; });
    }, { once: true });
  });

  /* ======================================================================
     CV, CONTACT AND FEATURED — they come up as the parts of Painter.Studio do: a headline's words rise out of a mask,
     one after another, sharpening as they come; smaller things lift into place; lists arrive a row at a time; the
     portrait is uncovered from the foot; the rules draw across (styles.css)
     ====================================================================== */
  if (!reduceMotion) {
    // a headline is set word by word, each word in its own mask
    $$("[data-split]").forEach((el) => {
      let i = 0;
      const wrap = (node) => [...node.childNodes].forEach((n) => {
        if (n.nodeType === 1) return wrap(n);
        if (n.nodeType !== 3) return;
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(part));
          const w = document.createElement("span");
          w.className = "w";
          w.innerHTML = `<span style="--i:${i++}"></span>`;
          w.firstChild.textContent = part;
          frag.appendChild(w);
        });
        n.replaceWith(frag);
      });
      wrap(el);
      el.classList.add("split");
    });
    $$(".rv-stagger").forEach((el) => [...el.children].forEach((c, i) => c.style.setProperty("--i", Math.min(i, 16))));
    $$(".sec-head, .cv-block, .press-item").forEach((el) => el.classList.add("rv-rule"));
    $$(".cv-block h3, .press-stand, .press-read").forEach((el) => el.classList.add("rv"));
    $$(".cv, .contact, .press").forEach((el) => el.classList.add("rv-top"));   // (each part's top rule draws across too)
    const arrive = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      arrive.unobserve(e.target);
      // (a picture comes up once it's in)
      if (e.target.classList.contains("rv-img")) inView($("img", e.target)).then(() => e.target.classList.add("in"));
      else e.target.classList.add("in");
      // (once a list has come in, its lines answer the pointer at once, not in their arriving order)
      if (e.target.classList.contains("rv-stagger")) setTimeout(() => e.target.classList.add("done"), 2400);
    }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    // the last frame opens out as it comes up (styles.css ties that to the scroll; where the browser can't, it's
    // uncovered from its foot as the other pictures are), and the footer comes in over it once it's well up
    const closing = $(".closing"), foot = $(".foot");
    if (closing && !window.CSS?.supports?.("animation-timeline: view()")) closing.classList.add("rv-img");
    if (closing && foot) {
      foot.classList.add("rv-foot");
      const ending = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        foot.classList.add("in");
        ending.disconnect();
      }, { threshold: 0.35 });
      ending.observe(closing);
    }
    $$(".split, .rv, .rv-stagger, .rv-img, .rv-rule").forEach((el) => arrive.observe(el));
  }

  /* ---------- The CV: a film with its page here is a link to it (a click opens it, as a frame does). Under the
     pointer its still comes up beside the pointer and follows it, a little behind, leaning as it's carried; moving to
     the next film, that one's still develops in over it. Only where there's a pointer to follow, and motion ---------- */
  const cv = $("#cv"), cvRows = $$(".cv-row");
  if (cv && cvRows.length && !reduceMotion && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const box = document.createElement("div");
    box.className = "peek";
    box.setAttribute("aria-hidden", "true");
    document.body.appendChild(box);
    const still = (slug) => bySlug.get(slug)?.stills?.[0];
    let px = 0, py = 0, x = 0, y = 0, tilt = 0, raf = 0, row = null, placed = false;
    const frame = () => {
      const w = box.offsetWidth, h = box.offsetHeight;
      // to the right of the pointer, level with it (to its left near the right edge; never under the header)
      let tx = px + 28;
      if (tx + w > window.innerWidth - 12) tx = px - 28 - w;
      const ty = clamp(py - h / 2, bar.offsetHeight + 8, window.innerHeight - h - 8);
      if (!placed) { x = tx; y = ty; placed = true; }
      const dx = tx - x;
      x += dx * 0.16;
      y += (ty - y) * 0.16;
      tilt += (clamp(dx * 0.05, -7, 7) - tilt) * 0.14;
      box.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
      raf = Math.abs(dx) > 0.3 || Math.abs(ty - y) > 0.3 || Math.abs(tilt) > 0.03 ? requestAnimationFrame(frame) : 0;
    };
    const run = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const pick = (slug) => {
      const p = bySlug.get(slug), s = still(slug);
      if (!p || !s) return;
      const [w, h] = p.dims?.[0] || [16, 9];
      box.style.height = `${(box.offsetWidth * h / w).toFixed(1)}px`;   // (the still at its own shape)
      const img = new Image();
      img.alt = "";
      img.decoding = "async";
      img.src = `/media/thumbs/${s}.jpg`;
      const on = () => requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add("on")));
      if (img.complete) on();
      else img.addEventListener("load", on, { once: true });
      box.appendChild(img);
      // (the ones underneath go once the new one has covered them)
      [...box.children].slice(0, -1).forEach((old) => setTimeout(() => old.remove(), 700));
    };
    const show = (r) => {
      if (!row) placed = false;   // (it comes up where the pointer is, not where it was last)
      row = r;
      pick(r.getAttribute("href").slice(1));
      box.classList.add("is-on");
      run();
    };
    const hide = () => {
      row = null;
      box.classList.remove("is-on");
    };
    cv.addEventListener("pointerenter", () => {
      cvRows.forEach((r) => { const s = still(r.getAttribute("href").slice(1)); if (s) new Image().src = `/media/thumbs/${s}.jpg`; });
    }, { once: true });
    cv.addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; if (row) run(); }, { passive: true });
    cv.addEventListener("pointerover", (e) => {
      const r = e.target.closest(".cv-row");
      if (r === row) return;
      if (r) show(r);
      else hide();
    });
    cv.addEventListener("pointerleave", hide);
    cv.addEventListener("click", hide);
  }

  /* ======================================================================
     THE FILM — a panel laid over the site. Each film has its own address (/vetala, a page of its own, so a link to it
     previews as that film), so the back button closes it and a film can be sent on its own; the old #/vetala links still
     open it. It comes up once its first picture is ready, quickly and whole: the site dims and blurs as the panel rises
     into place (from the bottom on phones); the film's player fades in over its first still once the panel has settled.
     Prev and next slide one film out and the next in. Closing is quicker than opening. While it's up, the site behind
     can't be reached (Tab stays in the panel). Whatever is cut short carries on from where it had got to
     ====================================================================== */
  const scrim = $("#scrim"), layer = $("#layer"), proj = $("#proj"), sheetBody = $("#proj-body"), progress = $(".sheet-progress i");
  const behind = [$(".page"), hero, bar];
  const asPhone = window.matchMedia("(max-width: 760px)");
  let lastFocus = null, current = null, moving = 0;
  const motion = (el, frames, o) => (reduceMotion ? null : el.animate(frames, o));
  const over = (a) => (a ? a.finished.catch(() => {}) : Promise.resolve());
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // stop whatever an element is doing, leaving it where it had got to
  const hold = (el) => el.getAnimations().forEach((a) => { try { a.commitStyles(); } catch (e) {} a.cancel(); });
  const rest = (el) => { el.getAnimations().forEach((a) => a.cancel()); el.removeAttribute("style"); };
  // a picture fades up once it's in; one that's already in is simply there
  const settle = (img) => {
    if (img.complete && img.naturalWidth) img.classList.add("is-in");
    else img.addEventListener("load", () => img.classList.add("is-in"), { once: true });
  };
  // the panel waits (briefly) for its first picture, so it never arrives empty
  const ready = (ms) => {
    const img = $("#proj-player img");
    return Promise.race([img ? img.decode().catch(() => {}) : Promise.resolve(), wait(ms)]);
  };
  const play = (p) => {
    const film = $("#proj-player .film");
    if (!p.video || !film || $("iframe", film)) return;
    film.insertAdjacentHTML("beforeend", `<iframe src="${embed(p.video)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen title="${esc(p.title)}"></iframe>`);
    $("iframe", film).addEventListener("load", (e) => e.target.classList.add("is-ready"), { once: true });
  };
  // the line along the bar's foot fills as you go down the film (by script only where the browser can't tie it to the scroll)
  const track = () => {
    if (scrollLinked) return;
    const range = layer.scrollHeight - layer.clientHeight;
    progress.style.transform = `scaleX(${range > 0 ? (layer.scrollTop / range).toFixed(4) : 0})`;
  };
  if (!scrollLinked) layer.addEventListener("scroll", track, { passive: true });
  // the half that's switched on first, then the other: a film from the screen always has a place in the run
  const order = () => [...groups.filter((g) => !g.hidden), ...groups.filter((g) => g.hidden)].flatMap((g) => $$(".tile[data-slug]", g).map((t) => t.dataset.slug));
  const embed = ({ provider, id, hash }) => provider === "youtube"
    ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`
    : `https://player.vimeo.com/video/${id}?${hash ? `h=${hash}&` : ""}autoplay=1&title=0&byline=0&portrait=0&dnt=1&transparent=0`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const renderFilm = (p) => {
    const list = order(), i = list.indexOf(p.slug);
    const prev = bySlug.get(list[(i - 1 + list.length) % list.length]);
    const next = bySlug.get(list[(i + 1) % list.length]);
    // every picture is given its size, so each holds its space before it has loaded
    const pic = (j, alt, cls = "") => {
      const [w, h] = p.dims[j];
      const s = p.stills[j];
      return `<img${cls && ` class="${cls}"`} src="/media/stills/${s}.jpg" srcset="/media/mid/${s}.jpg 1200w, /media/stills/${s}.jpg ${w}w" sizes="(max-width: 760px) 100vw, min(1240px, 92vw)" width="${w}" height="${h}" alt="${alt}" decoding="async" />`;
    };
    const player = $("#proj-player");
    player.classList.toggle("is-still", !p.video);
    // a film opens on its first still; with no player, that still is the picture at the top and isn't repeated below
    player.innerHTML = p.video ? `<div class="film">${pic(0, "", "poster")}</div>` : pic(0, esc(p.title));
    $("#proj-title").textContent = p.title;
    // what it won, where it has something, says more than what kind of film it is
    const rows = [["Director", p.director], ["Production", p.production], p.accolade ? ["Award", p.accolade] : ["Type", KINDS[p.kind] || p.kind]];
    if (p.note) rows.push(["With", p.note.replace(/^(Starring|Talent)\s+/i, "")]);
    // an award reads as what it was, then where: "Best Cinematography – SSIFF" sets as two lines
    const cell = (k, v) => (k === "Award" ? esc(v).replace(/\s+[–—-]\s+(.+)$/, "<span>$1</span>") : esc(v));
    $("#proj-credits").innerHTML = rows.filter((r) => r[1]).slice(0, 3).map(([k, v]) => `<div><dt>${k}</dt><dd>${cell(k, v)}</dd></div>`).join("");
    $("#proj-stills").innerHTML = p.stills.map((s, j) => j).filter((j) => p.video || j > 0)
      .map((j) => `<figure class="still">${pic(j, `${esc(p.title)} — still ${j + 1}`).replace("<img", `<img loading="${j < 3 ? "eager" : "lazy"}"`)}</figure>`).join("");
    $$("img", proj).forEach(settle);
    $("#proj-pos").textContent = i < 0 ? "" : `${pad(i + 1)} / ${pad(list.length)}`;
    $("#proj-prev").href = `/${prev.slug}`;
    $("#proj-next").href = `/${next.slug}`;
    const follow = $("#proj-follow");
    follow.href = `/${next.slug}`;
    $(".proj-follow-title", follow).textContent = next.title;
    layer.scrollTop = 0;
    track();
    current = p.slug;
    document.title = `${p.title} — Charlie Painter`;
  };

  const open = async (p) => {
    if (openSheet) return turn(p);
    const my = ++moving, cutShort = !layer.hidden;   // reopened while it was still going
    lastFocus = document.activeElement;
    openSheet = proj;
    rest(sheetBody);
    renderFilm(p);
    document.body.classList.add("is-locked");
    behind.forEach((el) => { el.inert = true; });
    wake();
    const phone = asPhone.matches;
    const from = phone ? { transform: `translateY(${innerHeight}px)` } : { opacity: 0, transform: "translateY(28px) scale(.97)" };
    const to = phone ? { transform: "none" } : { opacity: 1, transform: "none" };
    hold(proj);
    hold(scrim);
    if (!cutShort) { proj.removeAttribute("style"); scrim.removeAttribute("style"); }
    // the site dims at once; the panel waits, out of sight, for its first picture (not long), then rises: 240ms on a
    // desktop, 320ms as a sheet on a phone, title and credits with it
    const rise = motion(proj, cutShort ? [to] : [from, to], { duration: phone ? 320 : 240, easing: OUT, fill: "forwards" });
    rise?.pause();
    layer.hidden = false;
    scrim.classList.add("is-on");
    proj.focus({ preventScroll: true });
    motion(scrim, cutShort ? [{ opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: OUT, fill: "forwards" });
    if (!cutShort) await ready(120);
    if (my !== moving) return;
    rise?.play();
    await over(rise);
    if (my !== moving) return;
    rest(proj);
    rest(scrim);
    play(p);
  };
  // from one film to the next while the panel is up: this one slides away, that one slides in from the side it's on
  const turn = async (p) => {
    if (p.slug === current) return;
    const my = ++moving, list = order(), n = list.length;
    let d = list.indexOf(p.slug) - list.indexOf(current);
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    const dir = d < 0 ? -1 : 1;
    hold(sheetBody);
    await over(motion(sheetBody, [{ opacity: 0, transform: `translateX(${-dir * 24}px)` }], { duration: 150, easing: OUT, fill: "forwards" }));
    if (my !== moving) return;
    renderFilm(p);
    await ready(120);
    if (my !== moving) return;
    rest(sheetBody);
    const slide = motion(sheetBody, [{ opacity: 0, transform: `translateX(${dir * 36}px)` }, { opacity: 1, transform: "none" }], { duration: 250, easing: OUT });
    await over(slide);
    if (my === moving) play(p);
  };
  const close = async () => {
    if (!openSheet) return;
    const my = ++moving;
    openSheet = null;
    current = null;
    document.title = "Charlie Painter — Director of Photography, London";
    behind.forEach((el) => { el.inert = false; });
    wake();
    lastFocus?.focus?.({ preventScroll: true });
    const phone = asPhone.matches;
    [proj, scrim, sheetBody].forEach(hold);
    const away = motion(proj, [phone ? { transform: `translateY(${innerHeight}px)` } : { opacity: 0, transform: "translateY(14px) scale(.985)" }],
      { duration: 200, easing: OUT, fill: "forwards" });
    const fade = motion(scrim, [{ opacity: 0 }], { duration: 200, easing: OUT, fill: "forwards" });
    await Promise.all([over(away), over(fade)]);
    if (my !== moving) return;
    layer.hidden = true;
    scrim.classList.remove("is-on");
    document.body.classList.remove("is-locked");
    [proj, scrim, sheetBody].forEach(rest);
    $("#proj-player").innerHTML = "";
    $("#proj-stills").innerHTML = "";
  };
  // closing goes back to the site's own address without moving the page
  const dismiss = (e) => { e?.preventDefault(); history.pushState(null, "", "/" + location.search); close(); };
  $(".proj-back").addEventListener("click", dismiss);
  // a click on the blurred site around the panel closes it too
  layer.addEventListener("click", (e) => { if (e.target === layer) dismiss(e); });
  document.addEventListener("keydown", (e) => {
    if (!openSheet) return;
    if (e.key === "Escape") dismiss(e);
    if (e.target.closest("iframe")) return;
    if (e.key === "ArrowRight") go($("#proj-next").getAttribute("href").slice(1));
    if (e.key === "ArrowLeft") go($("#proj-prev").getAttribute("href").slice(1));
  });

  // which film the address names: /vetala (or, from older links, #/vetala, which becomes /vetala)
  const route = () => {
    const old = location.hash.match(/^#\/(.+)$/);
    const slug = old ? decodeURIComponent(old[1]) : location.pathname.replace(/^\/|\.html$|\/$/g, "");
    const p = bySlug.get(slug);
    if (old && p) history.replaceState(null, "", `/${slug}${location.search}`);
    if (p) open(p);
    else close();
  };
  function go(slug) {
    if (location.pathname !== `/${slug}`) history.pushState(null, "", `/${slug}${location.search}`);
    route();
  }
  // a link to a film here opens it in place rather than loading its page again
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='/']");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const slug = a.getAttribute("href").slice(1);
    if (!bySlug.has(slug)) return;
    e.preventDefault();
    go(slug);
  });
  window.addEventListener("popstate", route);
  window.addEventListener("hashchange", route);

  /* ---------- The bar: which part of the page you're in ---------- */
  // a part is lit once its top has passed the middle of the screen; the last one passed wins
  const navLinks = $$(".nav a");
  const sections = navLinks.map((a) => $(a.getAttribute("href")));
  const passed = sections.map(() => false);
  const lights = new IntersectionObserver((entries) => {
    entries.forEach((e) => { passed[sections.indexOf(e.target)] = e.isIntersecting || e.boundingClientRect.top < 0; });
    const on = passed.lastIndexOf(true);
    navLinks.forEach((a, i) => a.classList.toggle("is-on", i === on));
  }, { rootMargin: "0px 0px -50% 0px" });
  sections.forEach((el) => el && lights.observe(el));

  measure();
  onScroll();
  route();
  wake();
})();
