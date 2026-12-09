// Adds pinyin to content.js and writes ../data.js for the app.
const { pinyin, customPinyin } = require("pinyin-pro");
customPinyin({ "舍不得": "shě bu de", "讲究": "jiǎng jiu" });
// Join syllables into one word, with an apostrophe before a syllable that starts with a vowel (xi'an, bàntú'érfèi).
const joinPy = (arr) => arr.map((x, i) => (i && /^[aāáǎàoōóǒòeēéěè]/.test(x) ? "'" : "") + x).join("");
const fs = require("fs");
const path = require("path");
const C = require("./content.js");
const M = require("./vocab_more.js");
const J = require("./journey.js");

// Per-character pinyin, aligned with the string ("" for punctuation and digits).
const ER = "点会哪这那块玩事空味";
const py = (s) => pinyin(s, { type: "all" }).map((c, i) =>
  !c.isZh ? "" : c.origin === "儿" && i > 0 && ER.includes(s[i - 1]) ? "r" : c.pinyin);
const pyStr = (s) => pinyin(s, { nonZh: "consecutive" }).replace(/\s+([，。！？；：、）”’…])/g, "$1");
const sentences = (t) => t.match(/[^。！？；]+[。！？；]*[”」]?/g).map((x) => x.trim()).filter(Boolean);
const S = (zh) => ({ zh, py: py(zh) });

const data = {
  vocab: [
    ...C.vocab.map((v) => [...v, M.HSK4_FROM_ORIGINAL.includes(v[0]) ? 4 : 5]),
    ...M.hsk4.map((v) => [...v, 4]), ...M.hsk5.map((v) => [...v, 5]), ...M.hsk6.map((v) => [...v, 6]),
  ].map(([h, e, ex, exE, lvl]) => ({ id: "w:" + h, lvl, h, p: h.split("…").map((x) => joinPy(pinyin(x, { type: "array" }))).join("…"), e, ex: S(ex), exE })),
  legacy: C.vocab.map((v) => v[0]), // old card ids were "v" + position in this list
  dialogues: C.dialogues.map((d, i) => ({
    id: "d" + i, title: d.title, titleEn: d.titleEn, scene: d.scene, speakers: d.speakers,
    lines: d.lines.map(([s, zh, en]) => ({ s, ...S(zh), en })),
  })),
  readings: C.readings.map((r, i) => ({
    id: "r" + i, title: r.title, titleEn: r.titleEn,
    paragraphs: r.paragraphs.map((p) => sentences(p).map(S)),
    notes: r.notes.map(([w, e]) => ({ w, p: pyStr(w), e })),
    questions: r.questions.map(([q, o, a]) => ({ q, o, a })),
  })),
  listening: C.listening.map((l, i) => ({
    id: "l" + i, title: l.title, titleEn: l.titleEn, level: l.level,
    sentences: sentences(l.text).map(S),
    questions: l.questions.map(([q, o, a]) => ({ q, o, a })),
  })),
  videos: C.videos,
};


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
const out = path.join(__dirname, "..", "data.js");
fs.writeFileSync(out, "window.DATA=" + JSON.stringify(data) + ";\n");
console.log("wrote", out, fs.statSync(out).size, "bytes;",
  [4, 5, 6].map((l) => "HSK" + l + ": " + data.vocab.filter((v) => v.lvl === l).length).join(", "), "words,", data.dialogues.length, "dialogues,", data.jwords.length, "history words,", data.readings.length, "readings,", data.listening.length, "listening");
console.log(data.vocab.slice(0, 3).map((v) => v.h + " " + v.p).join(" | "), "|", data.vocab.find((v) => v.h.includes("…")).p);
