import type { LineColour } from '../components/Signage.tsx';

/** Colours assigned to providers and upstreams; grey is kept for "unknown". */
const ASSIGNABLE: readonly LineColour[] = [
  'blue',
  'green',
  'orange',
  'purple',
  'teal',
  'brown',
  'crimson',
];

/**
 * A stable enamel line colour for a provider or upstream, so the same source
 * always carries the same colour wherever it appears (FNV-1a hash of the key).
 */
export function lineColourFor(key: string | null | undefined): LineColour {
  if (!key) {
    return 'grey';
  }
  let hash = 0x811c9dc5;
  for (const character of key.toLowerCase()) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return ASSIGNABLE[hash % ASSIGNABLE.length] as LineColour;
}

/** The upstream platform in a FreeLLMAPI `X-Routed-Via` value such as `google/gemini-2.5-flash`. */
export function upstreamPlatform(routedVia: string | null | undefined): string | null {
  if (!routedVia) {
    return null;
  }
  const [platform] = routedVia.split('/');
  return platform && platform.length > 0 ? platform : null;
}
