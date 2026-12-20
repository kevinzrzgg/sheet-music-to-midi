import { Section } from '@/components/Layout';

export type Guide = {title:string; text:string; rows:string[][]; note?:string; example?:string[]};

export function ScoreGuide({guides, piano=false}:{guides:Guide[]; piano?:boolean}) {
  return <>{guides.map(({title,text,rows:[headers,...rows],note,example}) => (
    <Section key={title} title={title} lead={text} aside={example && (
      <figure>
        <img src="/examples/fragment.jpg" alt={example[0]} loading="lazy" />
        <figcaption>{example[1]} <a href="https://raw.githubusercontent.com/Audiveris/audiveris/026b901a366207b258e21aac55496001c65c6464/data/examples/BachInvention5.jpg">{example[2]}</a></figcaption>
        <audio controls preload="none" src="/examples/notes.wav" aria-label={example[3]} />
        <a href={piano?'/examples/scan.jpg':'/examples/bach.pdf'} download>{example[4]}</a> · <a href={piano?'/examples/notes.mid':'/examples/notes.musicxml'} download>{example[5]}</a>
      </figure>
    )}>
      <div className="ss-scroll"><table>
        <thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map(([key,...cells])=><tr key={key}><th scope="row">{key}</th>{cells.map((cell,i)=><td key={i}>{cell}</td>)}</tr>)}</tbody>
      </table></div>
      {note && <p>{note}</p>}
    </Section>
  ))}</>;
}
