import { describe, expect, it } from 'vitest';
import { decodeEntities, htmlToText } from './html-text.ts';

describe('htmlToText', () => {
  it('extracts the title, readable text and absolute links', () => {
    const page = htmlToText(
      `<html><head><title>Rule &amp; Order</title><style>body{}</style></head>
       <body><script>alert('x')</script><h1>Heading</h1><p>First&nbsp;para with <b>bold</b>.</p>
       <p>Second <a href="/docs">Docs page</a></p><!-- hidden comment --></body></html>`,
      'https://example.com/start',
    );
    expect(page.title).toBe('Rule & Order');
    expect(page.text).toContain('Heading');
    expect(page.text).toContain('First para with bold .');
    expect(page.text).not.toContain('alert');
    expect(page.text).not.toContain('hidden comment');
    expect(page.links).toEqual([{ text: 'Docs page', url: 'https://example.com/docs' }]);
  });

  it('drops non-web links such as javascript:', () => {
    const page = htmlToText(
      '<a href="javascript:steal()">Click</a><a href="mailto:a@b.c">Mail</a>',
      'https://example.com/',
    );
    expect(page.links).toEqual([]);
  });

  it('decodes numeric and named entities', () => {
    expect(decodeEntities('&#163;10 &#x20AC;5 &lt;tag&gt; &unknown;')).toBe(
      '£10 €5 <tag> &unknown;',
    );
  });
});
