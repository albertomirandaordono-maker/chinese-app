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
const S = Object.assign({ voiceA: "", voiceB: "", showPy: false, showEn: false, cardDir: "zh", deck: 5, dRate: 0.9, rRate: 0.9, lRate: 0.8 }, store.get("settings", {}));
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
const today = () => new Date().toISOString().slice(0, 10);
let queue = null, flipped = false, extra = false;
const DECKS = [4, 5, 6];
const deckWords = (l = S.deck) => D.vocab.filter((v) => v.lvl === l);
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
  const lvl = (D.vocab.find((x) => x.id === id) || {}).lvl || S.deck;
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
  const v = D.vocab.find((x) => x.id === queue[0]);
  const zhFront = S.cardDir === "zh";
  let card;
  if (!v) {
    card = `<div class="done"><div class="big serif">好</div><h3>All done for today</h3><p class="sub">Come back tomorrow for the next review. Cards you know well come back less often.</p>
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
    <div class="seg" role="tablist" aria-label="HSK level">${DECKS.map((l) => { const d = dueCount(l); return `<button role="tab" aria-selected="${l === S.deck}" class="${l === S.deck ? "on" : ""}" data-deck="${l}">HSK ${l}${d ? `<i>${d}</i>` : ""}</button>`; }).join("")}</div>
    <p class="sub">${deckWords().length} words at HSK ${S.deck} · ${queue.length} to review now</p>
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
  document.querySelectorAll("[data-deck]").forEach((b) => (b.onclick = () => { S.deck = +b.dataset.deck; saveS(); queue = null; extra = false; flipped = false; renderCards(); }));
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
    cards = {}; scores = {}; store.set("cards", cards); store.set("scores", scores); DECKS.forEach((l) => store.set(newKey(l), { date: "", n: 0 }));
    Object.keys(quizState).forEach((k) => delete quizState[k]); queue = null; S.lRate = 0.8; saveS();
    $("#reset").textContent = "Reset all progress"; armed = false; $("#rmsg").textContent = "Progress cleared.";
  };
}

/* ---------- router ---------- */
const TABS = [["cards", "卡", "Cards"], ["dialogues", "说", "Dialogues"], ["reading", "读", "Reading"], ["listening", "听", "Listening"], ["videos", "看", "Videos"]];
const TITLES = { cards: "Flashcards", dialogues: "Dialogues", dialogue: "Dialogue", reading: "Reading", listening: "Listening", videos: "Videos", voice: "Settings" };
function go(h) { location.hash = h; }
function route() {
  TTS.stop();
  const [name, n] = (location.hash.slice(1) || "cards").split("-");
  const tab = { dialogue: "dialogues" }[name] || name;
  document.querySelectorAll("nav.tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  $("#title").textContent = TITLES[name] ? "中文练习 · " + TITLES[name] : "中文练习";
  ({ cards: renderCards, dialogues: renderDialogues, dialogue: () => renderDialogue(+n), reading: () => n != null ? renderReading(+n) : renderReadings(),
     listening: () => n != null ? renderListening(+n) : renderListenings(), videos: renderVideos, voice: renderVoice }[name] || renderCards)();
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
