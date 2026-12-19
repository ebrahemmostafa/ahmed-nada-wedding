(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const body = document.body;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* =========================================================
     LANGUAGE — English / Arabic
     English text is the page's own; each translated element carries its
     Arabic in data-ar (and data-ar-label for its aria-label).
     ========================================================= */
  const root = document.documentElement;
  const langBtn = $("#langBtn");
  const LANG_KEY = "invite-lang";
  const textNodes = $$("[data-ar]").map((el) => ({ el, en: el.innerHTML, ar: el.dataset.ar }));
  const labelNodes = $$("[data-ar-label]").map((el) => ({ el, en: el.getAttribute("aria-label"), ar: el.dataset.arLabel }));
  const placeholderNodes = $$("[data-ar-placeholder]").map((el) => ({ el, en: el.getAttribute("placeholder"), ar: el.dataset.arPlaceholder }));
  const TITLES = { en: document.title, ar: "ندى و أحمد · 07.01.2027" };
  let lang = "en";
  const t = (en, ar) => (lang === "ar" ? ar : en);

  function setLang(next, save) {
    lang = next === "ar" ? "ar" : "en";
    root.lang = lang;
    root.dir = lang === "ar" ? "rtl" : "ltr";
    textNodes.forEach((n) => { n.el.innerHTML = n[lang]; });
    labelNodes.forEach((n) => { n.el.setAttribute("aria-label", n[lang]); });
    placeholderNodes.forEach((n) => { n.el.setAttribute("placeholder", n[lang]); });
    const rsvpErr = $("#rsvpError");
    if (rsvpErr) { rsvpErr.hidden = true; rsvpErr.textContent = ""; }
    document.title = TITLES[lang];
    langBtn.dataset.lang = lang;
    langBtn.setAttribute("aria-label", lang === "ar" ? "Switch to English" : "التبديل إلى العربية");
    if (musicBtn) musicBtn.setAttribute("aria-label", musicLabel(musicBtn.classList.contains("muted")));
    if (save) { try { localStorage.setItem(LANG_KEY, lang); } catch (_) {} }
  }
  function initialLang() {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "ar" || q === "en") return q;
    try { const s = localStorage.getItem(LANG_KEY); if (s) return s; } catch (_) {}
    return (navigator.language || "").toLowerCase().startsWith("ar") ? "ar" : "en";
  }
  langBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setLang(lang === "ar" ? "en" : "ar", true);
  });

  /* =========================================================
     RSVP — name, attending yes/no, message → Supabase table "nada_ahmed_rsvps"
     (connection details live in config.js)
     ========================================================= */
  (function rsvp() {
    const form = $("#rsvpForm");
    if (!form) return;
    const thanks = $("#rsvpThanks");
    const err = $("#rsvpError");
    const submit = form.querySelector(".rsvp-submit");
    const nameInput = form.elements.namedItem("guestName");
    const RSVP_KEY = "invite-rsvp";
    const cfg = window.RSVP_CONFIG || {};

    const showError = (msg, focusEl) => {
      err.textContent = msg;
      err.hidden = !msg;
      if (focusEl) focusEl.focus();
    };
    function showThanks(answer, focus) {
      form.hidden = true;
      thanks.hidden = false;
      thanks.dataset.answer = answer;
      if (focus) thanks.focus({ preventScroll: true });
    }

    // a guest who already replied on this phone sees their thank-you note
    try { const prev = localStorage.getItem(RSVP_KEY); if (prev) showThanks(prev, false); } catch (_) {}

    $("#rsvpAgain").addEventListener("click", () => {
      thanks.hidden = true;
      form.hidden = false;
      nameInput.focus();
    });
    form.addEventListener("change", () => showError(""));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showError("");
      const name = nameInput.value.trim().replace(/\s+/g, " ");
      const choice = form.querySelector('input[name="attending"]:checked');
      const message = form.elements.namedItem("message").value.trim();
      const answer = choice ? choice.value : "";

      if (form.elements.namedItem("website").value) { showThanks(answer || "yes", true); return; } // bot
      if (!name) return showError(t("Please write your name.", "من فضلك اكتب اسمك."), nameInput);
      if (!choice) return showError(t("Please choose whether you'll attend.", "من فضلك اختر إن كنتم ستحضرون."), form.querySelector('input[name="attending"]'));

      const url = (cfg.supabaseUrl || "").replace(/\/+$/, "");
      const key = cfg.supabaseAnonKey || "";
      if (!url || !key) {
        console.warn("RSVP: add your Supabase URL and anon key to config.js");
        return showError(t("RSVP isn't open yet. Please try again later.", "تأكيد الحضور غير متاح حالياً، حاول لاحقاً."));
      }

      submit.disabled = true;
      form.classList.add("is-sending");
      try {
        const res = await fetch(url + "/rest/v1/nada_ahmed_rsvps", {
          method: "POST",
          headers: { apikey: key, "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ name, attending: answer === "yes", message: message || null, lang }),
        });
        if (!res.ok) throw new Error(res.status + " " + (await res.text()));
        try { localStorage.setItem(RSVP_KEY, answer); } catch (_) {}
        form.reset();
        showThanks(answer, true);
      } catch (x) {
        console.error("RSVP failed:", x);
        showError(t("Something went wrong. Please try again.", "حدث خطأ، من فضلك حاول مرة أخرى."));
      } finally {
        submit.disabled = false;
        form.classList.remove("is-sending");
      }
    });
  })();

  /* =========================================================
     MUSIC
     ========================================================= */
  const music = $("#music");
  const musicBtn = $("#musicBtn");
  let wantMusic = true;
  const musicLabel = (muted) => (muted ? t("Play music", "تشغيل الموسيقى") : t("Pause music", "إيقاف الموسيقى"));
  setLang(initialLang(), false);

  function startMusic() {
    music.volume = 0;
    const p = music.play();
    if (p && p.catch) p.catch(() => setMuted(true));
    let v = 0;
    const t = setInterval(() => {
      v = Math.min(1, v + 0.035);
      music.volume = v * 0.85;
      if (v >= 1) clearInterval(t);
    }, 120);
    musicBtn.hidden = false;
  }
  function setMuted(m) {
    wantMusic = !m;
    musicBtn.classList.toggle("muted", m);
    musicBtn.setAttribute("aria-label", musicLabel(m));
    if (m) music.pause();
    else { const p = music.play(); if (p && p.catch) p.catch(() => {}); }
  }
  musicBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setMuted(!music.paused ? true : false);
  });
  document.addEventListener("visibilitychange", () => {
    if (!opened) return;
    if (document.hidden) music.pause();
    else if (wantMusic) { const p = music.play(); if (p && p.catch) p.catch(() => {}); }
  });

  /* =========================================================
     GATE — intro video (door + bow)
     ========================================================= */
  const gate = $("#gate");
  const video = $("#introVideo");
  const openBtn = $("#openBtn");
  let opened = false;
  let finished = false;

  function openGate() {
    if (opened) return;
    opened = true;
    gate.classList.add("playing");
    startMusic();

    if (!video || reduceMotion) { finishGate(); return; }

    if (video.networkState === 3 /* NETWORK_NO_SOURCE */) { finishGate(); return; }
    video.addEventListener("ended", finishGate, { once: true });
    video.addEventListener("error", finishGate, { once: true });
    const src = video.querySelector("source");
    if (src) src.addEventListener("error", finishGate, { once: true });
    const p = video.play();
    if (p && p.catch) p.catch(finishGate);

    // safety net in case "ended" never fires
    const dur = isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
    setTimeout(finishGate, dur * 1000 + 2500);
  }

  function finishGate() {
    if (finished) return;
    finished = true;
    window.scrollTo(0, 0);
    body.classList.remove("locked");
    body.classList.add("opened");
    gate.classList.add("gone");
    setTimeout(() => gate.remove(), 1400);
    scheduleAuto(AUTO_DELAY);
  }

  openBtn.addEventListener("click", (e) => { e.stopPropagation(); openGate(); });
  gate.addEventListener("click", openGate); // forgiving: a tap anywhere also opens
  if (video) video.load();
  gate.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openGate(); }
  });

  /* =========================================================
     SNOW
     ========================================================= */
  const snow = $("#snow");
  const sctx = snow.getContext("2d");
  let flakes = [];
  let sw = 0, sh = 0;
  function sizeSnow() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    sw = window.innerWidth; sh = window.innerHeight;
    snow.width = sw * dpr; snow.height = sh * dpr;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(90, (sw * sh) / 9000));
    flakes = Array.from({ length: count }, () => newFlake(true));
  }
  function newFlake(anywhere) {
    return {
      x: Math.random() * sw,
      y: anywhere ? Math.random() * sh : -10,
      r: Math.random() * 2.2 + 0.6,
      vy: Math.random() * 0.5 + 0.25,
      vx: Math.random() * 0.3 - 0.15,
      a: Math.random() * Math.PI * 2,
      o: Math.random() * 0.5 + 0.35,
    };
  }
  function tickSnow() {
    sctx.clearRect(0, 0, sw, sh);
    for (const f of flakes) {
      f.a += 0.01;
      f.y += f.vy;
      f.x += f.vx + Math.sin(f.a) * 0.25;
      if (f.y > sh + 10) Object.assign(f, newFlake(false));
      if (f.x < -10) f.x = sw + 10; else if (f.x > sw + 10) f.x = -10;
      sctx.beginPath();
      sctx.fillStyle = `rgba(255,255,255,${f.o})`;
      sctx.shadowColor = "rgba(255,255,255,.9)";
      sctx.shadowBlur = 4;
      sctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sctx.fill();
    }
    requestAnimationFrame(tickSnow);
  }
  if (!reduceMotion) {
    sizeSnow();
    window.addEventListener("resize", sizeSnow);
    requestAnimationFrame(tickSnow);
  }

  /* hero sparkles */
  const sparkles = $(".hero__sparkles");
  for (let i = 0; i < 22; i++) {
    const s = document.createElement("i");
    s.style.left = Math.random() * 100 + "%";
    s.style.top = Math.random() * 70 + "%";
    s.style.animationDelay = (Math.random() * 3).toFixed(2) + "s";
    s.style.animationDuration = (2.2 + Math.random() * 2.5).toFixed(2) + "s";
    sparkles.appendChild(s);
  }

  /* =========================================================
     SCROLL-IN REVEALS
     ========================================================= */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }
  }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal-up").forEach((el) => io.observe(el));

  /* =========================================================
     SCRATCH TO REVEAL
     ========================================================= */
  const scratches = $$(".scratch");
  let revealedCount = 0;

  function drawFlake(ctx, cx, cy, size) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = 1.4;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(0, -size);
      ctx.moveTo(-size * 0.22, -size * 0.55); ctx.lineTo(0, -size * 0.38); ctx.lineTo(size * 0.22, -size * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  function setupScratch(el) {
    const c = $("canvas", el);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    let w = 0, h = 0, dpr = 1;
    let drawing = false, last = null, done = false, moves = 0, touched = false;

    function paint() {
      const r = c.getBoundingClientRect();
      if (!r.width) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cx = w / 2, cy = h / 2, R = w / 2;

      let g;
      if (ctx.createConicGradient) {
        g = ctx.createConicGradient(0.4, cx, cy);
        [[0, "#eef2f7"], [0.12, "#a9b6c6"], [0.25, "#fbfcfe"], [0.37, "#9aa9bb"],
         [0.5, "#e6ecf3"], [0.62, "#a2afc0"], [0.75, "#fafcfe"], [0.88, "#acb9c9"], [1, "#eef2f7"]]
          .forEach(([o, col]) => g.addColorStop(o, col));
      } else {
        g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
        g.addColorStop(0, "#f6f9fc"); g.addColorStop(1, "#9eadbf");
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

      // brushed-metal rings
      ctx.lineWidth = 0.6;
      for (let rr = 3; rr < R; rr += 2.6) {
        ctx.strokeStyle = `rgba(255,255,255,${0.08 + (rr % 7) / 50})`;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
      }
      // soft sheen
      const s = ctx.createRadialGradient(w * 0.34, h * 0.28, 0, w * 0.34, h * 0.28, w * 0.62);
      s.addColorStop(0, "rgba(255,255,255,.6)");
      s.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = s;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      // rim
      ctx.strokeStyle = "rgba(120,140,165,.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, R - 0.8, 0, Math.PI * 2); ctx.stroke();

      drawFlake(ctx, cx, cy, w * 0.13);
    }

    function pos(e) {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function scratch(a, b) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = w * 0.24;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.beginPath(); ctx.arc(b.x, b.y, w * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    function check() {
      if (done) return;
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const cw = c.width, ch = c.height, R = cw / 2;
      let clear = 0, total = 0;
      const step = Math.max(2, Math.round(cw / 60));
      for (let y = 0; y < ch; y += step) {
        for (let x = 0; x < cw; x += step) {
          const dx = x - R, dy = y - R;
          if (dx * dx + dy * dy > R * R * 0.92) continue; // only inside the circle
          total++;
          if (d[(y * cw + x) * 4 + 3] < 60) clear++;
        }
      }
      if (total && clear / total > 0.55) complete();
    }
    function complete() {
      if (done) return;
      done = true;
      el.classList.add("done");
      revealedCount++;
      if (revealedCount === scratches.length) allRevealed();
    }

    // hands-free reveal: wipe the foil away in a quick zig-zag, then finish
    function autoReveal() {
      if (done) return;
      if (!w) paint();
      const rows = 7, dur = 900, pts = [];
      for (let i = 0; i <= rows; i++) {
        const y = (h * (i + 0.5)) / (rows + 1);
        pts.push({ x: i % 2 ? w * 0.95 : w * 0.05, y });
      }
      const t0 = performance.now();
      let prevIdx = 0, prevPt = pts[0];
      (function anim(t) {
        if (done) return;
        const k = Math.min(1, (t - t0) / dur);
        const f = k * (pts.length - 1);
        const i = Math.min(pts.length - 2, Math.floor(f));
        const a = pts[i], b = pts[i + 1], u = f - i;
        const cur = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
        if (i !== prevIdx) { scratch(prevPt, pts[i]); prevPt = pts[i]; prevIdx = i; }
        scratch(prevPt, cur); prevPt = cur;
        if (k < 1) requestAnimationFrame(anim);
        else {
          ctx.globalCompositeOperation = "destination-out";
          ctx.fillRect(0, 0, w, h);
          ctx.globalCompositeOperation = "source-over";
          complete();
        }
      })(t0);
    }
    el._autoReveal = autoReveal;

    c.addEventListener("pointerdown", (e) => {
      if (done) return;
      e.preventDefault();
      drawing = true; touched = true;
      scratchActivity();
      try { c.setPointerCapture(e.pointerId); } catch (_) {}
      last = pos(e);
      scratch(last, last);
    });
    c.addEventListener("pointermove", (e) => {
      if (!drawing || done) return;
      scratchActivity();
      const p = pos(e);
      scratch(last, p);
      last = p;
      if (++moves % 8 === 0) check();
    });
    const end = () => { if (drawing) { drawing = false; check(); } };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("lostpointercapture", end);

    paint();
    window.addEventListener("resize", () => { if (!touched && !done) paint(); });
    document.fonts && document.fonts.ready.then(() => { if (!touched && !done) paint(); });
  }
  scratches.forEach(setupScratch);

  /* If nobody scratches for 5 s while the circles are on screen,
     reveal them by themselves, one after another. */
  const SCRATCH_IDLE = 5000;
  let scratchTimer = null, revealInView = false, autoRevealed = false;
  function armScratchTimer() {
    clearTimeout(scratchTimer);
    if (!revealInView || autoRevealed || revealedCount === scratches.length) return;
    scratchTimer = setTimeout(() => {
      if (!finished) { armScratchTimer(); return; }   // still behind the door
      autoRevealed = true;
      scratches.forEach((el, i) => setTimeout(() => el._autoReveal && el._autoReveal(), i * 380));
    }, SCRATCH_IDLE);
  }
  function scratchActivity() { armScratchTimer(); }
  new IntersectionObserver(([en]) => {
    revealInView = en.isIntersecting;
    if (revealInView) armScratchTimer(); else clearTimeout(scratchTimer);
  }, { threshold: 0.6 }).observe($("#reveal .scratch-row") || scratches[0] || $("#reveal"));
  // count the 5 s from when the page comes to rest, not while it is still moving
  window.addEventListener("scroll", () => { if (revealInView && !autoRevealed) armScratchTimer(); }, { passive: true });

  function allRevealed() {
    body.classList.add("revealed");
    celebrate();
    startCountdown();
    // resume the gentle auto-scroll after a quiet pause
    phase = 2;
    scheduleAuto(AUTO_DELAY);
  }

  /* =========================================================
     CELEBRATION — confetti, ribbons, hearts & flakes after the scratch
     ========================================================= */
  function celebrate() {
    const cv = document.createElement("canvas");
    cv.className = "confetti";
    cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    const cx = cv.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W, H;
    const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); addEventListener("resize", size);

    const COLORS = ["#ffffff", "#dfe8f3", "#bcd4ee", "#9db6d6", "#7f9cc2", "#2c4469", "#c9d3df", "#e9dcbc"];
    const KINDS = ["rect", "rect", "rect", "ribbon", "ribbon", "dot", "heart", "flake"];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const parts = [];
    const rnd = (a, b) => a + Math.random() * (b - a);

    function burst(x, y, angle, spread, n, power) {
      for (let i = 0; i < n; i++) {
        const a = angle + rnd(-spread, spread);
        const v = rnd(power * .55, power);
        parts.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          kind: KINDS[(Math.random() * KINDS.length) | 0],
          color: COLORS[(Math.random() * COLORS.length) | 0],
          s: rnd(6, 11), rot: rnd(0, 6.28), vr: rnd(-.25, .25),
          flip: rnd(0, 6.28), vf: rnd(.08, .2), life: 0, max: rnd(220, 320),
        });
      }
    }
    const k = reduce ? .35 : 1;
    // two side cannons + a centre pop, then a soft shower from the top
    burst(-10, H * .72, -Math.PI / 3, .35, 70 * k, 19);
    burst(W + 10, H * .72, -Math.PI * 2 / 3, .35, 70 * k, 19);
    burst(W / 2, H * .55, -Math.PI / 2, 1.1, 50 * k, 14);
    setTimeout(() => { for (let i = 0; i < 60 * k; i++) burst(rnd(0, W), rnd(-H * .45, -15), Math.PI / 2, .3, 1, 3); }, 450);
    setTimeout(() => {
      burst(-10, H * .8, -Math.PI / 2.6, .3, 40 * k, 17);
      burst(W + 10, H * .8, -Math.PI / 1.6, .3, 40 * k, 17);
    }, 700);
    if (navigator.vibrate) try { navigator.vibrate([40, 60, 40]); } catch (e) {}

    function heart(r) {
      cx.beginPath();
      cx.moveTo(0, r * .35);
      cx.bezierCurveTo(-r * 1.1, -r * .35, -r * .45, -r * 1.05, 0, -r * .4);
      cx.bezierCurveTo(r * .45, -r * 1.05, r * 1.1, -r * .35, 0, r * .35);
      cx.fill();
    }
    function flake(r) {
      cx.lineWidth = 1.4; cx.strokeStyle = cx.fillStyle;
      for (let i = 0; i < 6; i++) {
        cx.rotate(Math.PI / 3);
        cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(0, -r);
        cx.moveTo(0, -r * .55); cx.lineTo(r * .25, -r * .78);
        cx.moveTo(0, -r * .55); cx.lineTo(-r * .25, -r * .78);
        cx.stroke();
      }
    }

    function tick() {
      cx.clearRect(0, 0, W, H);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life++;
        p.vx *= .985; p.vy = p.vy * .985 + .22;
        if (p.vy > 3.2) p.vy = 3.2;                      // flutter, not fall
        p.x += p.vx + Math.sin(p.life * .05 + p.flip) * .6;
        p.y += p.vy; p.rot += p.vr; p.flip += p.vf;
        const fade = Math.min(1, (p.max - p.life) / 40);
        if (fade <= 0 || p.y > H + 30) { parts.splice(i, 1); continue; }
        cx.save();
        cx.globalAlpha = fade;
        cx.translate(p.x, p.y); cx.rotate(p.rot);
        cx.fillStyle = p.color;
        if (p.color === "#ffffff") { cx.shadowColor = "rgba(44,68,105,.35)"; cx.shadowBlur = 3; }
        const sy = Math.cos(p.flip);                      // 3D tumble
        if (p.kind === "rect") { cx.scale(1, sy); cx.fillRect(-p.s / 2, -p.s * .3, p.s, p.s * .6); }
        else if (p.kind === "ribbon") {
          cx.scale(1, sy); cx.beginPath();
          cx.moveTo(-p.s * .9, 0);
          cx.quadraticCurveTo(-p.s * .3, -p.s * .6, 0, 0);
          cx.quadraticCurveTo(p.s * .3, p.s * .6, p.s * .9, 0);
          cx.lineWidth = 2.6; cx.strokeStyle = p.color; cx.stroke();
        }
        else if (p.kind === "dot") { cx.beginPath(); cx.arc(0, 0, p.s * .3, 0, 6.28); cx.fill(); }
        else if (p.kind === "heart") { cx.scale(Math.abs(sy) * .4 + .6, 1); heart(p.s * .75); }
        else flake(p.s * .8);
        cx.restore();
      }
      if (parts.length) requestAnimationFrame(tick);
      else { removeEventListener("resize", size); cv.remove(); }
    }
    requestAnimationFrame(tick);
  }

  /* =========================================================
     COUNTDOWN — 7 Jan 2027, 6:00 PM Cairo (UTC+2)
     ========================================================= */
  const TARGET = Date.UTC(2027, 0, 7, 16, 0, 0);
  const cd = { d: $("#cdD"), h: $("#cdH"), m: $("#cdM"), s: $("#cdS") };
  let cdTimer = null;
  const pad = (n) => String(n).padStart(2, "0");
  function renderCountdown() {
    let diff = Math.max(0, TARGET - Date.now());
    const d = Math.floor(diff / 864e5); diff -= d * 864e5;
    const h = Math.floor(diff / 36e5); diff -= h * 36e5;
    const m = Math.floor(diff / 6e4); diff -= m * 6e4;
    const s = Math.floor(diff / 1e3);
    cd.d.textContent = pad(d);
    cd.h.textContent = pad(h);
    cd.m.textContent = pad(m);
    cd.s.textContent = pad(s);
  }
  function startCountdown() {
    if (cdTimer) return;
    renderCountdown();
    cdTimer = setInterval(renderCountdown, 1000);
  }
  renderCountdown();

  /* =========================================================
     AUTO SCROLL
     - 5 s after the door opens with no user scroll → glide down
     - any touch / wheel / key stops it
     - pauses at the scratch section until all three are revealed
     - after the reveal, 5 s of stillness → glides to the end
     ========================================================= */
  const AUTO_DELAY = 5000;
  const SPEED = 42; // px per second
  let phase = 1;            // 1 = before reveal, 2 = after reveal
  let userTookOver = false; // phase 1 only
  let autoOn = false, idleTimer = null, rafId = 0, lastTs = 0, posY = 0;

  function scheduleAuto(ms) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(startAuto, ms);
  }
  function stopPoint() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (phase === 1) {
      const r = $("#reveal");
      const target = r.offsetTop + r.offsetHeight / 2 - window.innerHeight / 2;
      return Math.max(0, Math.min(max, target));
    }
    return max;
  }
  function startAuto() {
    if (autoOn || !finished || reduceMotion) return;
    if (phase === 1 && userTookOver) return;
    posY = window.scrollY;
    if (posY >= stopPoint() - 2) return;
    autoOn = true;
    lastTs = 0;
    rafId = requestAnimationFrame(step);
  }
  function step(ts) {
    if (!autoOn) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(64, ts - lastTs) / 1000;
    lastTs = ts;
    posY += SPEED * dt;
    const limit = stopPoint();
    if (posY >= limit) {
      window.scrollTo(0, limit);
      stopAuto();
      return;
    }
    window.scrollTo(0, posY);
    rafId = requestAnimationFrame(step);
  }
  function stopAuto() {
    autoOn = false;
    cancelAnimationFrame(rafId);
  }
  function onUser() {
    if (!finished) return;
    if (autoOn) stopAuto();
    if (phase === 1) {
      userTookOver = true;
      clearTimeout(idleTimer);
    } else {
      scheduleAuto(AUTO_DELAY);
    }
  }
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach((ev) =>
    window.addEventListener(ev, onUser, { passive: true })
  );
  // scrollbar drags / momentum: a scroll we didn't make
  window.addEventListener("scroll", () => {
    if (autoOn && Math.abs(window.scrollY - posY) > 4) onUser();
  }, { passive: true });
})();
