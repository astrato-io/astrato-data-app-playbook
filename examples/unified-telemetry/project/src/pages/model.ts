/** The unified telemetry model, rendered from its Markdown, with a table of contents. */

import doc from '../content/model.md?raw';
import type { Ctx } from '../ctx';
import { renderMarkdown } from '../markdown';
import { download, el } from '../ui';

export const renderModel = (_ctx: Ctx, host: HTMLElement): void => {
  const { html, headings } = renderMarkdown(doc);
  const layout = el('div', 'doc-layout');
  const toc = el('nav', 'doc-toc');
  toc.setAttribute('aria-label', 'Contents');
  toc.append(el('p', 'eyebrow', 'Contents'));
  const list = el('ol');
  // Sections only: every platform has the same numbered steps, so H3s would repeat in the list.
  for (const h of headings.filter((x) => x.level === 2)) {
    const li = el('li', `toc-${h.level}`);
    const a = el('a', undefined, h.text);
    a.href = `#model`;
    a.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById(h.id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    li.append(a);
    list.append(li);
  }
  toc.append(list);
  const save = el('button', 'btn btn-ghost btn-small', 'Download Markdown');
  save.type = 'button';
  save.addEventListener('click', () => download(new Blob([doc], { type: 'text/markdown' }), 'unified-telemetry-model.md'));
  toc.append(save);

  const article = el('article', 'doc');
  article.innerHTML = html;
  // The doc opens with its own H1; the page header already titles it.
  article.querySelector('h1')?.remove();
  layout.append(toc, article);
  host.append(layout);
};
