/**
 * Paths agents may never read or write (credentials and secret material), and
 * paths they may read but never change. Matched against workspace-relative
 * paths with forward slashes. See docs/PRD/autonomy-and-permissions.md §6.
 */
const SECRET_PATTERNS: readonly RegExp[] = [
  /(^|\/)\.env$/i,
  /(^|\/)\.env\.[^/]+$/i,
  /\.(pem|key|p12|pfx|kdbx|keystore|jks|ppk)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i,
  /(^|\/)\.(ssh|aws|gnupg|azure|kube|docker)(\/|$)/i,
  /(^|\/)\.(npmrc|pypirc|netrc|git-credentials)$/i,
  /(^|\/)\.?credentials(\.json)?$/i,
  /(^|\/)secrets?\.(json|ya?ml|toml)$/i,
];

const WRITE_PROTECTED_PATTERNS: readonly RegExp[] = [
  /(^|\/)\.git(\/|$)/i,
  /(^|\/)\.clockwork(\/|$)/i,
];

export interface PathClass {
  /** Credential-like: never readable or writable by agents. */
  secret: boolean;
  /** Readable, but never changed by agents (e.g. inside `.git`). */
  writeProtected: boolean;
}

export function classifyPath(relativePath: string): PathClass {
  const normalised = relativePath.replace(/\\/g, '/');
  return {
    secret: SECRET_PATTERNS.some((pattern) => pattern.test(normalised)),
    writeProtected: WRITE_PROTECTED_PATTERNS.some((pattern) => pattern.test(normalised)),
  };
}
