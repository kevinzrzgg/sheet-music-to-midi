import { Container, Section } from '@/components/Layout';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { Md } from './Md';
import type { NativeRouteProps } from './registry';

export default function CookiesPage({content,config}: NativeRouteProps) {
  return <><SiteHeader config={config as never} currentPath="/cookies/" />
    <main id="main"><Container>
      <div className="policy-column">
        <section className="page-hero"><h1>{content.h1}</h1><p className="lead"><Md text={content.heroText} /></p></section>
        {content.sections.map(s => <Section key={s.id} id={s.id} title={s.title} lead={Md({text:s.body})} />)}
      </div>
    </Container></main><SiteFooter config={config as never}/></>;
}
