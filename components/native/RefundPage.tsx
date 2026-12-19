import { Container, Section } from '@/components/Layout';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { Md } from './Md';
import type { NativeRouteProps } from './registry';

export default function RefundPage({content,config}: NativeRouteProps) {
  return <><SiteHeader config={config as never} currentPath="/refund/"/>
    <main id="main"><Container>
      <section className="page-hero"><h1>{content.h1}</h1><p className="lead"><Md text={content.heroText}/></p>
        <div className="refund-links">{content.ctas?.map(a => <a key={a.href} href={a.href} className={a.primary?'btn-primary':'btn-ghost'}>{a.label}</a>)}</div>
      </section>
      {content.sections.map(s => <Section key={s.id} id={s.id} title={s.title} lead={Md({text:s.body})}>
        {s.items?.length ? <dl className="refund-fields">{s.items.map((item,i) => typeof item==='object' && <div key={i}><dt>{item.title}</dt><dd><Md text={item.body}/></dd></div>)}</dl>:null}
      </Section>)}
    </Container></main><SiteFooter config={config as never}/></>;
}
