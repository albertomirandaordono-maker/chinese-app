// Adds pinyin to journey.js and writes ../data.js for the app.
const { pinyin, customPinyin } = require("pinyin-pro");
customPinyin({ "舍不得": "shě bu de", "讲究": "jiǎng jiu" });
// Join syllables into one word, with an apostrophe before a syllable that starts with a vowel (xi'an, bàntú'érfèi).
const joinPy = (arr) => arr.map((x, i) => (i && /^[aāáǎàoōóǒòeēéěè]/.test(x) ? "'" : "") + x).join("");
const fs = require("fs");
const path = require("path");
const J = require("./journey.js");

// Per-character pinyin, aligned with the string ("" for punctuation and digits).
const ER = "点会哪这那块玩事空味";
const py = (s) => pinyin(s, { type: "all" }).map((c, i) =>
  !c.isZh ? "" : c.origin === "儿" && i > 0 && ER.includes(s[i - 1]) ? "r" : c.pinyin);
const sentences = (t) => t.match(/[^。！？；]+[。！？；]*[”」]?/g).map((x) => x.trim()).filter(Boolean);
const S = (zh) => ({ zh, py: py(zh) });

const data = {};

/* journey (历史之路) */
const W = ([h, es, en, lvl], paras) => {
  const sent = paras.flatMap((p) => sentences(p[0])).find((x) => x.includes(h)) || "";
  return { id: "j:" + h, h, p: joinPy(pinyin(h, { type: "array" })), es, en, lvl, ex: sent ? S(sent) : null };
};
const P = ([zh, es, en]) => ({ s: sentences(zh).map(S), es, en });
const Q = ([q, o, a]) => ({ q, o, a });
const jwords = new Map();
data.journey = J.outline.map((o, i) => {
  const n = i + 1, c = J.content[n];
  const base = { n, zh: o.zh, es: o.es, en: o.en, dates: o.dates, item: o.item, ready: !!c };
  if (!c) return { ...base, missions: o.missions.map((zh) => ({ zh })), bosses: o.bosses.map((zh) => ({ zh })) };
  const lesson = (kind) => (m, k) => {
    const all = [...m.paras, ...(m.listen ? m.listen.paras : [])];
    const words = m.words.map((w) => W(w, all));
    words.forEach((w) => { if (!jwords.has(w.id)) jwords.set(w.id, { ...w, stage: n }); });
    return { id: `s${n}${kind}${k + 1}`, kind, zh: m.zh, es: m.es, en: m.en, years: m.years, words, paras: m.paras.map(P),
      questions: m.questions.map(Q),
      listen: m.listen && { intro_es: m.listen.intro_es, intro_en: m.listen.intro_en, paras: m.listen.paras.map(P), questions: m.listen.questions.map(Q) } };
  };
  return { ...base, missions: c.missions.map(lesson("m")), bosses: c.bosses.map(lesson("b")), exam: c.exam.map(Q) };
});
data.jwords = [...jwords.values()];
// Recorded audio (tools/make_audio.py): every sentence the app reads aloud, and the clips that exist for them.
const crypto = require("crypto");
const VOICE = "zh-CN-XiaoxiaoNeural";
const texts = new Set();
for (const st of data.journey) for (const l of [...(st.ready ? st.missions : []), ...(st.ready ? st.bosses : [])]) {
  l.words.forEach((w) => { texts.add(w.h); if (w.ex) texts.add(w.ex.zh); });
  [...l.paras, ...(l.listen ? l.listen.paras : [])].forEach((p) => p.s.forEach((x) => texts.add(x.zh)));
}
fs.writeFileSync(path.join(__dirname, "audio_texts.json"), JSON.stringify([...texts], null, 0));
const clip = (t) => crypto.createHash("sha1").update(VOICE + "|" + t).digest("hex").slice(0, 12);
const adir = path.join(__dirname, "..", "audio");
const have = new Set(fs.existsSync(adir) ? fs.readdirSync(adir).filter((f) => f.endsWith(".mp3")).map((f) => f.slice(0, 12)) : []);
data.audio = {};
for (const t of texts) if (have.has(clip(t))) data.audio[t] = clip(t);
const out = path.join(__dirname, "..", "data.js");
fs.writeFileSync(out, "window.DATA=" + JSON.stringify(data) + ";\n");
console.log("wrote", out, fs.statSync(out).size, "bytes;", data.journey.filter((x) => x.ready).length, "stages ready,", data.jwords.length, "history words,", Object.keys(data.audio).length + "/" + texts.size, "sentences with audio");
