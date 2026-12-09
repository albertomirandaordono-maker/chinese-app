# 历史之路 · Chinese Practice

A gamified journey through Chinese history, from today back to the myths: 18 stages, each with 5 missions (~15 min),
2 final bosses (~45 min) and an exam. Streaks, XP, imperial-exam ranks and collectible historical objects.
Stage content lives in `tools/journey.js` (stage 1 is complete; the others are outlined).

A personal iPhone web app for HSK 4–5 learners: flashcards with spaced repetition, dialogues,
reading texts with questions, listening exercises whose speed adapts to your scores, and YouTube suggestions.

## Files
- `index.html`, `app.css`, `app.js`: the app
- `data.js`: all the learning content, generated from `tools/content.js` and `tools/vocab_more.js` (HSK 4, 5 and 6 flashcard decks, 60 words each)
- `sw.js`, `manifest.json`, `icon-*.png`: let it install on the home screen and work offline

## Add or change content
1. Edit `tools/content.js` (words, dialogues, readings, listening passages, video suggestions).
2. Run `cd tools && npm install && node build.js` to regenerate `data.js` with pinyin.
3. Bump `VERSION` in `sw.js` so phones pick up the update.

## Put it on your iPhone
1. Publish this folder with GitHub Pages (Settings → Pages → Deploy from branch → `main`, root).
2. Open the Pages address in Safari, tap Share → Add to Home Screen.
3. For natural speech: iPhone Settings → Accessibility → Spoken Content → Voices → Chinese (China mainland),
   download a Premium or Enhanced voice, then choose it in the app's settings (gear icon).
