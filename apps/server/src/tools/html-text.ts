const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  copy: '©',
  pound: '£',
  euro: '€',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

export interface ExtractedPage {
  title: string | null;
  text: string;
  links: { text: string; url: string }[];
}

/**
 * Turns an HTML page into readable text plus its links. Scripts, styles and
 * other non-content elements are dropped; block elements become line breaks.
 * The result is still untrusted content.
 */
export function htmlToText(html: string, baseUrl: string): ExtractedPage {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch?.[1]
    ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() || null
    : null;

  let body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<(script|style|noscript|template|svg|iframe|object|head|canvas)[^>]*>[\s\S]*?<\/\1>/gi,
      ' ',
    );

  const links: { text: string; url: string }[] = [];
  body = body.replace(
    /<a\b[^>]*href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    (...groups) => {
      const href = (groups[2] ?? groups[3] ?? groups[4] ?? '') as string;
      const inner = (groups[5] ?? '') as string;
      const text = decodeEntities(inner.replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
      try {
        const url = new URL(decodeEntities(href), baseUrl);
        if ((url.protocol === 'http:' || url.protocol === 'https:') && text && links.length < 40) {
          links.push({ text: text.slice(0, 120), url: url.toString() });
        }
      } catch {
        // Ignore malformed links.
      }
      return ` ${text} `;
    },
  );

  const text = decodeEntities(
    body
      .replace(/<(br|hr)\s*\/?>/gi, '\n')
      .replace(
        /<\/?(p|div|section|article|header|footer|main|nav|aside|h[1-6]|li|ul|ol|tr|table|blockquote|pre|dd|dt|figure|figcaption)[^>]*>/gi,
        '\n',
      )
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text, links };
}
