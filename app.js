{
const D = window.DATA;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DAY = 86400000;

/* ---------- storage (works even if the browser blocks it) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("zw." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("zw." + k, JSON.stringify(v)); } catch {} },
};
const S = Object.assign({ voiceA: "", voiceB: "", showPy: false, showEn: false, cardDir: "zh", deck: "H", tr: "es", dRate: 0.9, rRate: 0.9, lRate: 0.8 }, store.get("settings", {}));
const saveS = () => store.set("settings", S);
let cards = store.get("cards", {});      // id -> {b: box, d: due ms}
// Older versions used ids "v0", "v1"…; move that progress to the new "w:<word>" ids.
if (Object.keys(cards).some((k) => /^v\d+$/.test(k))) {
  for (const k of Object.keys(cards)) { const m = k.match(/^v(\d+)$/); if (m && D.legacy[+m[1]]) { cards["w:" + D.legacy[+m[1]]] = cards[k]; delete cards[k]; } }
  store.set("cards", cards);
}
let scores = store.get("scores", {});    // exercise id -> best %
let myVideos = store.get("videos", []);

/* ---------- speech ---------- */
const NOVELTY = /eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|bad news|bells|boing|bubbles|cellos|wobble|good news|jester|organ|superstar|trinoids|whisper|zarvox/i;
const TTS = {
  voices: [], token: 0,
  load() {
    if (!("speechSynthesis" in window)) return;
    const all = speechSynthesis.getVoices();
    this.voices = all.filter((v) => /^zh[-_](CN|Hans)/i.test(v.lang) || /^cmn/i.test(v.lang))
      .sort((a, b) => this.score(b) - this.score(a));
  },
  score(v) {
    const n = (v.name + " " + v.voiceURI).toLowerCase();
    return (/premium/.test(n) ? 30 : 0) + (/enhanced|增强|neural|natural/.test(n) ? 20 : 0) + (/siri/.test(n) ? 10 : 0) + (NOVELTY.test(v.name) ? -50 : 0) + (v.localService ? 1 : 0);
  },
  label(v) { return v.name + (/premium/i.test(v.voiceURI + v.name) ? " (Premium)" : /enhanced/i.test(v.voiceURI + v.name) ? " (Enhanced)" : ""); },
  pick(name, fallbackIndex = 0) { return this.voices.find((v) => v.name === name) || this.voices[fallbackIndex] || this.voices[0] || null; },
  stop() { this.token++; try { speechSynthesis.cancel(); } catch {} },
  // items: [{text, speaker}] ; speaks one by one so we can highlight
  play(items, { rate = 1, start = 0, onItem, onDone } = {}) {
    this.stop();
    if (!("speechSynthesis" in window)) { alertBox("This browser can't speak Chinese text."); return; }
    if (!this.voices.length) this.load();
    const tk = this.token;
    const vA = this.pick(S.voiceA, 0), vB = this.pick(S.voiceB, 1);
    const next = (i) => {
      if (tk !== this.token) return;
      if (i >= items.length) { onDone && onDone(true); return; }
      onItem && onItem(i);
      const u = new SpeechSynthesisUtterance(items[i].text);
      const v = items[i].speaker === "B" ? vB : vA;
      if (v) u.voice = v;
      u.lang = (v && v.lang) || "zh-CN";
      u.rate = rate;
      u.pitch = items[i].speaker === "B" && vB === vA ? 1.25 : 1;
      u.onend = () => setTimeout(() => next(i + 1), items[i].pause || 250);
      u.onerror = (e) => { if (tk === this.token && e.error !== "interrupted" && e.error !== "canceled") next(i + 1); };
      speechSynthesis.speak(u);
    };
    next(start);
  },
  say(text, rate = 0.9) { this.play([{ text }], { rate }); },
};
if ("speechSynthesis" in window) { TTS.load(); speechSynthesis.onvoiceschanged = () => TTS.load(); }

/* ---------- helpers ---------- */
const ruby = (s, on) => on ? [...s.zh].map((c, i) => s.py[i] ? `<ruby>${esc(c)}<rt>${esc(s.py[i])}</rt></ruby>` : esc(c)).join("") : esc(s.zh);
const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  speak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
};
const speedChips = (cur, key, opts = [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2]) =>
  `<div class="row chips">${opts.map((r) => `<button class="chip ${Math.abs(r - cur) < 0.001 ? "on" : ""}" data-rate="${r}" data-key="${key}">${r.toFixed(1)}×</button>`).join("")}</div>`;
const quizHTML = (qs, ans, checked) => qs.map((q, i) => `
  <div class="q"><div class="qt zh">${i + 1}. ${esc(q.q)}</div>
  ${q.o.map((o, j) => {
    let c = ans[i] === j ? "sel" : "";
    if (checked) c = j === q.a ? "right" : ans[i] === j ? "wrong" : "";
    return `<button class="opt zh ${c}" data-q="${i}" data-o="${j}" ${checked ? "disabled" : ""}><b>${"ABCD"[j]}</b><span>${esc(o)}</span></button>`;
  }).join("")}</div>`).join("");
let alertTimer;
function alertBox(msg) {
  let el = $("#toast");
  el.textContent = msg; el.hidden = false;
  clearTimeout(alertTimer); alertTimer = setTimeout(() => (el.hidden = true), 3500);
}

/* ---------- flashcards (spaced repetition, Leitner boxes) ---------- */
const INTERVAL = [0, 1, 2, 4, 8, 16, 32]; // days per box
const NEW_PER_DAY = 10;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
let queue = null, flipped = false, extra = false;
const DECKS = ["H", 4, 5, 6];
const deckName = (l) => (l === "H" ? "Historia" : "HSK " + l);
// "H" = words from completed history missions; they enter the deck already studied, so there are no "new" ones.
const histWord = (w) => ({ id: w.id, lvl: "H", h: w.h, p: w.p, e: S.tr === "en" ? w.en : w.es, ex: w.ex || { zh: "", py: [] }, exE: "" });
const deckWords = (l = S.deck) => (l === "H" ? D.jwords.filter((w) => G.learned.includes(w.id)).map(histWord) : D.vocab.filter((v) => v.lvl === l));
const findWord = (id) => D.vocab.find((x) => x.id === id) || (D.jwords.find((x) => x.id === id) ? histWord(D.jwords.find((x) => x.id === id)) : null);
const newKey = (l) => "newToday" + l;
const dueCount = (l) => { const now = Date.now(); return deckWords(l).filter((v) => cards[v.id] && cards[v.id].d <= now).length; };
function buildQueue() {
  const now = Date.now();
  const due = deckWords().filter((v) => cards[v.id] && cards[v.id].d <= now).sort((a, b) => cards[a.id].d - cards[b.id].d);
  const nt = store.get(newKey(S.deck), { date: "", n: 0 });
  const left = Math.max(0, NEW_PER_DAY - (nt.date === today() ? nt.n : 0));
  const fresh = deckWords().filter((v) => !cards[v.id]).slice(0, extra ? 10 : left);
  queue = [...due, ...fresh].map((v) => v.id);
  if (extra && !queue.length) queue = deckWords().sort(() => Math.random() - 0.5).slice(0, 10).map((v) => v.id);
}
function grade(ok) {
  const id = queue.shift();
  const c = cards[id];
  const lvl = (findWord(id) || {}).lvl || S.deck;
  onReview();
  if (!c) { const nt = store.get(newKey(lvl), { date: "", n: 0 }); store.set(newKey(lvl), { date: today(), n: (nt.date === today() ? nt.n : 0) + 1 }); }
  if (ok) { const b = Math.min(6, (c ? c.b : 0) + 1); cards[id] = { b, d: Date.now() + INTERVAL[b] * DAY - 3600000 }; }
  else { cards[id] = { b: 1, d: Date.now() }; queue.splice(Math.min(3, queue.length), 0, id); }
  store.set("cards", cards);
  flipped = false; renderCards();
}
function deckBar() {
  const words = deckWords(), n = words.length, cnt = [0, 0, 0];
  words.forEach((v) => { const c = cards[v.id]; cnt[!c ? 0 : c.b >= 4 ? 2 : 1]++; });
  return `<div class="deckbar" role="img" aria-label="${cnt[2]} known, ${cnt[1]} learning, ${cnt[0]} new">
    <span style="width:${cnt[2] / n * 100}%;background:var(--jade)"></span><span style="width:${cnt[1] / n * 100}%;background:var(--gold)"></span></div>
    <div class="legend"><span><i style="background:var(--jade)"></i>${cnt[2]} known</span><span><i style="background:var(--gold)"></i>${cnt[1]} learning</span><span><i style="background:var(--line)"></i>${cnt[0]} new</span></div>`;
}
function renderCards() {
  if (!queue) buildQueue();
  const v = findWord(queue[0]);
  const zhFront = S.cardDir === "zh";
  let card;
  if (!v && S.deck === "H" && !G.learned.length) {
    card = `<div class="alldone"><div class="big serif">史</div><h3>Tu mazo «Historia» está vacío</h3><p class="sub">Las palabras de cada misión que completes aparecerán aquí para repasarlas.</p><a class="btn primary" href="#map">Ir al camino</a></div>`;
  } else if (!v) {
    card = `<div class="alldone"><div class="big serif">好</div><h3>All done for today</h3><p class="sub">Come back tomorrow for the next review. Cards you know well come back less often.</p>
      <button class="btn primary" id="more">Practise 10 more</button></div>`;
  } else {
    const long = v.h.length > 2;
    const tzg = `<div class="tzg ${long ? "wide" : ""}"><span class="hanzi serif ${long ? "long" : ""}">${esc(v.h)}</span></div>`;
    const front = zhFront ? tzg : `<div class="front-en">${esc(v.e)}</div>`;
    const back = `${tzg}<div class="p">${esc(v.p)}</div><div class="mean">${esc(v.e)}</div>
      <div class="ex"><div class="zh">${ruby(v.ex, S.showPy)}</div><div class="en">${esc(v.exE)}</div></div>`;
    card = `<div class="card ${flipped ? "flipped" : ""}" id="card" role="button" aria-label="Flip card">
      <button class="iconbtn say" id="sayword" aria-label="Listen">${ICON.speak}</button>
      ${flipped ? back : front}${flipped ? "" : '<div class="hint">Tap the card to see the answer</div>'}</div>
      <div class="row">${flipped
        ? `<button class="btn wide" id="again">Again</button><button class="btn jade wide" id="good">Got it</button>`
        : `<button class="btn wide" id="flip">Show answer</button>`}</div>`;
  }
  $("#view").innerHTML = `<section class="view wrap">
    <h2>Flashcards</h2>
    <div class="seg" role="tablist" aria-label="HSK level">${DECKS.map((l) => { const d = dueCount(l); return `<button role="tab" aria-selected="${l === S.deck}" class="${l === S.deck ? "on" : ""}" data-deck="${l}">${deckName(l)}${d ? `<i>${d}</i>` : ""}</button>`; }).join("")}</div>
    <p class="sub">${S.deck === "H" ? `${deckWords().length} palabras de tus misiones` : `${deckWords().length} palabras · ${deckName(S.deck)}`} · ${queue.length} para repasar ahora</p>
    ${deckBar()}
    <div class="row" style="margin-top:14px">
      <button class="chip ${zhFront ? "on" : ""}" data-dir="zh">汉字 → English</button>
      <button class="chip ${!zhFront ? "on" : ""}" data-dir="en">English → 汉字</button>
      <label class="toggle" style="margin-left:auto"><input type="checkbox" id="py" ${S.showPy ? "checked" : ""}> Pinyin</label>
    </div>
    ${card}</section>`;
  const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  on("#card", (e) => { if (e.target.closest("#sayword")) return; if (!flipped) { flipped = true; renderCards(); } });
  on("#flip", () => { flipped = true; renderCards(); });
  on("#again", () => grade(false));
  on("#good", () => grade(true));
  on("#sayword", () => { if (!zhFront && !flipped) return alertBox("Flip the card first."); TTS.play([{ text: v.h.replace("…", "，") }, { text: v.ex.zh }], { rate: 0.85 }); });
  on("#more", () => { extra = true; buildQueue(); renderCards(); });
  document.querySelectorAll("[data-deck]").forEach((b) => (b.onclick = () => { S.deck = b.dataset.deck === "H" ? "H" : +b.dataset.deck; saveS(); queue = null; extra = false; flipped = false; renderCards(); }));
  document.querySelectorAll("[data-dir]").forEach((b) => (b.onclick = () => { S.cardDir = b.dataset.dir; saveS(); flipped = false; renderCards(); }));
  on("#py", () => { S.showPy = $("#py").checked; saveS(); renderCards(); });
}

/* ---------- shared player for dialogues & readings ---------- */
function wirePlayer(items, rateKey, rerender) {
  let playing = false;
  const btn = $("#playall");
  const mark = (i) => {
    document.querySelectorAll(".now").forEach((e) => e.classList.remove("now"));
    const el = document.querySelector(`[data-i="${i}"]`);
    if (el) { el.classList.add("now"); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  };
  const done = () => { playing = false; btn.innerHTML = ICON.play + " Play all"; document.querySelectorAll(".now").forEach((e) => e.classList.remove("now")); };
  btn.onclick = () => {
    if (playing) { TTS.stop(); return done(); }
    playing = true; btn.innerHTML = ICON.stop + " Stop";
    TTS.play(items, { rate: S[rateKey], onItem: mark, onDone: done });
  };
  document.querySelectorAll("[data-i]").forEach((el) => (el.onclick = () => {
    const i = +el.dataset.i; playing = false; btn.innerHTML = ICON.play + " Play all";
    TTS.play([items[i]], { rate: S[rateKey], onItem: mark, onDone: done });
  }));
  document.querySelectorAll("[data-rate]").forEach((b) => (b.onclick = () => { S[b.dataset.key] = +b.dataset.rate; saveS(); TTS.stop(); rerender(); }));
  ["py", "en"].forEach((k) => { const el = $("#t" + k); if (el) el.onchange = () => { S[k === "py" ? "showPy" : "showEn"] = el.checked; saveS(); TTS.stop(); rerender(); }; });
}
const svg = (s) => s.replace("<svg", '<svg width="20" height="20"');

/* ---------- dialogues ---------- */
function renderDialogues() {
  $("#view").innerHTML = `<section class="view wrap"><h2>Dialogues</h2><p class="sub">Everyday conversations. Tap any line to hear it.</p>
  <ul class="list">${D.dialogues.map((d) => `<li><a class="item" href="#dialogue-${d.id.slice(1)}">
    <div class="body"><div class="big zh">${esc(d.title)}</div><div class="en">${esc(d.titleEn)} · ${d.lines.length} lines</div></div><span class="chev">›</span></a></li>`).join("")}</ul></section>`;
}
function renderDialogue(n) {
  const d = D.dialogues[n]; if (!d) return go("dialogues");
  const items = d.lines.map((l) => ({ text: l.zh, speaker: l.s, pause: 450 }));
  $("#view").innerHTML = `<section class="view wrap"><a class="back" href="#dialogues">‹ Dialogues</a>
    <h2 class="zh">${esc(d.title)}</h2><p class="sub">${esc(d.titleEn)}. ${esc(d.scene)}</p>
    <div class="player"><div class="row"><button class="btn primary" id="playall">${svg(ICON.play)} Play all</button>
      <label class="toggle"><input type="checkbox" id="tpy" ${S.showPy ? "checked" : ""}> Pinyin</label>
      <label class="toggle"><input type="checkbox" id="ten" ${S.showEn ? "checked" : ""}> English</label></div>
      <div style="margin-top:8px">${speedChips(S.dRate, "dRate")}</div></div>
    <div class="bubbles">${d.lines.map((l, i) => `<div class="bub ${l.s} s" data-i="${i}">
      <div class="who">${esc(d.speakers[l.s])}</div><div class="zh">${ruby(l, S.showPy)}</div>${S.showEn ? `<div class="en">${esc(l.en)}</div>` : ""}</div>`).join("")}</div>
  </section>`;
  $("#playall").innerHTML = svg(ICON.play) + " Play all";
  wirePlayer(items, "dRate", () => renderDialogue(n));
}

/* ---------- reading ---------- */
function renderReadings() {
  $("#view").innerHTML = `<section class="view wrap"><h2>Reading</h2><p class="sub">Short texts at HSK 4–5 level, each with questions.</p>
  <ul class="list">${D.readings.map((r, i) => { const sc = scores[r.id]; return `<li><a class="item" href="#reading-${i}">
    <div class="body"><div class="big zh">${esc(r.title)}</div><div class="en">${esc(r.titleEn)}</div></div>
    ${sc != null ? `<span class="badge ${sc >= 75 ? "ok" : "red"}">${sc}%</span>` : ""}<span class="chev">›</span></a></li>`; }).join("")}</ul></section>`;
}
const quizState = {};
function renderReading(n) {
  const r = D.readings[n]; if (!r) return go("reading");
  const st = quizState[r.id] || (quizState[r.id] = { ans: {}, checked: false });
  let k = 0; const items = [];
  const paras = r.paragraphs.map((p) => `<p>${p.map((s) => { items.push({ text: s.zh }); return `<span class="s" data-i="${k++}">${ruby(s, S.showPy)}</span>`; }).join("")}</p>`).join("");
  const right = r.questions.filter((q, i) => st.ans[i] === q.a).length;
  $("#view").innerHTML = `<section class="view wrap"><a class="back" href="#reading">‹ Reading</a>
    <h2 class="zh">${esc(r.title)}</h2><p class="sub">${esc(r.titleEn)}. Tap a sentence to hear it.</p>
    <div class="player"><div class="row"><button class="btn primary" id="playall"></button>
      <label class="toggle"><input type="checkbox" id="tpy" ${S.showPy ? "checked" : ""}> Pinyin</label></div>
      <div style="margin-top:8px">${speedChips(S.rRate, "rRate")}</div></div>
    <div class="text zh ${S.showPy ? "py" : ""}" style="margin-top:16px">${paras}</div>
    <h3>Key words</h3><div class="notes">${r.notes.map((x) => `<span class="w zh">${esc(x.w)}</span><span class="pp">${esc(x.p)}</span><span>${esc(x.e)}</span>`).join("")}</div>
    <h3>Questions</h3>
    ${st.checked ? `<div class="result ${right / r.questions.length < 0.75 ? "low" : ""}"><strong>${right} / ${r.questions.length}</strong> correct</div>` : ""}
    <div id="quiz">${quizHTML(r.questions, st.ans, st.checked)}</div>
    <div class="row">${st.checked ? `<button class="btn wide" id="retry">Try again</button>` : `<button class="btn primary wide" id="check">Check answers</button>`}</div>
  </section>`;
  $("#playall").innerHTML = svg(ICON.play) + " Play all";
  wirePlayer(items, "rRate", () => renderReading(n));
  wireQuiz(st, r.questions, r.id, () => renderReading(n));
}
function wireQuiz(st, qs, id, rerender, onChecked) {
  document.querySelectorAll(".opt").forEach((b) => (b.onclick = () => { st.ans[+b.dataset.q] = +b.dataset.o; const y = scrollY; rerender(); scrollTo(0, y); }));
  const c = $("#check"); if (c) c.onclick = () => {
    if (Object.keys(st.ans).length < qs.length) return alertBox("Answer every question first.");
    st.checked = true;
    const pct = Math.round(qs.filter((q, i) => st.ans[i] === q.a).length / qs.length * 100);
    scores[id] = Math.max(scores[id] || 0, pct); store.set("scores", scores);
    onChecked && onChecked(pct);
    const y = scrollY; rerender(); scrollTo(0, y);
  };
  const t = $("#retry"); if (t) t.onclick = () => { st.ans = {}; st.checked = false; st.msg = ""; rerender(); };
}

/* ---------- listening (speed adapts to your results) ---------- */
const LEVEL = (r) => r < 0.75 ? "Slow" : r < 0.95 ? "Learner" : r < 1.05 ? "Natural" : "Fast";
function renderListenings() {
  $("#view").innerHTML = `<section class="view wrap"><h2>Listening</h2>
  <p class="sub">Listen first, answer, then read the transcript. Your speed adjusts to your scores.</p>
  <div class="speedbox"><div class="lvl"><span><span class="num">${S.lRate.toFixed(2)}×</span></span><span class="badge red">${LEVEL(S.lRate)}</span></div>
    <div class="small">Your listening speed. Get everything right and it goes up by 0.05×. Get less than half right and it goes down.</div></div>
  <ul class="list">${D.listening.map((l, i) => { const sc = scores[l.id]; return `<li><a class="item" href="#listening-${i}">
    <div class="body"><div class="big zh">${esc(l.title)}</div><div class="en">${esc(l.titleEn)} · ${"●".repeat(l.level)}${"○".repeat(3 - l.level)}</div></div>
    ${sc != null ? `<span class="badge ${sc >= 67 ? "ok" : "red"}">${sc}%</span>` : ""}<span class="chev">›</span></a></li>`; }).join("")}</ul></section>`;
}
function renderListening(n) {
  const l = D.listening[n]; if (!l) return go("listening");
  const st = quizState[l.id] || (quizState[l.id] = { ans: {}, checked: false, transcript: false, played: -1 });
  const items = l.sentences.map((s) => ({ text: s.zh, pause: 350 }));
  const right = l.questions.filter((q, i) => st.ans[i] === q.a).length;
  $("#view").innerHTML = `<section class="view wrap"><a class="back" href="#listening">‹ Listening</a>
    <h2 class="zh">${esc(l.title)}</h2><p class="sub">${esc(l.titleEn)} · difficulty ${"●".repeat(l.level)}${"○".repeat(3 - l.level)}</p>
    <div class="speedbox">
      <div class="row" style="flex-wrap:nowrap;gap:16px"><button class="playbig" id="lplay" aria-label="Play">${ICON.play}</button>
        <div style="flex:1"><div class="lvl"><span class="num">${S.lRate.toFixed(2)}×</span><span class="badge red">${LEVEL(S.lRate)}</span></div>
        <div class="small" id="lstat">Sentence 0 of ${items.length}</div></div></div>
      <div class="track" aria-hidden="true">${l.sentences.map((s, i) => `<span style="flex:${s.zh.length}" class="${i <= st.played ? "played" : ""}"></span>`).join("")}</div>
      <div class="row"><button class="chip" id="slower">− Slower</button><button class="chip" id="faster">+ Faster</button></div>
    </div>
    <h3>Questions</h3>
    ${st.checked ? `<div class="result ${right / l.questions.length < 0.5 ? "low" : ""}"><strong>${right} / ${l.questions.length}</strong> correct<div class="small">${esc(st.msg || "")}</div></div>` : ""}
    ${quizHTML(l.questions, st.ans, st.checked)}
    <div class="row">${st.checked ? `<button class="btn wide" id="retry">Try again</button>` : `<button class="btn primary wide" id="check">Check answers</button>`}
      <button class="btn wide" id="tr">${st.transcript ? "Hide" : "Show"} transcript</button></div>
    ${st.transcript ? `<h3>Transcript</h3><label class="toggle"><input type="checkbox" id="tpy" ${S.showPy ? "checked" : ""}> Pinyin</label>
      <div class="text zh ${S.showPy ? "py" : ""}" style="margin-top:10px"><p>${l.sentences.map((s, i) => `<span class="s" data-i="${i}">${ruby(s, S.showPy)}</span>`).join("")}</p></div>
      <p class="small">Tap a sentence to replay it.</p>` : ""}
  </section>`;
  const re = () => { const y = scrollY; renderListening(n); scrollTo(0, y); };
  let playing = false;
  const segs = [...document.querySelectorAll(".track span")];
  const btn = $("#lplay");
  const mark = (i) => {
    st.played = Math.max(st.played, i - 1);
    segs.forEach((s, j) => { s.className = j === i ? "now" : j < i ? "played" : ""; });
    $("#lstat").textContent = `Sentence ${i + 1} of ${items.length}`;
    document.querySelectorAll(".s.now").forEach((e) => e.classList.remove("now"));
    const el = document.querySelector(`.s[data-i="${i}"]`); if (el) el.classList.add("now");
  };
  const stopUI = (finished) => { playing = false; btn.innerHTML = ICON.play; if (finished === true) { st.played = items.length - 1; segs.forEach((s) => (s.className = "played")); $("#lstat").textContent = "Finished. Answer the questions below, or play again."; } };
  btn.onclick = () => {
    if (playing) { TTS.stop(); return stopUI(); }
    playing = true; btn.innerHTML = ICON.stop;
    TTS.play(items, { rate: S.lRate, onItem: mark, onDone: stopUI });
  };
  const bump = (d) => { S.lRate = Math.round(Math.min(1.3, Math.max(0.6, S.lRate + d)) * 100) / 100; saveS(); TTS.stop(); re(); };
  $("#slower").onclick = () => bump(-0.05);
  $("#faster").onclick = () => bump(0.05);
  $("#tr").onclick = () => { st.transcript = !st.transcript; TTS.stop(); re(); };
  document.querySelectorAll(".s[data-i]").forEach((el) => (el.onclick = () => TTS.play([items[+el.dataset.i]], { rate: S.lRate, onItem: mark, onDone: () => {} })));
  const py = $("#tpy"); if (py) py.onchange = () => { S.showPy = py.checked; saveS(); re(); };
  wireQuiz(st, l.questions, l.id, re, (pct) => {
    const old = S.lRate;
    if (pct === 100) S.lRate = Math.min(1.3, Math.round((S.lRate + 0.05) * 100) / 100);
    else if (pct < 50) S.lRate = Math.max(0.6, Math.round((S.lRate - 0.05) * 100) / 100);
    saveS();
    st.msg = S.lRate > old ? `Great! Your speed goes up to ${S.lRate.toFixed(2)}×.` : S.lRate < old ? `Speed lowered to ${S.lRate.toFixed(2)}×. Listen once more with the transcript.` : `Speed stays at ${S.lRate.toFixed(2)}×. Check the transcript for the parts you missed.`;
  });
}

/* ---------- videos ---------- */
function ytParse(url) {
  try {
    const u = new URL(url.trim());
    if (!/youtube\.com|youtu\.be/.test(u.hostname)) return null;
    const list = u.searchParams.get("list");
    let id = u.hostname.includes("youtu.be") ? u.pathname.slice(1) : u.searchParams.get("v") || (u.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/) || [])[2];
    if (id && !/^[\w-]{6,20}$/.test(id)) id = null;
    if (!id && !list) return null;
    return { id, list };
  } catch { return null; }
}
let openVid = null;
function renderVideos() {
  const yt = (q) => "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
  $("#view").innerHTML = `<section class="view wrap"><h2>Videos</h2><p class="sub">Suggested channels for HSK 4–5, plus your own saved videos.</p>
    <h3>My videos</h3>
    <div class="list">${myVideos.length ? myVideos.map((v, i) => {
      const src = v.id ? `https://www.youtube-nocookie.com/embed/${v.id}?playsinline=1&rel=0${v.list ? "&list=" + v.list : ""}` : `https://www.youtube-nocookie.com/embed/videoseries?list=${v.list}`;
      return `<div class="vid"><div class="row" style="flex-wrap:nowrap"><div class="name" style="flex:1">${esc(v.title)}</div><button class="chip" data-del="${i}">Remove</button></div>
        ${openVid === i ? `<div class="embed"><iframe src="${esc(src)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="${esc(v.title)}"></iframe></div>` : ""}
        <div class="row" style="margin-top:8px"><button class="btn" data-open="${i}">${openVid === i ? "Close player" : "Watch here"}</button><a class="btn" href="${esc(v.url)}" target="_blank" rel="noopener">Open in YouTube</a></div></div>`;
    }).join("") : `<p class="empty">No saved videos yet. Copy a link from the YouTube app (Share → Copy link) and paste it below.</p>`}</div>
    <form class="add" id="addv" style="margin-top:12px">
      <input type="url" id="vurl" placeholder="Paste a YouTube link" required>
      <input type="text" id="vtitle" placeholder="Title (optional)">
      <button class="btn primary">Save video</button></form>
    <h3>Suggested channels</h3>
    <div class="list">${D.videos.map((v) => `<div class="vid"><div class="row" style="flex-wrap:nowrap"><div class="name zh" style="flex:1">${esc(v.name)}</div><span class="badge">${esc(v.tag)}</span></div>
      <p>${esc(v.why)}</p><a class="btn" href="${yt(v.q)}" target="_blank" rel="noopener">Find on YouTube ›</a></div>`).join("")}</div>
  </section>`;
  $("#addv").onsubmit = (e) => {
    e.preventDefault();
    const url = $("#vurl").value, p = ytParse(url);
    if (!p) return alertBox("That doesn't look like a YouTube video or playlist link.");
    myVideos.unshift({ url: url.trim(), id: p.id, list: p.list, title: $("#vtitle").value.trim() || "Saved video" });
    store.set("videos", myVideos); openVid = null; renderVideos();
  };
  document.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => { openVid = openVid === +b.dataset.open ? null : +b.dataset.open; renderVideos(); }));
  document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => { myVideos.splice(+b.dataset.del, 1); store.set("videos", myVideos); openVid = null; renderVideos(); }));
}

/* ---------- voice settings ---------- */
function renderVoice() {
  TTS.load();
  const opts = (sel) => TTS.voices.map((v) => `<option ${v.name === sel ? "selected" : ""}>${esc(v.name)}</option>`).join("");
  const best = TTS.voices[0];
  $("#view").innerHTML = `<section class="view wrap"><a class="back" href="#cards">‹ Back</a><h2>Voice & settings</h2>
    <p class="sub">The app reads Chinese aloud with your iPhone's built-in voices. ${TTS.voices.length ? `${TTS.voices.length} Chinese voice${TTS.voices.length > 1 ? "s" : ""} found.` : "No Chinese voice found yet."}</p>
    ${TTS.voices.length ? `<label class="f" for="va">Main voice</label><select id="va">${opts(TTS.pick(S.voiceA, 0).name)}</select>
    <label class="f" for="vb">Second voice (for dialogues)</label><select id="vb">${opts(TTS.pick(S.voiceB, 1).name)}</select>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="test">${svg(ICON.speak)} Test voices</button></div>` : ""}
    <div class="panel"><strong>Get the most natural voice (one-time, free)</strong>
      <ol><li>Open the iPhone <b>Settings</b> app → <b>Accessibility</b> → <b>Spoken Content</b> → <b>Voices</b>.</li>
      <li>Choose <b>Chinese (China mainland)</b>.</li>
      <li>Download a voice marked <b>Premium</b> or <b>Enhanced</b> (they are much more natural than the default).</li>
      <li>Close and reopen this app, then pick that voice above.</li></ol>
      ${best && TTS.score(best) < 20 ? `<p class="small">None of your current Chinese voices is Premium or Enhanced yet.</p>` : ""}</div>
    <h3>Progress</h3>
    <p class="small">Progress is saved on this phone only.</p>
    <button class="btn" id="reset">Reset all progress</button> <span class="small" id="rmsg"></span>
  </section>`;
  const va = $("#va"), vb = $("#vb");
  if (va) { va.onchange = () => { S.voiceA = va.value; saveS(); }; vb.onchange = () => { S.voiceB = vb.value; saveS(); }; }
  const t = $("#test"); if (t) t.onclick = () => TTS.play([{ text: "你好，我是第一个声音。今天我们一起练习中文吧。" }, { text: "好啊，我是第二个声音，很高兴认识你。", speaker: "B" }], { rate: 0.9 });
  let armed = false;
  $("#reset").onclick = () => {
    if (!armed) { armed = true; $("#reset").textContent = "Tap again to confirm"; return; }
    Object.assign(G, { xp: 0, streak: 0, best: 0, last: "", freezes: 0, days: {}, done: {}, exams: {}, items: [], learned: [], reviews: {} }); saveG(); updateStats();
    cards = {}; scores = {}; store.set("cards", cards); store.set("scores", scores); DECKS.forEach((l) => store.set(newKey(l), { date: "", n: 0 }));
    Object.keys(quizState).forEach((k) => delete quizState[k]); queue = null; S.lRate = 0.8; saveS();
    $("#reset").textContent = "Reset all progress"; armed = false; $("#rmsg").textContent = "Progress cleared.";
  };
}

/* ================= 历史之路 · game layer ================= */
const pad = (x) => String(x).padStart(2, "0");
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayDiff = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / DAY);
const G = Object.assign({ xp: 0, streak: 0, best: 0, last: "", freezes: 0, days: {}, done: {}, exams: {}, items: [], learned: [], reviews: {} }, store.get("game", {}));
const saveG = () => store.set("game", G);
const RANKS = [[0, "童生", "Aspirante"], [400, "秀才", "Licenciado"], [1200, "举人", "Graduado provincial"], [2500, "贡士", "Candidato imperial"], [4500, "进士", "Doctor imperial"], [7000, "探花", "Tercer laureado"], [10000, "榜眼", "Segundo laureado"], [14000, "状元", "Primer laureado"]];
const rankOf = (xp) => { let i = 0; RANKS.forEach((r, j) => { if (xp >= r[0]) i = j; }); return [RANKS[i], RANKS[i + 1]]; };
const NUM = "一二三四五六七八九十";
const cn = (n) => (n <= 10 ? NUM[n - 1] : "十" + NUM[n - 11]);
const STAGES = D.journey;
const steps = (st) => (st.ready ? [...st.missions.map((m) => m.id), ...st.bosses.map((b) => b.id), "exam" + st.n] : []);
const isDone = (id) => (id.startsWith("exam") ? (G.exams[id.slice(4)] || 0) >= 80 : !!G.done[id]);
const stageDone = (st) => st.ready && isDone("exam" + st.n);
const stageOpen = (st) => st.n === 1 || stageDone(STAGES[st.n - 2]);
const stepOpen = (st, id) => { if (!st.ready || !stageOpen(st)) return false; const s = steps(st), i = s.indexOf(id); return i === 0 || isDone(s[i - 1]) || isDone(id); };
const findLesson = (id) => { for (const st of STAGES) for (const l of [...(st.missions || []), ...(st.bosses || [])]) if (l.id === id) return [st, l]; return []; };
const nextStep = () => { for (const st of STAGES) { if (!st.ready) return { st, id: null }; for (const id of steps(st)) if (!isDone(id)) return { st, id }; } return null; };
const stepInfo = (st, id) => {
  if (id.startsWith("exam")) return { kind: "exam", zh: "考试", label: "Examen final", sub: `${st.exam.length} preguntas · aprueba con 80%`, min: 10, href: `#exam-${st.n}` };
  const l = findLesson(id)[1], k = +id.slice(-1);
  return l.kind === "m"
    ? { kind: "m", zh: l.zh, label: `Misión ${k}`, sub: l.es, min: 15, href: `#lesson-${id}` }
    : { kind: "b", zh: l.zh, label: `Final boss ${k}`, sub: l.es, min: 45, href: `#lesson-${id}` };
};
function markActive() {
  const t = ymd();
  if (G.last === t) return false;
  if (G.last) {
    const gap = dayDiff(G.last, t) - 1;
    if (gap <= 0) G.streak++;
    else if (gap <= G.freezes) { G.freezes -= gap; G.streak++; }
    else G.streak = 1;
  } else G.streak = 1;
  G.last = t; G.days[t] = 1; G.best = Math.max(G.best, G.streak);
  if (G.streak % 7 === 0) G.freezes = Math.min(2, G.freezes + 1);
  saveG(); return true;
}
const streakNow = () => { if (!G.last) return 0; const gap = dayDiff(G.last, ymd()) - 1; return gap <= G.freezes ? G.streak : 0; };
const activeToday = () => G.last === ymd();
function onReview() {
  const t = ymd(); G.reviews[t] = (G.reviews[t] || 0) + 1; G.xp += 2;
  if (G.reviews[t] === 10) markActive();
  saveG(); updateStats();
}
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-1-3 0-6 1-9.5z" fill="currentColor"/></svg>';
const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3z" fill="currentColor"/></svg>';
function updateStats() {
  const el = $("#stats"); if (!el) return;
  const s = streakNow();
  el.innerHTML = `<span class="pill ${activeToday() ? "lit" : ""}" title="Racha">${FLAME}${s}</span><span class="pill xp" title="Puntos">${G.xp}<small>XP</small></span>`;
}
const trOf = (o) => (S.tr === "en" ? o.en : o.es);

/* ---------- illustrations for collectibles ---------- */
const ART = {
  torch: `<svg viewBox="0 0 120 170" role="img" aria-label="Antorcha olímpica de Pekín 2008"><defs>
    <linearGradient id="tsil" x1="0" x2="1"><stop offset="0" stop-color="#f1f2f4"/><stop offset=".5" stop-color="#bfc4cb"/><stop offset="1" stop-color="#868c95"/></linearGradient>
    <linearGradient id="tred" x1="0" x2="1"><stop offset="0" stop-color="#f04a43"/><stop offset=".6" stop-color="#c8202f"/><stop offset="1" stop-color="#8e1019"/></linearGradient>
    <linearGradient id="tfl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff6a00"/><stop offset="1" stop-color="#ffd84a"/></linearGradient></defs>
    <ellipse cx="62" cy="163" rx="22" ry="4" fill="#000" opacity=".12"/>
    <path d="M60 6c10 12 20 22 12 40-2-8-6-10-8-16-3 9-11 12-9 20-12-10-8-30 5-44z" fill="url(#tfl)"/>
    <path d="M60 24c4 6 7 10 3 18-1-4-3-5-4-8-2 4-5 6-4 10-5-6-2-14 5-20z" fill="#fff4c2" opacity=".85"/>
    <path d="M36 50q24-8 50 0l-6 50H42z" fill="url(#tred)"/>
    <g fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".9">
      <path d="M46 62c4-5 11-3 9 2-1 3-6 3-5-1"/><path d="M60 74c4-5 11-3 9 2-1 3-6 3-5-1"/><path d="M47 86c4-5 11-3 9 2-1 3-6 3-5-1"/><path d="M68 58c3-3 8-2 7 2"/></g>
    <path d="M42 100h38l-9 60H51z" fill="url(#tsil)"/>
    <path d="M42 100h38l-1 6H43z" fill="#7a2a2e" opacity=".35"/>
    <ellipse cx="61" cy="50" rx="25" ry="5" fill="#5a0d12"/><ellipse cx="61" cy="49" rx="21" ry="3" fill="#ff9b3d" opacity=".6"/>
    </svg>`,
};
const lockedArt = (n) => `<svg viewBox="0 0 120 170" aria-hidden="true"><rect x="22" y="47" width="76" height="76" rx="10" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 6" opacity=".5"/><text x="60" y="98" text-anchor="middle" font-size="34" fill="currentColor" opacity=".55" font-family="Songti SC,STSong,serif">${cn(n)}</text></svg>`;
const sealArt = (zh) => `<svg viewBox="0 0 120 170" aria-hidden="true"><rect x="20" y="45" width="80" height="80" rx="8" fill="var(--red)"/><text x="60" y="95" text-anchor="middle" font-size="${zh.length > 4 ? 13 : 18}" fill="#fff" font-family="Songti SC,STSong,serif">${esc(zh)}</text></svg>`;
const artFor = (st, earned) => (earned ? ART[st.item.id] || sealArt(st.item.zh) : lockedArt(st.n));

/* ---------- map (home) ---------- */
function weekDots() {
  const d = new Date(), dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow);
  return "LMXJVSD".split("").map((l, i) => { const x = new Date(d); x.setDate(d.getDate() + i); const k = ymd(x);
    return `<span class="day ${G.days[k] ? "on" : ""} ${k === ymd() ? "today" : ""}"><i></i>${l}</span>`; }).join("");
}
function renderMap() {
  const [rk, nx] = rankOf(G.xp);
  const pct = nx ? Math.round((G.xp - rk[0]) / (nx[0] - rk[0]) * 100) : 100;
  const nxt = nextStep(), s = streakNow();
  let cta = "";
  if (nxt && nxt.id) { const inf = stepInfo(nxt.st, nxt.id);
    cta = `<a class="cta ${inf.kind}" href="${inf.href}"><div class="cta-k">${inf.label} · Etapa ${nxt.st.n} · ${inf.min} min</div>
      <div class="cta-t zh">${esc(inf.zh)}</div><div class="cta-s">${esc(inf.sub)}</div><span class="cta-go">${svg(ICON.play)} Empezar</span></a>`; }
  else if (nxt) cta = `<div class="cta wait"><div class="cta-k">Etapa ${nxt.st.n}</div><div class="cta-t zh">${esc(nxt.st.zh)}</div><div class="cta-s">El contenido de esta etapa está en preparación. Mientras tanto, repasa tus tarjetas.</div></div>`;
  const due = dueCount("H");
  $("#view").innerHTML = `<section class="view wrap">
    <div class="status">
      <div class="rank"><span class="rank-zh serif">${rk[1]}</span><div><div class="rank-es">${rk[2]}</div>
        <div class="xpbar"><span style="width:${pct}%"></span></div>
        <div class="small">${G.xp} XP${nx ? ` · ${nx[0] - G.xp} para ${nx[1]}` : " · rango máximo"}</div></div></div>
      <div class="streak ${activeToday() ? "lit" : ""}"><span class="fl">${FLAME}</span><b>${s}</b><span class="small">${s === 1 ? "día" : "días"} de racha</span>
        <span class="frz" title="Salvoconductos: protegen tu racha si fallas un día">${[0, 1].map((i) => `<i class="${i < G.freezes ? "on" : ""}">${SHIELD}</i>`).join("")}</span></div>
      <div class="week">${weekDots()}</div>
      ${activeToday() ? "" : `<p class="small warn">Hoy aún no has practicado: completa una misión o repasa 10 tarjetas para mantener la racha.</p>`}
    </div>
    ${cta}
    ${due ? `<a class="item" href="#cards" style="margin-top:10px"><div class="body"><div style="font-weight:700">Repaso pendiente</div><div class="en">${due} tarjeta${due > 1 ? "s" : ""} de tus misiones</div></div><span class="badge red">${due}</span><span class="chev">›</span></a>` : ""}
    <h3 style="margin-top:28px">历史之路 · El camino</h3>
    <p class="sub">De la China de hoy a los mitos: 18 etapas, una por semana.</p>
    <ol class="road">${STAGES.map((st) => {
      const open = stageOpen(st), done = stageDone(st), cur = open && !done;
      const ss = steps(st), nd = ss.filter(isDone).length;
      return `<li class="node ${done ? "done" : cur ? "cur" : "locked"}"><a href="#stage-${st.n}">
        <span class="sealn serif">${cn(st.n)}</span>
        <div class="nb"><div class="sname zh">${esc(st.zh)}</div><div class="smeta">${esc(st.es)} · ${esc(st.dates)}</div>
        ${cur && st.ready ? `<div class="pbar"><span style="width:${nd / ss.length * 100}%"></span></div><div class="small">${nd} de ${ss.length} completadas</div>` : ""}
        ${cur && !st.ready ? `<div class="small">En preparación</div>` : ""}</div>
        ${done ? `<span class="badge ok">✓</span>` : !open ? `<span class="lock" aria-label="Bloqueada">${LOCK}</span>` : `<span class="chev">›</span>`}</a></li>`;
    }).join("")}</ol>
  </section>`;
}
const LOCK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

/* ---------- stage page ---------- */
function renderStage(n) {
  const st = STAGES[n - 1]; if (!st) return go("map");
  const open = stageOpen(st);
  const list = st.ready ? steps(st).map((id) => {
    const inf = stepInfo(st, id), ok = isDone(id), can = stepOpen(st, id);
    return `<li><a class="step ${inf.kind} ${ok ? "done" : can ? "open" : "locked"}" ${can ? `href="${inf.href}"` : ""}>
      <span class="sk">${inf.kind === "m" ? "任务" : inf.kind === "b" ? "首领" : "考试"}</span>
      <div class="body"><div class="st-l">${inf.label} · ${inf.min} min${id.startsWith("exam") && G.exams[n] ? ` · mejor nota ${G.exams[n]}%` : ""}</div><div class="st-t zh">${esc(inf.zh)}</div><div class="en">${esc(inf.sub)}</div></div>
      ${ok ? `<span class="badge ok">✓</span>` : can ? `<span class="chev">›</span>` : `<span class="lock">${LOCK}</span>`}</a></li>`;
  }).join("") : [...st.missions.map((m, i) => ["任务", `Misión ${i + 1}`, m.zh]), ...st.bosses.map((b, i) => ["首领", `Final boss ${i + 1}`, b.zh]), ["考试", "Examen final", "考试"]]
    .map(([k, l, zh]) => `<li><div class="step locked"><span class="sk">${k}</span><div class="body"><div class="st-l">${l}</div><div class="st-t zh">${esc(zh)}</div></div><span class="lock">${LOCK}</span></div></li>`).join("");
  const earned = G.items.includes(st.item.id);
  $("#view").innerHTML = `<section class="view wrap"><a class="back" href="#map">‹ El camino</a>
    <div class="stagehead"><span class="sealn big serif">${cn(n)}</span><div><h2 class="zh">${esc(st.zh)}</h2><p class="sub" style="margin:0">${esc(st.es)} · ${esc(st.dates)}</p></div></div>
    ${!open ? `<p class="panel small">Supera el examen de la etapa ${n - 1} para desbloquear esta etapa.</p>` : ""}
    ${!st.ready ? `<p class="panel small">El contenido de esta etapa está en preparación.</p>` : ""}
    <ol class="steps">${list}</ol>
    <h3>Tesoro de la etapa</h3>
    <div class="prize ${earned ? "got" : ""}"><div class="art">${artFor(st, earned)}</div><div><div class="zh" style="font-weight:700;font-size:18px">${earned ? esc(st.item.zh) : "？？？"}</div>
      <div class="small">${earned ? esc(st.item.es) : "Apruébalo todo para descubrirlo."}</div></div></div>
  </section>`;
}

/* ---------- lessons ---------- */
let LS = null;
const STEPS = { m: [["cards", "Palabras"], ["text", "Texto"], ["words", "Vocabulario"], ["quiz", "Preguntas"]],
  b: [["cards", "Palabras"], ["listen", "Escucha"], ["text", "Lectura"], ["words", "Vocabulario"], ["quiz", "Comprensión"]] };
const trChips = () => `<div class="row chips">${[["es", "Español"], ["en", "English"], ["off", "Sin traducción"]].map(([k, l]) => `<button class="chip ${S.tr === k ? "on" : ""}" data-tr="${k}">${l}</button>`).join("")}</div>`;
function parasHTML(paras, offset = 0) {
  let k = offset;
  return paras.map((p) => `<div class="para"><p class="zh text ${S.showPy ? "py" : ""}">${p.s.map((s) => `<span class="s" data-i="${k++}">${ruby(s, S.showPy)}</span>`).join("")}</p>${S.tr !== "off" ? `<p class="trp">${esc(trOf(p))}</p>` : ""}</div>`).join("");
}
const sentItems = (paras) => paras.flatMap((p) => p.s.map((s) => ({ text: s.zh, pause: 300 })));
const lvlTag = (l) => (l ? `<span class="lv">HSK${l}</span>` : `<span class="lv x">+HSK</span>`);
function renderLesson(id) {
  const [st, L] = findLesson(id);
  if (!L) return go("map");
  if (!stepOpen(st, id)) return go("stage-" + st.n);
  if (!LS || LS.id !== id) LS = { id, step: 0, card: 0, flip: false, q: { ans: {}, checked: false }, l: { ans: {}, checked: false }, done: null };
  document.body.classList.add("immersive");
  const ST = STEPS[L.kind], [key, label] = ST[LS.step];
  const top = `<div class="lhead"><a class="back" href="#stage-${st.n}" style="margin:0">✕</a><div class="lprog">${ST.map((s, i) => `<span class="${i < LS.step ? "done" : i === LS.step ? "now" : ""}"></span>`).join("")}</div><span class="small">${LS.step + 1}/${ST.length}</span></div>
    <div class="lk">${L.kind === "m" ? "任务 · Misión" : "首领 · Final boss"} · ${label}</div>
    <h2 class="zh">${esc(L.zh)}</h2><p class="sub">${esc(trOf(L))}${L.years ? ` · ${esc(L.years)}` : ""}</p>`;
  let body = "", nextLabel = "Siguiente", nextOK = true;
  if (LS.done) return renderDone(st, L);
  if (key === "cards") {
    const w = L.words[LS.card];
    body = `<div class="card ${LS.flip ? "flipped" : ""}" id="lcard"><button class="iconbtn say" id="lsay" aria-label="Escuchar">${ICON.speak}</button>
      <div class="tzg ${w.h.length > 2 ? "wide" : ""}"><span class="hanzi serif ${w.h.length > 2 ? "long" : ""}">${esc(w.h)}</span></div>
      ${LS.flip ? `<div class="p">${esc(w.p)}</div><div class="mean">${esc(trOf(w))}</div>${w.ex ? `<div class="ex"><div class="zh">${ruby(w.ex, true)}</div></div>` : ""}` : `<div class="hint">Toca la tarjeta para ver la respuesta</div>`}</div>
      <div class="row" style="justify-content:space-between"><span class="small">Tarjeta ${LS.card + 1} de ${L.words.length} ${lvlTag(w.lvl)}</span>${trChips()}</div>`;
    nextLabel = LS.card < L.words.length - 1 ? "Siguiente tarjeta" : L.kind === "m" ? "Al texto" : "A la escucha";
  } else if (key === "text") {
    body = `<div class="player"><div class="row"><button class="btn primary" id="playall"></button><label class="toggle"><input type="checkbox" id="tpy" ${S.showPy ? "checked" : ""}> Pinyin</label></div>
      <div style="margin-top:8px">${trChips()}</div><div style="margin-top:8px">${speedChips(S.rRate, "rRate")}</div></div>
      <div class="reading">${parasHTML(L.paras)}</div><p class="small">Toca una frase para escucharla.</p>`;
  } else if (key === "words") {
    body = `${trChips()}<ul class="wlist">${L.words.map((w, i) => `<li><button class="iconbtn" data-say="${i}" aria-label="Escuchar">${svg(ICON.speak)}</button><span class="w zh">${esc(w.h)}</span><span class="pp">${esc(w.p)}</span><span class="m">${esc(trOf(w))}</span>${lvlTag(w.lvl)}</li>`).join("")}</ul>
      <p class="small">Estas palabras pasarán a tu mazo «Historia» al terminar.</p>`;
  } else if (key === "listen") {
    const Lq = LS.l, qs = L.listen.questions, right = qs.filter((q, i) => Lq.ans[i] === q.a).length;
    body = `<p class="panel small">${esc(S.tr === "en" ? L.listen.intro_en : L.listen.intro_es)}</p>
      <div class="speedbox"><div class="row" style="flex-wrap:nowrap;gap:16px"><button class="playbig" id="lplay" aria-label="Reproducir">${ICON.play}</button>
        <div style="flex:1"><div class="lvl"><span class="num">${S.lRate.toFixed(2)}×</span><span class="badge red">${LEVEL(S.lRate)}</span></div><div class="small" id="lstat">Pulsa para escuchar</div></div></div>
        <div style="margin-top:10px">${speedChips(S.lRate, "lRate", [0.7, 0.8, 0.9, 1, 1.1])}</div></div>
      ${Lq.checked ? `<div class="result ${right / qs.length < 0.6 ? "low" : ""}"><strong>${right} / ${qs.length}</strong> correctas</div>` : ""}
      ${quizHTML(qs, Lq.ans, Lq.checked)}
      ${Lq.checked ? `<h3>Transcripción</h3>${trChips()}<div class="reading">${parasHTML(L.listen.paras)}</div>` : ""}`;
    nextOK = Lq.checked; nextLabel = Lq.checked ? "A la lectura" : "Comprobar";
  } else if (key === "quiz") {
    const q = LS.q, qs = L.questions, right = qs.filter((x, i) => q.ans[i] === x.a).length;
    body = `${q.checked ? `<div class="result ${right / qs.length < 0.6 ? "low" : ""}"><strong>${right} / ${qs.length}</strong> correctas</div>` : ""}${quizHTML(qs, q.ans, q.checked)}`;
    nextLabel = q.checked ? "Terminar" : "Comprobar";
  }
  $("#view").innerHTML = `<section class="view wrap lesson">${top}${body}</section>
    <div class="lessonbar"><div class="wrap row" style="flex-wrap:nowrap"><button class="btn" id="lprev" ${LS.step === 0 && LS.card === 0 ? "disabled" : ""}>Atrás</button><button class="btn primary wide" id="lnext">${nextLabel}</button></div></div>`;
  const re = (keep = true) => { const y = scrollY; renderLesson(id); if (keep) scrollTo(0, y); else scrollTo(0, 0); };
  document.querySelectorAll("[data-tr]").forEach((b) => (b.onclick = () => { S.tr = b.dataset.tr; saveS(); re(); }));
  const go2 = (d) => { TTS.stop(); LS.step = Math.max(0, Math.min(ST.length - 1, LS.step + d)); LS.flip = false; re(false); };
  $("#lprev").onclick = () => { if (key === "cards" && LS.card > 0) { LS.card--; LS.flip = false; return re(); } go2(-1); };
  if (key === "cards") {
    const w = L.words[LS.card];
    $("#lcard").onclick = (e) => { if (e.target.closest("#lsay")) return; LS.flip = !LS.flip; re(); };
    $("#lsay").onclick = () => TTS.play([{ text: w.h }, ...(w.ex && LS.flip ? [{ text: w.ex.zh }] : [])], { rate: 0.85 });
    $("#lnext").onclick = () => { if (LS.card < L.words.length - 1) { LS.card++; LS.flip = false; re(); } else go2(1); };
  } else if (key === "text") {
    $("#playall").innerHTML = svg(ICON.play) + " Narración";
    wirePlayer(sentItems(L.paras), "rRate", () => re());
    $("#lnext").onclick = () => go2(1);
  } else if (key === "words") {
    document.querySelectorAll("[data-say]").forEach((b) => (b.onclick = () => TTS.say(L.words[+b.dataset.say].h, 0.8)));
    $("#lnext").onclick = () => go2(1);
  } else if (key === "listen") {
    const Lq = LS.l, items = sentItems(L.listen.paras); let playing = false;
    const btn = $("#lplay");
    btn.onclick = () => { if (playing) { TTS.stop(); playing = false; btn.innerHTML = ICON.play; return; }
      playing = true; btn.innerHTML = ICON.stop;
      TTS.play(items, { rate: S.lRate, onItem: (i) => ($("#lstat").textContent = `Frase ${i + 1} de ${items.length}`), onDone: () => { playing = false; btn.innerHTML = ICON.play; $("#lstat").textContent = "Fin. Responde las preguntas."; } }); };
    document.querySelectorAll("[data-rate]").forEach((b) => (b.onclick = () => { S[b.dataset.key] = +b.dataset.rate; saveS(); TTS.stop(); re(); }));
    bindOpts(Lq, re);
    if (Lq.checked) document.querySelectorAll(".s[data-i]").forEach((el) => (el.onclick = () => TTS.play([items[+el.dataset.i]], { rate: S.lRate })));
    $("#lnext").onclick = () => { if (!Lq.checked) { if (Object.keys(Lq.ans).length < L.listen.questions.length) return alertBox("Responde todas las preguntas."); Lq.checked = true; return re(); } go2(1); };
  } else if (key === "quiz") {
    const q = LS.q; bindOpts(q, re);
    $("#lnext").onclick = () => {
      if (!q.checked) { if (Object.keys(q.ans).length < L.questions.length) return alertBox("Responde todas las preguntas."); q.checked = true; return re(); }
      complete(st, L);
    };
  }
}
function bindOpts(state, re) {
  document.querySelectorAll(".opt").forEach((b) => (b.onclick = () => { if (state.checked) return; state.ans[+b.dataset.q] = +b.dataset.o; re(); }));
}
function complete(st, L) {
  const qs = L.questions, right = qs.filter((x, i) => LS.q.ans[i] === x.a).length;
  const extra = L.listen ? L.listen.questions.filter((x, i) => LS.l.ans[i] === x.a).length : 0;
  const first = !G.done[L.id];
  const gain = first ? (L.kind === "m" ? 50 : 150) + 10 * (right + extra) : 0;
  G.done[L.id] = { score: Math.round(right / qs.length * 100), date: ymd() };
  let added = 0;
  L.words.forEach((w) => { if (!G.learned.includes(w.id)) { G.learned.push(w.id); added++; } if (!cards[w.id]) cards[w.id] = { b: 1, d: Date.now() + DAY - 3600000 }; });
  store.set("cards", cards);
  const streakUp = markActive();
  G.xp += gain; saveG(); updateStats();
  LS.done = { gain, right: right + extra, total: qs.length + (L.listen ? L.listen.questions.length : 0), added, streakUp, first };
  renderLesson(L.id); scrollTo(0, 0);
}
function renderDone(st, L) {
  const d = LS.done, nxt = nextStep();
  const inf = nxt && nxt.id ? stepInfo(nxt.st, nxt.id) : null;
  $("#view").innerHTML = `<section class="view wrap lesson donebox">
    <div class="stamp serif" aria-hidden="true">完成</div>
    <h2 class="zh" style="text-align:center">${esc(L.zh)}</h2>
    <p class="sub" style="text-align:center">${L.kind === "m" ? "¡Misión cumplida!" : "¡Boss derrotado!"}</p>
    <div class="rewards">
      <div><b>${d.first ? "+" + d.gain : "—"}</b><span>XP${d.first ? "" : " (repaso)"}</span></div>
      <div><b>${d.right}/${d.total}</b><span>aciertos</span></div>
      <div class="lit"><b>${FLAME}${streakNow()}</b><span>${d.streakUp ? "¡racha +1!" : "racha"}</span></div>
    </div>
    ${d.added ? `<p class="panel small">${d.added} palabras nuevas en tu mazo «Historia». Te las pediré mañana en el repaso.</p>` : ""}
  </section>
  <div class="lessonbar"><div class="wrap row" style="flex-wrap:nowrap"><a class="btn" href="#map">El camino</a>${inf ? `<a class="btn primary wide" href="${inf.href}">Siguiente: ${esc(inf.label)}</a>` : ""}</div></div>`;
}

/* ---------- exam ---------- */
let EX = null;
function renderExam(n) {
  const st = STAGES[n - 1];
  if (!st || !st.ready || !stepOpen(st, "exam" + n)) return go("stage-" + n);
  if (!EX || EX.n !== n) EX = { n, ans: {}, checked: false, res: null };
  document.body.classList.add("immersive");
  const qs = st.exam, right = qs.filter((q, i) => EX.ans[i] === q.a).length, pct = Math.round(right / qs.length * 100);
  let res = "";
  if (EX.checked) {
    res = pct >= 80
      ? `<div class="prize got reveal"><div class="art">${artFor(st, true)}</div><div><div class="small">¡Aprobado con ${pct}%! Tesoro desbloqueado</div><div class="zh" style="font-weight:700;font-size:20px">${esc(st.item.zh)}</div><div style="font-weight:600">${esc(st.item.es)}</div>${st.item.desc_es ? `<p class="small">${esc(S.tr === "en" ? st.item.desc_en : st.item.desc_es)}</p>` : ""}${EX.res && EX.res.gain ? `<p><b>+${EX.res.gain} XP</b></p>` : ""}</div></div>
         ${STAGES[n] ? `<p class="panel small">Etapa ${n + 1} desbloqueada: <b class="zh">${esc(STAGES[n].zh)}</b> · ${esc(STAGES[n].es)}</p>` : ""}`
      : `<div class="result low"><strong>${right} / ${qs.length}</strong> · ${pct}%<div class="small">Necesitas un 80% (${Math.ceil(qs.length * 0.8)} aciertos). Repasa las misiones y vuelve a intentarlo: puedes repetirlo las veces que quieras.</div></div>`;
  }
  $("#view").innerHTML = `<section class="view wrap lesson"><div class="lhead"><a class="back" href="#stage-${n}" style="margin:0">✕</a><span class="small">Etapa ${n}</span></div>
    <div class="lk">考试 · Examen final</div><h2 class="zh">${esc(st.zh)}</h2><p class="sub">${qs.length} preguntas sobre toda la etapa. Aprueba con un 80%.</p>
    ${res}${quizHTML(qs, EX.ans, EX.checked)}</section>
    <div class="lessonbar"><div class="wrap row" style="flex-wrap:nowrap">${EX.checked ? `<button class="btn" id="eretry">Repetir</button><a class="btn primary wide" href="#${pct >= 80 ? "treasures" : "stage-" + n}">${pct >= 80 ? "Ver mis tesoros" : "Volver a la etapa"}</a>` : `<button class="btn primary wide" id="echeck">Entregar examen</button>`}</div></div>`;
  const re = () => { const y = scrollY; renderExam(n); scrollTo(0, y); };
  bindOpts(EX, re);
  const c = $("#echeck"); if (c) c.onclick = () => {
    if (Object.keys(EX.ans).length < qs.length) return alertBox("Responde todas las preguntas.");
    EX.checked = true;
    const firstPass = pct >= 80 && !((G.exams[n] || 0) >= 80);
    G.exams[n] = Math.max(G.exams[n] || 0, pct);
    let gain = 0;
    if (firstPass) { gain = 100 + (pct === 100 ? 50 : 0); G.xp += gain; if (!G.items.includes(st.item.id)) G.items.push(st.item.id); }
    EX.res = { gain }; markActive(); saveG(); updateStats(); renderExam(n); scrollTo(0, 0);
  };
  const r = $("#eretry"); if (r) r.onclick = () => { EX = { n, ans: {}, checked: false, res: null }; renderExam(n); scrollTo(0, 0); };
}

/* ---------- treasures ---------- */
function renderTreasures() {
  $("#view").innerHTML = `<section class="view wrap"><h2>珍宝阁 · Tesoros</h2>
    <p class="sub">${G.items.length} de ${STAGES.length} objetos. Cada etapa superada te da uno.</p>
    <div class="vault">${STAGES.map((st) => { const got = G.items.includes(st.item.id);
      return `<div class="relic ${got ? "got" : ""}"><div class="art">${artFor(st, got)}</div>
        <div class="zh rn">${got ? esc(st.item.zh) : "？？？"}</div><div class="small">${got ? esc(st.item.es) : `Etapa ${st.n} · ${esc(st.es)}`}</div>
        ${got && st.item.desc_es ? `<p class="small">${esc(S.tr === "en" ? st.item.desc_en : st.item.desc_es)}</p>` : ""}</div>`; }).join("")}</div>
    <h3>Tus números</h3>
    <div class="rewards"><div><b>${G.xp}</b><span>XP</span></div><div><b>${G.best}</b><span>mejor racha</span></div><div><b>${Object.keys(G.done).length}</b><span>lecciones</span></div></div>
  </section>`;
}

/* ---------- practice hub ---------- */
function renderMore() {
  const L = [["#dialogues", "说", "Diálogos", "Conversaciones cotidianas con audio"], ["#reading", "读", "Lectura", "Textos con preguntas"], ["#listening", "听", "Escucha", "Velocidad que se adapta a tus resultados"], ["#videos", "看", "Vídeos", "Canales recomendados y tus enlaces"], ["#voice", "声", "Voz y ajustes", "Elige la voz china de tu iPhone"]];
  $("#view").innerHTML = `<section class="view wrap"><h2>Práctica libre</h2><p class="sub">Para cuando te sobre tiempo, fuera del camino.</p>
    <ul class="list">${L.map(([h, g, t, s]) => `<li><a class="item" href="${h}"><span class="seal zh" style="width:40px;height:40px">${g}</span><div class="body"><div style="font-weight:700">${t}</div><div class="en">${s}</div></div><span class="chev">›</span></a></li>`).join("")}</ul></section>`;
}

/* ---------- router ---------- */
const TABS = [["map", "征", "Camino"], ["cards", "卡", "Repaso"], ["treasures", "宝", "Tesoros"], ["more", "练", "Práctica"]];
const TITLES = { map: "历史之路", stage: "历史之路", lesson: "历史之路", exam: "考试", cards: "Repaso", treasures: "珍宝阁", more: "Práctica", dialogues: "Diálogos", dialogue: "Diálogo", reading: "Lectura", listening: "Escucha", videos: "Vídeos", voice: "Ajustes" };
function go(h) { location.hash = h; }
function route() {
  TTS.stop();
  const [name, n] = (location.hash.slice(1) || "map").split("-");
  document.body.classList.remove("immersive");
  const tab = { stage: "map", lesson: "map", exam: "map", dialogue: "more", dialogues: "more", reading: "more", listening: "more", videos: "more", voice: "more" }[name] || name;
  document.querySelectorAll("nav.tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  $("#title").textContent = TITLES[name] || "中文练习";
  updateStats();
  if (name !== "lesson") LS = null;
  if (name !== "exam") EX = null;
  ({ map: renderMap, stage: () => renderStage(+n), lesson: () => renderLesson(n), exam: () => renderExam(+n), treasures: renderTreasures, more: renderMore, cards: renderCards, dialogues: renderDialogues, dialogue: () => renderDialogue(+n), reading: () => n != null ? renderReading(+n) : renderReadings(),
     listening: () => n != null ? renderListening(+n) : renderListenings(), videos: renderVideos, voice: renderVoice }[name] || renderMap)();
  scrollTo(0, 0);
}
$("#tabs").innerHTML = TABS.map(([h, g, t]) => `<a href="#${h}" data-tab="${h}"><span class="g zh">${g}</span>${t}</a>`).join("");
$("#gear").innerHTML = ICON.gear;
window.addEventListener("hashchange", route);
route();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  try { navigator.serviceWorker.register("sw.js").catch(() => {}); } catch {}
}
}
