(() => {
  "use strict";

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const timeEl = $("time"), hmsEl = $("hms"), msEl = $("ms"), lapTimeEl = $("lapTime"), stateEl = $("state");
  const startBtn = $("startBtn"), lapBtn = $("lapBtn"), resetBtn = $("resetBtn");
  const micBtn = $("micBtn"), micLabel = $("micLabel"), heardEl = $("heard"), noteEl = $("note");
  const lapsEl = $("laps"), lapsSection = $("lapsSection"), copyBtn = $("copyBtn");
  const progressEl = $("progress"), lapProgressEl = $("lapProgress"), toastEl = $("toast");

  // ---------- Dial setup ----------
  const R_OUTER = 128, R_INNER = 114;
  const C_OUTER = 2 * Math.PI * R_OUTER, C_INNER = 2 * Math.PI * R_INNER;
  progressEl.style.strokeDasharray = `${C_OUTER}`;
  lapProgressEl.style.strokeDasharray = `${C_INNER}`;
  (function drawTicks() {
    const g = $("ticks"), ns = "http://www.w3.org/2000/svg";
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * 2 * Math.PI, major = i % 5 === 0;
      const r1 = 142, r2 = major ? 150 : 147;
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", 150 + r1 * Math.cos(a));
      line.setAttribute("y1", 150 + r1 * Math.sin(a));
      line.setAttribute("x2", 150 + r2 * Math.cos(a));
      line.setAttribute("y2", 150 + r2 * Math.sin(a));
      line.setAttribute("class", major ? "tick major" : "tick");
      g.appendChild(line);
    }
  })();

  // ---------- Stopwatch state ----------
  let running = false;
  let accumulated = 0;      // ms banked while paused
  let startedAt = 0;        // performance.now() when last started
  let laps = [];            // cumulative times (ms) at each lap

  const now = () => performance.now();
  const elapsed = () => accumulated + (running ? now() - startedAt : 0);
  const lastLapTotal = () => (laps.length ? laps[laps.length - 1] : 0);

  function fmt(ms, withCs = true) {
    const totalCs = Math.floor(ms / 10);
    const cs = totalCs % 100;
    const totalS = Math.floor(totalCs / 100);
    const s = totalS % 60, m = Math.floor(totalS / 60) % 60, h = Math.floor(totalS / 3600);
    const p = (n) => String(n).padStart(2, "0");
    const main = h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
    return withCs ? { main, cs: `.${p(cs)}` } : main;
  }
  const fmtFull = (ms) => { const f = fmt(ms); return f.main + f.cs; };

  // ---------- Actions ----------
  function start() {
    if (running) return false;
    running = true;
    startedAt = now();
    afterChange();
    return true;
  }
  function pause() {
    if (!running) return false;
    accumulated += now() - startedAt;
    running = false;
    afterChange();
    return true;
  }
  function lap() {
    if (!running) return false;
    laps.push(elapsed());
    renderLaps();
    afterChange();
    return true;
  }
  function reset() {
    if (!running && accumulated === 0 && !laps.length) return false;
    running = false;
    accumulated = 0;
    laps = [];
    renderLaps();
    afterChange();
    return true;
  }
  const toggle = () => (running ? pause() : start());

  function afterChange() {
    document.body.classList.toggle("running", running);
    document.body.classList.toggle("paused", !running && elapsed() > 0);
    stateEl.textContent = running ? "Running" : elapsed() > 0 ? "Paused" : "Ready";
    startBtn.textContent = running ? "Stop" : elapsed() > 0 ? "Resume" : "Start";
    startBtn.classList.toggle("stop", running);
    lapBtn.disabled = !running;
    resetBtn.disabled = running || (elapsed() === 0 && !laps.length);
    document.body.classList.remove("flash");
    void document.body.offsetWidth;
    document.body.classList.add("flash");
    updateWakeLock();
    save();
    render();
  }

  // ---------- Render ----------
  function render() {
    const t = elapsed();
    const f = fmt(t);
    hmsEl.textContent = f.main;
    timeEl.classList.toggle("long", t >= 3600000);
    msEl.textContent = f.cs;
    const lapT = t - lastLapTotal();
    lapTimeEl.innerHTML = laps.length ? `Lap ${laps.length + 1} · ${fmtFull(lapT)}` : "&nbsp;";
    progressEl.style.strokeDashoffset = `${C_OUTER * (1 - (t % 60000) / 60000)}`;
    // Inner ring: current lap relative to the previous lap's split
    const prevSplit = laps.length ? laps[laps.length - 1] - (laps[laps.length - 2] || 0) : 0;
    const frac = prevSplit ? Math.min(lapT / prevSplit, 1) : 0;
    lapProgressEl.style.strokeDashoffset = `${C_INNER * (1 - frac)}`;
    const cur = lapsEl.querySelector("li.current .split");
    if (cur) cur.textContent = fmtFull(lapT);
    const curTot = lapsEl.querySelector("li.current .total");
    if (curTot) curTot.textContent = fmtFull(t);
  }
  function loop() { render(); requestAnimationFrame(loop); }

  function renderLaps() {
    lapsSection.hidden = laps.length === 0;
    const splits = laps.map((t, i) => t - (laps[i - 1] || 0));
    let best = -1, worst = -1;
    if (splits.length >= 2) {
      best = splits.indexOf(Math.min(...splits));
      worst = splits.indexOf(Math.max(...splits));
    }
    const rows = [`<li class="current"><span class="n">${laps.length + 1}</span><span class="split"></span><span class="total"></span></li>`];
    for (let i = splits.length - 1; i >= 0; i--) {
      const cls = i === best ? "best" : i === worst ? "worst" : "";
      rows.push(`<li class="${cls}"><span class="n">${i + 1}</span><span class="split">${fmtFull(splits[i])}</span><span class="total">${fmtFull(laps[i])}</span></li>`);
    }
    lapsEl.innerHTML = rows.join("");
    fitLaps();
    lapsEl.scrollTop = 0; // newest lap is at the top: keep it in view
  }

  // Size lap rows to the space they have: grow while there is room, shrink as
  // laps are added, and once rows hit the minimum size let the list scroll.
  const LAP_MIN_FS = 15, LAP_MAX_FS = 64, ROW_EM = 2.3;
  function fitLaps() {
    if (lapsSection.hidden) return;
    const rows = laps.length + 1;
    const h = lapsEl.clientHeight, w = lapsEl.clientWidth;
    if (!h || !w) return;
    const widthEm = elapsed() >= 3600000 ? 18.5 : 15.5; // widest row content, in em
    const byHeight = (h - rows) / (rows * ROW_EM);
    const byWidth = w / widthEm;
    const fs = Math.max(LAP_MIN_FS, Math.min(LAP_MAX_FS, byHeight, byWidth));
    lapsEl.style.setProperty("--lap-fs", `${Math.floor(fs * 10) / 10}px`);
  }
  new ResizeObserver(fitLaps).observe(lapsEl);

  copyBtn.addEventListener("click", async () => {
    const lines = laps.map((t, i) => `Lap ${i + 1}\t${fmtFull(t - (laps[i - 1] || 0))}\t${fmtFull(t)}`);
    try { await navigator.clipboard.writeText(lines.join("\n")); toast("Laps copied"); }
    catch { toast("Copy failed"); }
  });

  // ---------- Persistence ----------
  const KEY = "voice-stopwatch-v1";
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ elapsed: elapsed(), running, laps, at: Date.now() }));
    } catch {}
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!s) return;
      laps = Array.isArray(s.laps) ? s.laps : [];
      accumulated = s.elapsed + (s.running ? Date.now() - s.at : 0);
      if (s.running) { running = true; startedAt = now(); }
    } catch {}
  }
  window.addEventListener("pagehide", save);

  // ---------- Feedback ----------
  let audioCtx;
  function beep(freq, dur = 0.09) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      const t = audioCtx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch {}
  }
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1100);
  }

  let wakeLock = null;
  async function updateWakeLock() {
    try {
      if (running && !wakeLock && "wakeLock" in navigator) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      } else if (!running && wakeLock) {
        await wakeLock.release(); wakeLock = null;
      }
    } catch {}
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") updateWakeLock();
  });

  // ---------- Command dispatch ----------
  const COMMANDS = {
    start:  { words: ["go", "start", "begin", "resume", "continue", "unpause"], run: start, msg: "Go", tone: 880 },
    stop:   { words: ["stop", "pause", "halt", "hold", "freeze", "wait"],       run: pause, msg: "Stopped", tone: 440 },
    lap:    { words: ["lap", "laps", "lab", "lapse", "split", "mark", "next"],  run: lap,   msg: "Lap", tone: 660 },
    reset:  { words: ["reset", "clear", "zero"],                                run: reset, msg: "Reset", tone: 330 },
    restart:{ words: ["restart"],                                               run: () => { reset(); return start(); }, msg: "Restart", tone: 990 },
  };
  const WORD_TO_CMD = new Map();
  for (const [name, c] of Object.entries(COMMANDS)) for (const w of c.words) WORD_TO_CMD.set(w, name);

  let lastCmd = { name: "", at: 0 };
  function dispatch(name, source) {
    const t = now();
    if (source === "voice" && name === lastCmd.name && t - lastCmd.at < 800) return; // de-dupe echoes
    lastCmd = { name, at: t };
    const c = COMMANDS[name];
    const did = c.run();
    if (did) {
      beep(c.tone);
      if (source === "voice") toast(c.msg);
    }
  }

  // ---------- Buttons & keyboard ----------
  startBtn.addEventListener("click", () => toggle());
  lapBtn.addEventListener("click", () => lap());
  resetBtn.addEventListener("click", () => reset());
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === " ") { e.preventDefault(); running ? lap() : start(); }   // Space: lap (starts if stopped)
    else if (k === "enter" || k === "s") { e.preventDefault(); toggle(); }
    else if (k === "l") lap();
    else if (k === "r") { if (!running) reset(); }
    else if (k === "m") toggleMic();
  });

  // ---------- Speech recognition ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recog = null, wantListening = false, consumed = new Map(), restartTimer;

  const normalize = (s) => s.toLowerCase().replace(/[^a-z\s']/g, " ").split(/\s+/).filter(Boolean);

  function setMicUI(state, label) {
    micBtn.classList.remove("on", "error", "hearing");
    if (state) micBtn.classList.add(state);
    micBtn.setAttribute("aria-pressed", String(state === "on"));
    micLabel.textContent = label;
  }

  function showHeard(words) {
    heardEl.innerHTML = words
      .slice(-10)
      .map((w) => (WORD_TO_CMD.has(w) ? `<span class="cmd">${w}</span>` : w))
      .join(" ") || "—";
  }

  function createRecognizer() {
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.lang = navigator.language && navigator.language.startsWith("en") ? navigator.language : "en-US";

    r.onstart = () => { consumed = new Map(); setMicUI("on", "Listening"); };
    r.onsoundstart = () => micBtn.classList.add("hearing");
    r.onsoundend = () => micBtn.classList.remove("hearing");

    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const words = normalize(res[0].transcript);
        showHeard(words);
        // Act on interim results as soon as a command word appears: lowest latency.
        const from = consumed.get(i) || 0;
        for (let w = from; w < words.length; w++) {
          const cmd = WORD_TO_CMD.get(words[w]);
          if (cmd) dispatch(cmd, "voice");
        }
        consumed.set(i, Math.max(from, words.length));
      }
    };

    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantListening = false;
        setMicUI("error", "Mic blocked");
        setNote("Microphone access was denied. Allow it in your browser's site settings and try again.", true);
      } else if (e.error === "network") {
        setNote("Speech recognition needs a network connection in this browser.", true);
      } else {
        setNote(`Speech error: ${e.error}`, true);
      }
    };

    r.onend = () => {
      micBtn.classList.remove("hearing");
      if (wantListening) {
        clearTimeout(restartTimer);
        restartTimer = setTimeout(() => { try { r.start(); } catch {} }, 150);
      } else if (!micBtn.classList.contains("error")) {
        setMicUI("", "Enable voice");
      }
    };
    return r;
  }

  function setNote(text, warn) {
    noteEl.innerHTML = text;
    noteEl.classList.toggle("warn", !!warn);
  }

  function toggleMic() {
    if (!SR) return;
    if (wantListening) {
      wantListening = false;
      clearTimeout(restartTimer);
      try { recog.stop(); } catch {}
      setMicUI("", "Enable voice");
      return;
    }
    recog = recog || createRecognizer();
    wantListening = true;
    setMicUI("on", "Starting…");
    try { recog.start(); } catch {}
    beep(0, 0.001); // unlock audio on user gesture
  }

  if (!SR) {
    micBtn.disabled = true;
    setMicUI("error", "Voice unsupported");
    setNote("Voice control needs Chrome, Edge or Safari. Buttons and keyboard (<kbd>Space</kbd>, <kbd>Enter</kbd>, <kbd>R</kbd>) still work.", true);
  } else {
    micBtn.addEventListener("click", toggleMic);
  }

  // ---------- Boot ----------
  load();
  renderLaps();
  afterChange();
  document.body.classList.remove("flash");
  requestAnimationFrame(loop);
})();
