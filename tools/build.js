// Adds pinyin to content.js and writes ../data.js for the app.
const { pinyin, customPinyin } = require("pinyin-pro");
customPinyin({ "舍不得": "shě bu de", "讲究": "jiǎng jiu" });
// Join syllables into one word, with an apostrophe before a syllable that starts with a vowel (xi'an, bàntú'érfèi).
const joinPy = (arr) => arr.map((x, i) => (i && /^[aāáǎàoōóǒòeēéěè]/.test(x) ? "'" : "") + x).join("");
const fs = require("fs");
const path = require("path");
const C = require("./content.js");
const M = require("./vocab_more.js");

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

const out = path.join(__dirname, "..", "data.js");
fs.writeFileSync(out, "window.DATA=" + JSON.stringify(data) + ";\n");
console.log("wrote", out, fs.statSync(out).size, "bytes;",
  [4, 5, 6].map((l) => "HSK" + l + ": " + data.vocab.filter((v) => v.lvl === l).length).join(", "), "words,", data.dialogues.length, "dialogues,", data.readings.length, "readings,", data.listening.length, "listening");
console.log(data.vocab.slice(0, 3).map((v) => v.h + " " + v.p).join(" | "), "|", data.vocab.find((v) => v.h.includes("…")).p);
