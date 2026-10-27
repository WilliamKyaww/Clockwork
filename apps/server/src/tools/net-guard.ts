import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { ToolError } from './types.ts';

/**
 * A fetcher for agent tools that cannot reach private networks (SSRF
 * protection). Every address a host name resolves to is checked when the
 * socket connects, so DNS rebinding between check and connect fails, and
 * every redirect hop is re-validated. See docs/research/security-research.md §5.
 */

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['100::', 64],
  ['2001::', 32],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

function embeddedIpv4(address: string): string | null {
  const lower = address.toLowerCase();
  // IPv4-mapped (::ffff:a.b.c.d or ::ffff:7f00:1) and NAT64 (64:ff9b::a.b.c.d).
  const dotted = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (dotted?.[1]) {
    return dotted[1];
  }
  const hex = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower);
  if (hex?.[1] && hex[2]) {
    const high = Number.parseInt(hex[1], 16);
    const low = Number.parseInt(hex[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  // 6to4: 2002:AABB:CCDD::/48 embeds AA.BB.CC.DD.
  const sixToFour = /^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4})(?::|$)/.exec(lower);
  if (sixToFour?.[1] && sixToFour[2]) {
    const high = Number.parseInt(sixToFour[1], 16);
    const low = Number.parseInt(sixToFour[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return null;
}

/** True for loopback, private, link-local, carrier-grade NAT, multicast and other non-public addresses. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    return blocked.check(address, 'ipv4');
  }
  if (version === 6) {
    const v4 = embeddedIpv4(address);
    if (v4) {
      return blocked.check(v4, 'ipv4');
    }
    return blocked.check(address, 'ipv6');
  }
  return true;
}

export interface FetchResponse {
  url: string;
  status: number;
  contentType: string;
  body: string;
  truncated: boolean;
}

export interface GuardedFetchOptions {
  signal?: AbortSignal;
  maxBytes?: number;
  timeoutMs?: number;
  /**
   * Follow redirects only within the same host. Agents set this: the
   * permission engine approved one host, so a redirect elsewhere must come
   * back as a new, separately checked request.
   */
  sameHostRedirectsOnly?: boolean;
}

export type GuardedFetch = (url: string, options?: GuardedFetchOptions) => Promise<FetchResponse>;

const TEXT_TYPES = /^(text\/|application\/(json|xml|xhtml\+xml|rss\+xml|atom\+xml|ld\+json))/i;
const MAX_REDIRECTS = 5;

export interface GuardOptions {
  /** Testing only: decide which resolved addresses may be contacted (default: public addresses only). */
  allowAddress?: (address: string) => boolean;
  /** Testing only: ports that may be used (default: the standard web ports). */
  allowedPorts?: readonly string[];
  /** Testing only: replace DNS resolution. */
  resolve?: (host: string) => Promise<string[]>;
  userAgent?: string;
}

const STANDARD_PORTS: readonly string[] = ['80', '443'];

/** Validates the URL shape before any network activity. */
export function checkUrl(raw: string, allowedPorts: readonly string[] = STANDARD_PORTS): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ToolError('That is not a valid web address.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ToolError('Only http and https addresses can be fetched.');
  }
  if (url.username || url.password) {
    throw new ToolError('Addresses containing a user name or password are not allowed.');
  }
  if (url.port && !allowedPorts.includes(url.port)) {
    throw new ToolError('Only the standard web ports (80 and 443) can be used.');
  }
  return url;
}

export function createGuardedFetch(options: GuardOptions = {}): GuardedFetch {
  const allowAddress = options.allowAddress ?? ((address: string) => !isPrivateAddress(address));
  const allowedPorts = options.allowedPorts ?? STANDARD_PORTS;
  const userAgent = options.userAgent ?? 'Clockwork/0.1 (personal agent; +local)';

  const resolveAll = async (host: string): Promise<string[]> => {
    if (options.resolve) {
      return options.resolve(host);
    }
    return new Promise((resolve, reject) => {
      dnsLookup(host, { all: true, verbatim: true }, (error, addresses: LookupAddress[]) => {
        if (error) {
          reject(error);
        } else {
          resolve(addresses.map((entry) => entry.address));
        }
      });
    });
  };

  // Called by the socket at connection time: the address used is the address checked.
  // Node asks for every address at once (`all: true`) when it races IPv4 and IPv6.
  const guardedLookup: LookupFunction = (hostname, lookupOptions, callback) => {
    const wantsAll = (lookupOptions as { all?: boolean } | undefined)?.all === true;
    const fail = (error: Error) =>
      wantsAll
        ? (callback as (e: Error | null, a: LookupAddress[]) => void)(error, [])
        : callback(error, '', 4);
    const host = hostname.replace(/^\[|\]$/g, '');
    const addressesPromise = isIP(host) ? Promise.resolve([host]) : resolveAll(host);
    addressesPromise
      .then((addresses) => {
        if (addresses.length === 0) {
          fail(new ToolError(`Could not find ${hostname}.`));
          return;
        }
        // Refuse if any resolved address is disallowed, so mixed public/private answers cannot sneak through.
        if (addresses.some((address) => !allowAddress(address))) {
          fail(
            new ToolError(
              `${hostname} points to a private or local network address, which agents may not reach.`,
            ),
          );
          return;
        }
        const entries: LookupAddress[] = addresses.map((address) => ({
          address,
          family: isIP(address) === 6 ? 6 : 4,
        }));
        if (wantsAll) {
          (callback as (e: Error | null, a: LookupAddress[]) => void)(null, entries);
        } else {
          const first = entries[0] as LookupAddress;
          callback(null, first.address, first.family);
        }
      })
      .catch(() => fail(new ToolError(`Could not find ${hostname}.`)));
  };

  /** Node skips the lookup hook for IP literals, so they are checked before connecting. */
  const checkLiteral = (url: URL): void => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && !allowAddress(host)) {
      throw new ToolError(
        `${url.hostname} is a private or local network address, which agents may not reach.`,
      );
    }
  };

  const requestOnce = (url: URL, signal: AbortSignal): Promise<IncomingMessage> =>
    new Promise((resolve, reject) => {
      const transport = url.protocol === 'https:' ? https : http;
      const request = transport.request(
        url,
        {
          method: 'GET',
          lookup: guardedLookup,
          signal,
          headers: {
            'user-agent': userAgent,
            accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
            'accept-encoding': 'gzip, deflate, br',
          },
        },
        resolve,
      );
      request.on('error', reject);
      request.end();
    });

  return async (raw, fetchOptions = {}) => {
    const maxBytes = fetchOptions.maxBytes ?? 2_000_000;
    const timeout = AbortSignal.timeout(fetchOptions.timeoutMs ?? 15_000);
    const signal = fetchOptions.signal ? AbortSignal.any([fetchOptions.signal, timeout]) : timeout;
    let url = checkUrl(raw, allowedPorts);

    for (let hop = 0; ; hop += 1) {
      checkLiteral(url);
      let response: IncomingMessage;
      try {
        response = await requestOnce(url, signal);
      } catch (error) {
        if (error instanceof ToolError) {
          throw error;
        }
        if (timeout.aborted) {
          throw new ToolError(`${url.host} took too long to respond.`);
        }
        if (fetchOptions.signal?.aborted) {
          throw new ToolError('Stopped.');
        }
        throw new ToolError(`Could not fetch ${url.host}: ${(error as Error).message}`);
      }
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        if (hop >= MAX_REDIRECTS) {
          throw new ToolError('The page redirected too many times.');
        }
        const next = checkUrl(new URL(response.headers.location, url).toString(), allowedPorts);
        if (
          fetchOptions.sameHostRedirectsOnly &&
          next.hostname.toLowerCase() !== url.hostname.toLowerCase()
        ) {
          throw new ToolError(
            `${url.hostname} redirects to ${next.toString()}, which is a different site, so it was not followed. Fetch that address directly if you need it.`,
          );
        }
        url = next;
        continue;
      }
      const contentType = String(response.headers['content-type'] ?? '');
      if (status >= 400) {
        response.resume();
        throw new ToolError(`${url.host} answered with HTTP ${status}.`);
      }
      if (contentType && !TEXT_TYPES.test(contentType)) {
        response.resume();
        throw new ToolError(
          `This address returns “${contentType.split(';')[0]}”, which is not a readable text page.`,
        );
      }

      const encoding = String(response.headers['content-encoding'] ?? '').toLowerCase();
      const stream =
        encoding === 'gzip'
          ? response.pipe(createGunzip())
          : encoding === 'deflate'
            ? response.pipe(createInflate())
            : encoding === 'br'
              ? response.pipe(createBrotliDecompress())
              : response;

      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      try {
        for await (const chunk of stream) {
          const buffer = chunk as Buffer;
          if (size + buffer.length > maxBytes) {
            chunks.push(buffer.subarray(0, maxBytes - size));
            size = maxBytes;
            truncated = true;
            break;
          }
          chunks.push(buffer);
          size += buffer.length;
        }
      } catch (error) {
        if (timeout.aborted) {
          throw new ToolError(`${url.host} took too long to respond.`);
        }
        throw new ToolError(`Reading the page failed: ${(error as Error).message}`);
      } finally {
        response.destroy();
      }

      const charset =
        /charset=([^;]+)/i.exec(contentType)?.[1]?.trim().replace(/"/g, '') ?? 'utf-8';
      let body: string;
      try {
        body = new TextDecoder(charset, { fatal: false }).decode(Buffer.concat(chunks));
      } catch {
        body = new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks));
      }
      return { url: url.toString(), status, contentType, body, truncated };
    }
  };
}
