/**
 * How much one visitor may ask for. Counters are kept in memory (one server, so that is enough):
 * each allowance is so many requests in a stretch of time, counted per visitor's address or per
 * signed-in person. Also: who the visitor really is when the site sits behind a proxy.
 */
import { isIP } from 'node:net';
import type { FastifyRequest } from 'fastify';

/**
 * TRUST_PROXY says a tunnel or proxy brings the internet to this server:
 *  - `1`: one proxy in front. The visitor is the last address in X-Forwarded-For, the one that proxy
 *    wrote, never an earlier one the visitor could have typed.
 *  - `cloudflare`: the same, and the visitor's address is the one Cloudflare gives in
 *    CF-Connecting-IP (Cloudflare overwrites anything the visitor sent under that name).
 */
export const PROXY = process.env.TRUST_PROXY === 'cloudflare' ? 'cloudflare' : process.env.TRUST_PROXY === '1' ? 'one' : null;

/** An address as counted: itself for IPv4; for IPv6 its /64, since one home or phone has all of those. */
export function sameVisitor(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head = '', tail] = ip.split('%')[0]!.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '').toLowerCase()).join(':')}::/64`;
}

/** The visitor's address, for counting. */
export function addressOf(req: FastifyRequest): string {
  const cf = PROXY === 'cloudflare' ? req.headers['cf-connecting-ip'] : undefined;
  return sameVisitor(typeof cf === 'string' && isIP(cf) ? cf : req.ip);
}

const all: Map<string, { n: number; until: number }>[] = [];

/** An allowance of `max` in every `ms`. `allow(key)` counts one and says whether it was within it. */
export function allowance(max: number, ms: number) {
  const counts = new Map<string, { n: number; until: number }>();
  all.push(counts);
  return (key: string) => {
    const now = Date.now();
    let c = counts.get(key);
    if (!c || c.until <= now) {
      // Old counters are swept out before the table can grow without end.
      if (counts.size > 20_000) for (const [k, v] of counts) if (v.until <= now) counts.delete(k);
      if (counts.size > 40_000) counts.clear();
      c = { n: 0, until: now + ms };
      counts.set(key, c);
    }
    return ++c.n <= max;
  };
}

/** For tests: everyone starts again from nothing. */
export function forgetAll() {
  for (const counts of all) counts.clear();
}
