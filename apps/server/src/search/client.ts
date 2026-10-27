import { BRAVE_SEARCH_ENDPOINT, SEARCH_KIND_LABELS, type SearchKind } from '@clockwork/shared';

export interface SearchConfig {
  kind: SearchKind;
  /** The SearXNG instance's address; unused for Brave. */
  baseUrl: string | null;
  /** Brave's subscription key; unused for SearXNG. */
  apiKey: string | null;
}

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

/** A search failure whose message is safe to show to the owner and the model. */
export class SearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearchError';
  }
}

const TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 2_000_000;
const MAX_SNIPPET_CHARS = 300;
export const DEFAULT_RESULT_COUNT = 8;

/** Where every query goes. The permission engine checks this address like a site. */
export function searchEndpoint(config: Pick<SearchConfig, 'kind' | 'baseUrl'>): string {
  if (config.kind === 'brave') {
    return BRAVE_SEARCH_ENDPOINT;
  }
  return `${(config.baseUrl ?? '').replace(/\/+$/, '')}/search`;
}

async function readCapped(response: Response): Promise<string> {
  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new SearchError('The search service sent an unexpectedly large response.');
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  '#x27': "'",
  nbsp: ' ',
};

/** Brave marks matches with HTML (`<strong>`); results go to the model as plain text. */
function plain(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, name: string) => ENTITIES[name] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function hits(items: unknown, snippetKey: 'content' | 'description', count: number): SearchHit[] {
  if (!Array.isArray(items)) {
    throw new SearchError('The search service answered in an unexpected format.');
  }
  const seen = new Set<string>();
  const found: SearchHit[] = [];
  for (const item of items) {
    const record = (item ?? {}) as Record<string, unknown>;
    const url = asText(record.url);
    // Only ordinary web addresses: nothing else can be fetched or followed.
    if (!/^https?:\/\//i.test(url) || seen.has(url)) {
      continue;
    }
    seen.add(url);
    const snippet = plain(asText(record[snippetKey]));
    found.push({
      title: plain(asText(record.title)) || url,
      url,
      snippet:
        snippet.length > MAX_SNIPPET_CHARS ? `${snippet.slice(0, MAX_SNIPPET_CHARS)}…` : snippet,
    });
    if (found.length >= count) {
      break;
    }
  }
  return found;
}

function statusMessage(kind: SearchKind, status: number): string {
  const label = SEARCH_KIND_LABELS[kind];
  if (kind === 'searxng' && status === 403) {
    // SearXNG answers 403 for an output format its settings do not allow.
    return 'SearXNG refused to answer in JSON. Add json to search.formats in its settings.yml, then try again.';
  }
  if (kind === 'brave' && (status === 401 || status === 403)) {
    return 'Brave Search rejected the API key. Check it in Settings → Providers and models.';
  }
  if (status === 429) {
    return kind === 'brave'
      ? 'Brave Search’s rate limit or monthly allowance has been reached. Try again later.'
      : 'SearXNG is limiting requests. Try again later.';
  }
  return `${label} answered with HTTP ${status}.`;
}

/** Runs one query against the configured service. */
export async function runSearch(
  config: SearchConfig,
  query: string,
  options: { fetch: typeof globalThis.fetch; signal?: AbortSignal; count?: number },
): Promise<SearchHit[]> {
  const label = SEARCH_KIND_LABELS[config.kind];
  const count = Math.min(Math.max(options.count ?? DEFAULT_RESULT_COUNT, 1), 20);
  const url = new URL(searchEndpoint(config));
  url.searchParams.set('q', query);
  const headers: Record<string, string> = { accept: 'application/json' };
  if (config.kind === 'brave') {
    if (!config.apiKey) {
      throw new SearchError(
        'Brave Search has no API key. Add one in Settings → Providers and models.',
      );
    }
    url.searchParams.set('count', String(count));
    headers['x-subscription-token'] = config.apiKey;
  } else {
    url.searchParams.set('format', 'json');
  }

  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    // A redirect would carry Brave's key to wherever it pointed, so none is followed.
    response = await options.fetch(url, { headers, signal, redirect: 'error' });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new SearchError(
      timeout.aborted
        ? `${label} did not answer within ${TIMEOUT_MS / 1000} seconds.`
        : `Could not reach ${label} at ${url.host}.`,
    );
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new SearchError(statusMessage(config.kind, response.status));
  }
  let body: unknown;
  try {
    body = JSON.parse(await readCapped(response));
  } catch (error) {
    if (error instanceof SearchError) {
      throw error;
    }
    throw new SearchError(`${label} did not answer with JSON.`);
  }
  const record = (body ?? {}) as Record<string, unknown>;
  if (config.kind === 'brave') {
    const web = (record.web ?? { results: [] }) as Record<string, unknown>;
    return hits(web.results ?? [], 'description', count);
  }
  return hits(record.results, 'content', count);
}
