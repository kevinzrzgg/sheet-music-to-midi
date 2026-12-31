import { readFileSync, writeFileSync } from "node:fs";
const path = "content/melody-scanner.json";
const j = JSON.parse(readFileSync(path, "utf8"));
const mine = ["Can I scan a flute tune", "Does the scan keep tempo markings", "How do I scan a piece that runs over several pages", "Will it read a screenshot taken on a tablet", "Can I scan a duet or a page with two instruments", "What image formats can I feed it", "Does it work on brass band"];
j.faq = j.faq.filter((f) => { const t = f.question || f.q || ""; return !mine.some((m) => t.startsWith(m)); });

const faq = [
  {
    question: "Can I scan a flute tune and play it on alto saxophone?",
    answer: "Yes, and this is one of the melody scanner's most useful round trips. Scan the printed flute line, export MusicXML, and transpose the part in MuseScore, Finale or Dorico to E-flat for alto sax. Because the melody scanner produced a clean single-voice source with the key signature intact, the transposed part keeps the phrasing and articulation of the original rather than a rough guess. Trombone, horn, trumpet and viola players do the identical move for their own clefs."
  },
  {
    question: "Does the scan keep tempo markings and dynamics?",
    answer: "Tempo words and metronome marks on the page are read, so melody scanner playback starts at the printed speed — a page marked Andante plays like Andante. Dynamics depend on the export: MusicXML carries printed dynamics where notation supports them, while a MIDI file generally does not. Treat either file as accurate notes and rhythm; shape the expression yourself in your notation program or DAW, exactly as a performer would."
  },
  {
    question: "How do I scan a piece that runs over several pages?",
    answer: "One page at a time, in order, works best. Photograph page one, scan it, then turn the page and repeat. Each melody scanner pass produces its own result you can play, export or fix immediately, and you can merge the exported MusicXML files in MuseScore afterwards. Keeping pages separate also means a smudge on page four never forces you to redo page one."
  },
  {
    question: "Will it read a screenshot taken on a tablet?",
    answer: "Usually, if the app on screen renders music at a generous size. A melody scanner prefers about 300 DPI of effective detail, so zoom the score so a staff fills much of the screen before capturing. Tiny thumbnails, dark reader modes and blurry zoomed screenshots are the usual failures. When a screenshot comes out mangled, photograph the paper instead — cameras and flatbeds still give the engine the cleanest staves."
  },
  {
    question: "Can I scan a duet or a page with two instruments?",
    answer: "Crop first, then scan. Duet pages put two staves side by side or stacked, and a full-page photograph gives the melody scanner two lines at once, which invites crossed notes. Crop to the first instrument, scan it, export, then crop to the second and repeat. Each pass is a clean single line, and combining the exports in MuseScore takes seconds."
  },
  {
    question: "What image formats can I feed it?",
    answer: "JPG, PNG and HEIC photos, PDF pages and flatbed scans all work. A PDF of an etude book, a PNG exported from a library reader, or an iPhone HEIC photo of a method book are all ordinary melody scanner inputs. Whatever the source, the rules stay constant: sharp staves, even light, the whole line visible, and nothing cropped mid-phrase."
  },
  {
    question: "Does it work on brass band and wind band single parts?",
    answer: "Very well, because band parts are single-staff by design. A euphonium part with bass clef, a horn part in F, a cornet line full of sixteenth runs: photograph the part and the melody scanner returns it at the printed pitch and rhythm. Long rests and multi-bar rests read as rests, and repeat signs are honoured in playback. Directors scan an entire folder of parts before a rehearsal week and hand every section a playable reference."
  }
];
j.faq.push(...faq);
writeFileSync(path, JSON.stringify(j, null, 2) + "\n");
console.log("faq now:", j.faq.length);
