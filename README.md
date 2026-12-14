# 历史之路 · Chinese Practice

A gamified journey through Chinese history, from today back to the myths: 18 stages, each with 5 missions (~15 min),
2 final bosses (~45 min) and an exam. Streaks, XP, imperial-exam ranks and collectible historical objects.
Stage content lives in `tools/journey.js` (stage 1 is complete; the others are outlined).

A personal iPhone web app for HSK 5 learners. Each lesson has keyword flashcards, a text with pinyin and
Spanish/English translation read aloud, a word list and comprehension questions. Learned words go into a
spaced-repetition review deck. The UI is in Spanish.

## Files
- `index.html`, `app.css`, `app.js`: the app
- `data.js`: all the learning content, generated from `tools/journey.js`
- `sw.js`, `manifest.json`, `icon-*.png`: let it install on the home screen and work offline

## Add or change content
1. Edit `tools/journey.js` (stage outline, missions, bosses, exams).
2. Run `cd tools && npm install && node build.js` to regenerate `data.js` with pinyin.
3. Generate the native audio for new sentences: `cd tools && SSL_CERT_FILE=/root/.ccr/ca-bundle.crt python3 make_audio.py && node build.js`
   (Microsoft 云希 Yunxi voice via edge-tts; needs `speech.platform.bing.com` allowed; files go to `audio/`).
4. Bump `VERSION` in `sw.js` so phones pick up the update.

## Put it on your iPhone
1. Publish this folder with GitHub Pages (Settings → Pages → Deploy from branch → `main`, root).
2. Open the Pages address in Safari, tap Share → Add to Home Screen.
3. For natural speech: iPhone Settings → Accessibility → Spoken Content → Voices → Chinese (China mainland),
   download a Premium or Enhanced voice, then choose it in the app's settings (gear icon).
