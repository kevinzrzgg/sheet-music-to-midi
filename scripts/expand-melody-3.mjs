// Appends the third expansion batch to content/melody-scanner.json (idempotent).
import fs from "node:fs";
const P = "content/melody-scanner.json";
const j = JSON.parse(fs.readFileSync(P, "utf8"));
const secIds = ["other-clefs-and-repertoire", "music-around-the-world"];
j.sections = j.sections.filter((s) => !secIds.includes(s.id));
const mineQ = ["Does the melody scanner read alto and tenor clefs", "Can I scan music in an unusual time signature", "Does it work on editions printed outside the US"];
j.faq = j.faq.filter((f) => { const t = f.question || f.q || ""; return !mineQ.some((m) => t.startsWith(m)); });

j.sections.push(
{
id: "other-clefs-and-repertoire",
title: "Less common clefs and repertoire",
body: "Most requests are treble-clef lines, but the melody scanner meets other clefs every day. A violist bringing an alto-clef etude, a cellist with a tenor-clef orchestral part, or a bassoonist reading a Brazilian choro melody all get the same treatment: the melody scanner reads the clef first and then the notes, so nothing lands in the wrong octave. Baroque repertoire works well once it is cropped. Hand the melody scanner a single Telemann flute fantasy staff and it plays the line back at its written tempo; the same trick suits a Corelli sonata movement, a slow movement from a Bach violin sonata, or a Quantz quartet part, though a fully figured continuo staff is better left out of frame. Brass and wind players send plenty of work too. A euphonium solo from a brass band contest piece, a cornet part in B-flat, or a fife-and-drum march arrive as clean single staves, and the melody scanner hands them back as playable MIDI. Demand for less standard material keeps growing: klezmer Wedding tunes with their frequent grace notes, a Balkan line in 7/8, a tango violin part full of slides, or a sea shanty from a sailor-song anthology. What the melody scanner will not guess at is handwriting, tablature and drum notation — it is a staff-music reader, and saying so plainly has saved many visitors a wasted upload."
},
{
id: "music-around-the-world",
title: "Printed music traditions around the world",
body: "Editions from different publishing traditions scan equally well because the notation itself is shared. Japanese standard editions from Zen-on or Ongaku no Tomo, German Urtext volumes, French Conservatoire solfege books, and British ABRSM sight-reading albums all arrive with crisp staves, and the melody scanner treats them no differently from a US print. A choir director in Kenya, a penny-whistle teacher in Cork, a mandolin player in Melbourne and a church organist in Ontario have all run the same kind of page through the melody scanner and exported what they needed. Regional repertoire shapes the requests. Irish session players photograph jigs and reels from well-known tune books; a Bavarian brass player scans a Weihnachtslied first violin line; a Scandinavian folk fiddler brings a polska from a spelmansbok; a Portuguese guitarist photographs a fado melody; a Hungarian Kodaly classroom uses the melody scanner to turn hand-sign exercises into listening tracks. What changes with tradition is paper, not notation. Older regional imprints sometimes sit on thicker, yellower stock, so the photography advice stays the same everywhere: flat page, even light, steady hands, and the melody scanner does the rest. Where a tradition writes lyrics under the staff, cropping to the staff alone keeps the read clean."
});

const faq3 =
[
{ q: "Does the melody scanner read alto and tenor clefs?",
  a: "Yes. The melody scanner recognises treble, bass, alto and tenor clefs and places every pitch by the clef it finds. A viola part, a cello passage written high, or a trombone excerpt in tenor clef comes out at sounding pitch. Give the melody scanner the whole staff rather than a sliver, because the clef sits at the line's left edge." },
{ q: "Can I scan music in an unusual time signature?",
  a: "Common meters read perfectly, and so do 5/4, 7/8 and cut time when the beams are clear. A Balkan tune in 7/8 or a Takemitsu-style 5/4 line works when the beaming is printed sharply. If the melody scanner miscounts a beat group, check that the beams did not fade into the paper texture at the photo's edges." },
{ q: "Does it work on editions printed outside the US?",
  a: "Yes. Notation is international, so a Japanese Zen-on edition, a German Baerenreiter volume, a French solfege book or an ABRSM album all read the same. The melody scanner only asks for the same photography: flat page, even light, full staff in frame."
}
];
j.faq.push(...faq3.map((f) => ({ question: f.q, answer: f.a })));
fs.writeFileSync(P, JSON.stringify(j, null, 2) + "\n");
console.log("sections now:", j.sections.length, "| faq now:", j.faq.length);
