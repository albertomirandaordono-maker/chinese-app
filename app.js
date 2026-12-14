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
const S = Object.assign({ voiceA: "", voiceB: "", showPy: false, cardDir: "zh", tr: "es", rRate: 0.9, lRate: 0.8 }, store.get("settings", {}));
const saveS = () => store.set("settings", S);
let cards = store.get("cards", {});      // id -> {b: box, d: due ms}
// Keep only review progress for history words (the old HSK decks were removed).
for (const k of Object.keys(cards)) if (!k.startsWith("j:")) delete cards[k];
store.set("cards", cards);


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
  stop() { this.token++; try { speechSynthesis.cancel(); } catch {} try { player.pause(); } catch {} },
  // items: [{text, speaker}] ; speaks one by one so we can highlight
  play(items, { rate = 1, start = 0, onItem, onDone } = {}) {
    this.stop();
    const src = S.vsrc || "rec", o = { rate, start, onItem, onDone };
    if (src === "rec" && items.some((x) => D.audio[x.text])) return this.playClips(items, (x) => recClip(x.text), o);
    if (src === "el" && EL.on()) return this.playClips(items, (x) => EL.clip(x.text, EL.vid(x.speaker)), o);
    if (!("speechSynthesis" in window)) { alertBox("Este navegador no puede leer chino en voz alta."); return; }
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
  // Plays audio clips (recorded or ElevenLabs) one sentence at a time; the next one is prepared while one plays.
  // A sentence without a clip is read by the iPhone voice.
  async playClips(items, get, { rate = 1, start = 0, onItem, onDone } = {}) {
    const tk = this.token, load = (i) => items[i] ? Promise.resolve().then(() => get(items[i])) : Promise.resolve(null);
    let next = load(start);
    for (let i = start; i < items.length; i++) {
      let b;
      try { b = await next; } catch (e) { if (tk !== this.token) return; EL.err(e); return this.fallback(items, { rate, start: i, onItem, onDone }); }
      if (tk !== this.token) return;
      next = load(i + 1); next.catch(() => {});
      onItem && onItem(i);
      let ended;
      if (b) {
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = URL.createObjectURL(b); player.src = lastUrl;
        player.playbackRate = Math.min(1.25, Math.max(0.6, rate + 0.1));
        try { await player.play(); } catch { if (tk === this.token) return this.fallback(items, { rate, start: i, onItem, onDone }); return; }
        ended = await new Promise((res) => { player.onended = () => res(true); player.onerror = () => res(false); player.onpause = () => res(player.ended || player.currentTime >= player.duration - 0.05); });
      } else ended = await speakOne(items[i], rate);
      if (tk !== this.token || !ended) return;
      await new Promise((r) => setTimeout(r, items[i].pause || 250));
    }
    if (tk === this.token) onDone && onDone(true);
  },
  fallback(items, o) { const v = S.vsrc; S.vsrc = "ios"; try { this.play(items, o); } finally { S.vsrc = v; } },
};
if ("speechSynthesis" in window) { TTS.load(); speechSynthesis.onvoiceschanged = () => TTS.load(); }
/* ---------- AI voice (ElevenLabs): each sentence is generated once and kept on the phone ---------- */
const EL = {
  api: "https://api.elevenlabs.io/v1/", list: [],
  on() { return !!(S.elKey && S.elA); },
  vid(sp) { return (sp === "B" && S.elB) || S.elA; },
  url(vid, t) { return "https://zw-audio.local/" + vid + "/" + encodeURIComponent(t); },
  used() { return +store.get("elUsed", 0); },
  async clip(t, vid, fetchIt = true) {
    const c = await caches.open("zw-audio"), k = this.url(vid, t);
    const hit = await c.match(k); if (hit) return hit.blob();
    if (!fetchIt || !S.elKey) return null;
    const r = await fetch(this.api + "text-to-speech/" + vid + "?output_format=mp3_44100_64", { method: "POST",
      headers: { "xi-api-key": S.elKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text: t, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.55, similarity_boost: 0.75 } }) });
    if (!r.ok) { let d = ""; try { const j = await r.json(); d = (j.detail && (j.detail.message || j.detail.status)) || j.message || ""; } catch {} throw new Error("el" + r.status + (d ? " · " + d : "")); }
    const b = await r.blob(); await c.put(k, new Response(b, { headers: { "Content-Type": "audio/mpeg" } }));
    store.set("elUsed", this.used() + t.length);
    return b;
  },
  async voices() {
    const r = await fetch(this.api + "voices", { headers: { "xi-api-key": S.elKey } });
    if (!r.ok) throw new Error("el" + r.status);
    const j = await r.json();
    this.list = (j.voices || []).map((v) => { const l = v.labels || {}; const mine = v.category === "generated" || v.category === "cloned";
      return { id: v.voice_id, name: v.name, free: v.category === "premade" || mine, mine,
      desc: [l.gender === "female" ? "mujer" : l.gender === "male" ? "hombre" : "", l.age, l.accent, mine ? "creada por ti" : v.category === "premade" ? "gratis" : "de pago"].filter(Boolean).join(" · ") }; })
      .sort((a, b) => b.mine - a.mine || b.free - a.free);
  },
  err(e) {
    const m = String(e && e.message || "");
    if (/^el40[13]/.test(m)) alertBox("ElevenLabs no acepta la clave (revísala en Ajustes). Uso la voz del iPhone.");
    else if (/^el402/.test(m)) alertBox("Esa voz es de pago: elige una marcada «gratis» en Ajustes.");
    else if (/quota|limit/i.test(m)) alertBox("Se acabaron los caracteres gratis de ElevenLabs este mes. Uso la voz del iPhone.");
    else if (/^el/.test(m)) alertBox("ElevenLabs: " + m.slice(2) + " · uso la voz del iPhone");
  },
};
// Recorded native audio (Microsoft 云希 voice), shipped with the app in audio/.
async function recClip(t) {
  const id = D.audio[t]; if (!id) return null;
  const r = await fetch("audio/" + id + ".mp3"); if (!r.ok) throw new Error("rec" + r.status);
  return r.blob();
}
// iPhone voice for one sentence (used when a sentence has no clip).
function speakOne(item, rate) {
  return new Promise((res) => {
    if (!("speechSynthesis" in window)) return res(true);
    const v = TTS.pick(S.voiceA, 0), u = new SpeechSynthesisUtterance(item.text);
    if (v) u.voice = v; u.lang = (v && v.lang) || "zh-CN"; u.rate = rate;
    u.onend = () => res(true); u.onerror = () => res(false); speechSynthesis.speak(u);
  });
}
// Keep every recorded clip on the phone (the service worker stores them), so lessons work offline on the MRT.
async function prefetchAudio() {
  if ((S.vsrc || "rec") !== "rec" || !("caches" in window) || !navigator.onLine) return;
  try {
    const c = await caches.open("zw-audio"), ids = [...new Set(Object.values(D.audio))], keep = new Set(ids);
    // drop recorded clips of a voice no longer used
    for (const k of await c.keys()) { const m = k.url.match(/\/audio\/([0-9a-f]{12})\.mp3$/); if (m && !keep.has(m[1])) await c.delete(k); }
    for (const id of ids) { const u = new URL("audio/" + id + ".mp3", location.href).href; if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } }
  } catch {}
}
setTimeout(prefetchAudio, 4000);
// One audio element; iOS needs it "unlocked" by a tap before it can play later.
const player = new Audio(); player.preload = "auto";
let audioOn = false, lastUrl = null;
addEventListener("pointerdown", () => {
  if (audioOn) return; audioOn = true;
  const n = 800, b = new Uint8Array(44 + n), d = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  w(0, "RIFF"); d.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, "data"); d.setUint32(40, n, true); b.fill(128, 44);
  player.src = URL.createObjectURL(new Blob([b], { type: "audio/wav" })); player.play().catch(() => {});
}, { passive: true });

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

/* ---------- repaso (spaced repetition, Leitner boxes) ---------- */
// The review deck holds the words of every completed mission; they enter already studied, so there are no "new" cards.
const INTERVAL = [0, 1, 2, 4, 8, 16, 32]; // days per box
let queue = null, flipped = false, extra = false;
const histWord = (w) => ({ id: w.id, h: w.h, p: w.p, e: S.tr === "en" ? w.en : w.es, ex: w.ex || { zh: "", py: [] } });
const deckWords = () => D.jwords.filter((w) => G.learned.includes(w.id)).map(histWord);
const findWord = (id) => { const w = D.jwords.find((x) => x.id === id); return w ? histWord(w) : null; };
const dueCount = () => { const now = Date.now(); return deckWords().filter((v) => cards[v.id] && cards[v.id].d <= now).length; };
function buildQueue() {
  const now = Date.now();
  queue = deckWords().filter((v) => cards[v.id] && cards[v.id].d <= now).sort((a, b) => cards[a.id].d - cards[b.id].d).map((v) => v.id);
  if (extra && !queue.length) queue = deckWords().sort(() => Math.random() - 0.5).slice(0, 10).map((v) => v.id);
}
function grade(ok) {
  const id = queue.shift(), c = cards[id];
  onReview();
  if (ok) { const b = Math.min(6, (c ? c.b : 0) + 1); cards[id] = { b, d: Date.now() + INTERVAL[b] * DAY - 3600000 }; }
  else { cards[id] = { b: 1, d: Date.now() }; queue.splice(Math.min(3, queue.length), 0, id); }
  store.set("cards", cards);
  flipped = false; renderCards();
}
function deckBar() {
  const words = deckWords(), n = words.length || 1, cnt = [0, 0];
  words.forEach((v) => { const c = cards[v.id]; cnt[c && c.b >= 4 ? 1 : 0]++; });
  return `<div class="deckbar" role="img" aria-label="${cnt[1]} dominadas, ${cnt[0]} aprendiendo">
    <span style="width:${cnt[1] / n * 100}%;background:var(--jade)"></span><span style="width:${cnt[0] / n * 100}%;background:var(--gold)"></span></div>
    <div class="legend"><span><i style="background:var(--jade)"></i>${cnt[1]} dominadas</span><span><i style="background:var(--gold)"></i>${cnt[0]} aprendiendo</span></div>`;
}
function renderCards() {
  if (!queue) buildQueue();
  const v = findWord(queue[0]);
  const zhFront = S.cardDir === "zh";
  const t = ymd(), rv = G.reviews[t] || 0;
  let card;
  if (!G.learned.length) {
    card = `<div class="alldone"><div class="big serif">史</div><h3>Tu mazo está vacío</h3><p class="sub">Las palabras de cada misión que completes aparecerán aquí para repasarlas.</p><a class="btn primary" href="#map">Ir al camino</a></div>`;
  } else if (!v) {
    card = `<div class="alldone"><div class="big serif">好</div><h3>Repaso terminado por hoy</h3><p class="sub">Vuelve mañana. Las palabras que ya dominas aparecen cada vez menos.</p>
      <button class="btn primary" id="more">Practicar 10 más</button></div>`;
  } else {
    const long = v.h.length > 2;
    const tzg = `<div class="tzg ${long ? "wide" : ""}"><span class="hanzi serif ${long ? "long" : ""}">${esc(v.h)}</span></div>`;
    const front = zhFront ? tzg : `<div class="front-en">${esc(v.e)}</div>`;
    const back = `${tzg}<div class="p">${esc(v.p)}</div><div class="mean">${esc(v.e)}</div>${v.ex.zh ? `<div class="ex"><div class="zh">${ruby(v.ex, S.showPy)}</div></div>` : ""}`;
    card = `<div class="card ${flipped ? "flipped" : ""}" id="card" role="button" aria-label="Girar tarjeta">
      <button class="iconbtn say" id="sayword" aria-label="Escuchar">${ICON.speak}</button>
      ${flipped ? back : front}${flipped ? "" : '<div class="hint">Toca la tarjeta para ver la respuesta</div>'}</div>
      <div class="row">${flipped
        ? `<button class="btn wide" id="again">Otra vez</button><button class="btn jade wide" id="good">La sé</button>`
        : `<button class="btn wide" id="flip">Ver respuesta</button>`}</div>`;
  }
  $("#view").innerHTML = `<section class="view wrap">
    <h2>Repaso</h2>
    <p class="sub">${deckWords().length} palabras de tus misiones · ${queue.length} para repasar ahora${rv < 10 && G.learned.length ? ` · ${rv}/10 hoy para la racha` : ""}</p>
    ${G.learned.length ? deckBar() : ""}
    <div class="row" style="margin-top:14px">
      <button class="chip ${zhFront ? "on" : ""}" data-dir="zh">汉字 → significado</button>
      <button class="chip ${!zhFront ? "on" : ""}" data-dir="en">significado → 汉字</button>
      <label class="toggle" style="margin-left:auto"><input type="checkbox" id="py" ${S.showPy ? "checked" : ""}> Pinyin</label>
    </div>
    ${card}</section>`;
  const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  on("#card", (e) => { if (e.target.closest("#sayword")) return; if (!flipped) { flipped = true; renderCards(); } });
  on("#flip", () => { flipped = true; renderCards(); });
  on("#again", () => grade(false));
  on("#good", () => grade(true));
  on("#sayword", () => { if (!zhFront && !flipped) return alertBox("Gira la tarjeta primero."); TTS.play([{ text: v.h }, ...(v.ex.zh ? [{ text: v.ex.zh }] : [])], { rate: 0.85 }); });
  on("#more", () => { extra = true; buildQueue(); renderCards(); });
  document.querySelectorAll("[data-dir]").forEach((b) => (b.onclick = () => { S.cardDir = b.dataset.dir; saveS(); flipped = false; renderCards(); }));
  on("#py", () => { S.showPy = $("#py").checked; saveS(); renderCards(); });
}


/* ---------- shared player for texts ---------- */
function wirePlayer(items, rateKey, rerender) {
  let playing = false;
  const btn = $("#playall");
  const mark = (i) => {
    document.querySelectorAll(".now").forEach((e) => e.classList.remove("now"));
    const el = document.querySelector(`[data-i="${i}"]`);
    if (el) { el.classList.add("now"); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  };
  const done = () => { playing = false; btn.innerHTML = ICON.play + " Narración"; document.querySelectorAll(".now").forEach((e) => e.classList.remove("now")); };
  btn.onclick = () => {
    if (playing) { TTS.stop(); return done(); }
    playing = true; btn.innerHTML = ICON.stop + " Parar";
    TTS.play(items, { rate: S[rateKey], onItem: mark, onDone: done });
  };
  document.querySelectorAll("[data-i]").forEach((el) => (el.onclick = () => {
    const i = +el.dataset.i; playing = false; btn.innerHTML = ICON.play + " Narración";
    TTS.play([items[i]], { rate: S[rateKey], onItem: mark, onDone: done });
  }));
  document.querySelectorAll("[data-rate]").forEach((b) => (b.onclick = () => { S[b.dataset.key] = +b.dataset.rate; saveS(); TTS.stop(); rerender(); }));
  ["py", "en"].forEach((k) => { const el = $("#t" + k); if (el) el.onchange = () => { S[k === "py" ? "showPy" : "showEn"] = el.checked; saveS(); TTS.stop(); rerender(); }; });
}
const svg = (s) => s.replace("<svg", '<svg width="20" height="20"');

const LEVEL = (r) => r < 0.75 ? "Lento" : r < 0.95 ? "Aprendiz" : r < 1.05 ? "Natural" : "Rápido";

// Every sentence of a stage, as the lessons play them (for downloading the audio in one go).
function stageClips(n) {
  const st = D.journey[n - 1], set = new Set();
  if (!st || !st.ready) return [];
  for (const l of [...st.missions, ...st.bosses]) {
    l.words.forEach((w) => { set.add(w.h); if (w.ex && w.ex.zh) set.add(w.ex.zh); });
    [...l.paras, ...(l.listen ? l.listen.paras : [])].forEach((p) => p.s.forEach((x) => set.add(x.zh)));
  }
  return [...set];
}
const stageChars = (n) => stageClips(n).reduce((a, t) => a + t.length, 0);

/* ---------- ajustes: voz y progreso ---------- */
function renderVoice() {
  TTS.load();
  const opts = (sel) => TTS.voices.map((v) => `<option ${v.name === sel ? "selected" : ""}>${esc(v.name)}</option>`).join("");
  const best = TTS.voices[0];
  $("#view").innerHTML = `<section class="view wrap"><a class="back" href="#map">‹ El camino</a><h2>Ajustes</h2>
    <h3>Voz</h3>
    <div class="row">${[["rec", "云希 · nativa (recomendada)"], ["el", "ElevenLabs"], ["ios", "iPhone"]].map(([k, t]) => `<button class="chip ${(S.vsrc || "rec") === k ? "on" : ""}" data-vsrc="${k}">${t}</button>`).join("")}</div>
    <p class="small">${(S.vsrc || "rec") === "rec" ? "Voz china nativa grabada (Microsoft 云希), incluida en la app: sin clave, sin límites y funciona sin conexión." : (S.vsrc === "el" ? "Usa tu clave de ElevenLabs (abajo)." : "Usa la voz china del iPhone (abajo).")}</p>
    <div class="row" style="margin-top:6px"><button class="btn" id="vtest">${svg(ICON.speak)} Probar</button></div>
    <h3>Voz de IA (ElevenLabs)</h3>
    <p class="small">Voces mucho más naturales. Cada frase se genera una vez y se guarda en el móvil. El plan gratis da 10.000 caracteres al mes (la etapa 1 entera son unos ${stageChars(1).toLocaleString("es")}).</p>
    <label class="f" for="elkey">Clave de ElevenLabs</label>
    <div class="row"><input type="password" id="elkey" value="${esc(S.elKey || "")}" placeholder="sk_…" autocomplete="off" style="flex:1;min-width:0">
      <button class="btn primary" id="elsave">Guardar</button></div>
    ${S.elKey ? `<div class="row" style="margin-top:6px"><button class="chip" id="elshow">Mostrar clave</button><button class="chip" id="elcopy">Copiar clave</button></div>` : ""}
    <p class="small" id="elmsg">${S.elKey ? (S.elA ? `Activada · ${EL.used().toLocaleString("es")} caracteres usados desde este móvil` : "Elige una voz abajo") : "Sin activar: se usa la voz del iPhone."}</p>
    ${EL.list.length ? `<p class="small"><b>1</b> = voz principal · <b>2</b> = segunda voz (opcional)</p><div class="ellist">${EL.list.map((v) => `<div class="elv">
      <span style="flex:1;min-width:0"><b>${esc(v.name)}</b><br><span class="small">${esc(v.desc)}</span></span>
      <button class="chip" data-eltest="${esc(v.id)}">Oír</button>
      <button class="chip ${S.elA === v.id ? "on" : ""}" data-elpick="A|${esc(v.id)}">1</button>
      <button class="chip ${S.elB === v.id ? "on" : ""}" data-elpick="B|${esc(v.id)}">2</button></div>`).join("")}</div>` : S.elKey ? `<button class="btn" id="elload">Ver voces</button>` : ""}
    ${EL.on() ? `<div class="row" style="margin-top:10px"><button class="btn" id="eldl">Descargar audios de la etapa 1</button></div><p class="small" id="dlmsg">Con wifi. Así funcionan sin conexión en el MRT (gasta unos ${stageChars(1).toLocaleString("es")} caracteres la primera vez).</p>` : ""}
    <h3>Voz del iPhone</h3>
    <p class="sub">Se usa si no hay voz de IA. ${TTS.voices.length ? `${TTS.voices.length} voz${TTS.voices.length > 1 ? "es" : ""} china${TTS.voices.length > 1 ? "s" : ""} encontrada${TTS.voices.length > 1 ? "s" : ""}.` : "Todavía no se ha encontrado ninguna voz china."}</p>
    ${TTS.voices.length ? `<label class="f" for="va">Voz principal</label><select id="va">${opts(TTS.pick(S.voiceA, 0).name)}</select>
    <label class="f" for="vb">Segunda voz</label><select id="vb">${opts(TTS.pick(S.voiceB, 1).name)}</select>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="test">${svg(ICON.speak)} Probar voces</button></div>` : ""}
    <div class="panel"><strong>Consigue la voz más natural (una vez, gratis)</strong>
      <ol><li>Abre <b>Ajustes</b> del iPhone → <b>Accesibilidad</b> → <b>Contenido leído</b> → <b>Voces</b>.</li>
      <li>Elige <b>Chino (China continental)</b>.</li>
      <li>Descarga una voz marcada como <b>Premium</b> o <b>Mejorada</b>: suenan mucho más naturales.</li>
      <li>Cierra y vuelve a abrir la app y elige esa voz aquí arriba.</li></ol>
      ${best && TTS.score(best) < 20 ? `<p class="small">Ninguna de tus voces chinas es Premium o Mejorada todavía.</p>` : ""}</div>
    <h3>Progreso</h3>
    <p class="small">Tu progreso se guarda solo en este teléfono.</p>
    <button class="btn" id="reset">Borrar todo el progreso</button> <span class="small" id="rmsg"></span>
    <p class="small" style="margin-top:18px">Versión 15 · 历史之路</p>
  </section>`;
  const SAMPLE = "你好！今天我们一起走一走中国的历史之路吧。";
  document.querySelectorAll("[data-vsrc]").forEach((b) => (b.onclick = () => { S.vsrc = b.dataset.vsrc; saveS(); renderVoice(); prefetchAudio(); }));
  $("#vtest").onclick = () => { const st = D.journey[0], l = st.missions[0]; TTS.play(l.paras[0].s.slice(0, 2).map((x) => ({ text: x.zh })), { rate: S.rRate }); };
  $("#elsave").onclick = async () => {
    S.elKey = $("#elkey").value.trim(); saveS(); const m = $("#elmsg");
    if (!S.elKey) { S.elA = S.elB = ""; saveS(); return renderVoice(); }
    m.textContent = "Comprobando la clave…";
    try { await EL.voices(); if (!S.elA) { const f = EL.list.find((v) => v.free) || EL.list[0]; if (f) S.elA = f.id; saveS(); } renderVoice(); }
    catch (e) { m.textContent = /40[13]/.test(e.message) ? "ElevenLabs no acepta esa clave. Cópiala otra vez." : "No he podido conectar con ElevenLabs (" + e.message.slice(2) + ")."; }
  };
  const sh = $("#elshow"); if (sh) sh.onclick = () => { const i = $("#elkey"), show = i.type === "password"; i.type = show ? "text" : "password"; sh.textContent = show ? "Ocultar clave" : "Mostrar clave"; };
  const cp = $("#elcopy"); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(S.elKey); cp.textContent = "¡Copiada!"; } catch { const i = $("#elkey"); i.type = "text"; i.select(); alertBox("Mantén pulsado el texto y elige Copiar."); } };
  const ld = $("#elload"); if (ld) ld.onclick = () => $("#elsave").onclick();
  document.querySelectorAll("[data-elpick]").forEach((b) => (b.onclick = () => {
    const [w, id] = b.dataset.elpick.split("|");
    if (w === "A") S.elA = id; else S.elB = S.elB === id ? "" : id;
    saveS(); renderVoice(); TTS.play([{ text: SAMPLE, speaker: w }], { rate: 0.9 });
  }));
  document.querySelectorAll("[data-eltest]").forEach((b) => (b.onclick = async () => {
    TTS.stop(); try { const bl = await EL.clip(SAMPLE, b.dataset.eltest); if (lastUrl) URL.revokeObjectURL(lastUrl); lastUrl = URL.createObjectURL(bl); player.src = lastUrl; player.playbackRate = 1; player.play(); } catch (e) { EL.err(e); }
  }));
  const dl = $("#eldl");
  if (dl) dl.onclick = async () => {
    const m = $("#dlmsg"), list = stageClips(1); let i = 0, n = 0, stop = false;
    dl.disabled = true;
    const work = async () => { while (i < list.length && !stop) { const t = list[i++]; try { await EL.clip(t, S.elA); n++; } catch (e) { stop = true; m.textContent = "ElevenLabs ha dicho que no (" + e.message.slice(2) + "). Lo descargado se queda guardado."; return; } if (m.isConnected) m.textContent = `Descargando… ${n} de ${list.length}`; } };
    await Promise.all([work(), work(), work()]);
    dl.disabled = false;
    if (!stop && m.isConnected) m.textContent = `¡Listo! ${n} audios en el móvil · ${EL.used().toLocaleString("es")} caracteres usados.`;
  };
  const va = $("#va"), vb = $("#vb");
  if (va) { va.onchange = () => { S.voiceA = va.value; saveS(); }; vb.onchange = () => { S.voiceB = vb.value; saveS(); }; }
  const t = $("#test"); if (t) t.onclick = () => TTS.play([{ text: "你好，我是第一个声音。今天我们一起练习中文吧。" }, { text: "好啊，我是第二个声音，很高兴认识你。", speaker: "B" }], { rate: 0.9 });
  let armed = false;
  $("#reset").onclick = () => {
    if (!armed) { armed = true; $("#reset").textContent = "Toca otra vez para confirmar"; return; }
    Object.assign(G, { xp: 0, streak: 0, best: 0, last: "", freezes: 0, days: {}, done: {}, exams: {}, items: [], learned: [], reviews: {} }); saveG(); updateStats();
    cards = {}; store.set("cards", cards); queue = null; S.lRate = 0.8; saveS();
    $("#reset").textContent = "Borrar todo el progreso"; armed = false; $("#rmsg").textContent = "Progreso borrado.";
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
  const due = dueCount();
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

/* ---------- router ---------- */
const TABS = [["map", "征", "Camino"], ["cards", "卡", "Repaso"], ["treasures", "宝", "Tesoros"]];
const TITLES = { map: "历史之路", stage: "历史之路", lesson: "历史之路", exam: "考试", cards: "Repaso", treasures: "珍宝阁", voice: "Ajustes" };
function go(h) { location.hash = h; }
function route() {
  TTS.stop();
  const [name, n] = (location.hash.slice(1) || "map").split("-");
  document.body.classList.remove("immersive");
  const tab = { stage: "map", lesson: "map", exam: "map" }[name] || name;
  document.querySelectorAll("nav.tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  $("#title").textContent = TITLES[name] || "中文练习";
  updateStats();
  if (name !== "lesson") LS = null;
  if (name !== "exam") EX = null;
  ({ map: renderMap, stage: () => renderStage(+n), lesson: () => renderLesson(n), exam: () => renderExam(+n), treasures: renderTreasures, cards: renderCards, voice: renderVoice }[name] || renderMap)();
  scrollTo(0, 0);
}
$("#tabs").innerHTML = TABS.map(([h, g, t]) => `<a href="#${h}" data-tab="${h}"><span class="g zh">${g}</span>${t}</a>`).join("");
$("#gear").innerHTML = ICON.gear;
window.addEventListener("hashchange", route);
route();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  try {
    // Always check for a new version (skip the browser's HTTP cache), also each time the app comes back to the foreground.
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => {
      document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
    }).catch(() => {});
    // When a new version takes over, reload once so it shows straight away.
    let reloaded = false, hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; try { sessionStorage.setItem("zw.skipSplash", "1"); } catch {} location.reload(); } });
  } catch {}
}
}
