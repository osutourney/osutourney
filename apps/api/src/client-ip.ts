import { BlockList, isIP } from 'node:net';

/**
 * Cloudflare edge ranges (https://www.cloudflare.com/ips). Production DNS is proxied, so the
 * peer the proxy sees is an edge and the visitor is in `CF-Connecting-IP`. If Cloudflare adds a
 * range that is not here, its visitors are counted by edge address until this list is updated.
 */
const CLOUDFLARE_RANGES = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
];

const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [address, prefix] = range.split('/') as [string, string];
  cloudflare.addSubnet(address, Number(prefix), address.includes(':') ? 'ipv6' : 'ipv4');
}

const plain = (address: string) => address.trim().replace(/^::ffff:(?=\d+\.)/i, '');

function isCloudflare(address: string): boolean {
  const version = isIP(address);
  return version !== 0 && cloudflare.check(address, version === 6 ? 'ipv6' : 'ipv4');
}

/**
 * Address of whoever made the request. Nginx Proxy Manager appends the real peer to the
 * `X-Forwarded-For` it receives, so only the **last** entry is trusted; `CF-Connecting-IP` counts only
 * when that peer is Cloudflare, because anyone else can send that header.
 */
export function resolveClientIp(input: {
  forwardedFor?: string
  cfConnectingIp?: string
  peer?: string
}): string | null {
  const hop = plain(input.forwardedFor?.split(',').pop() ?? '');
  const peer = isIP(hop) ? hop : plain(input.peer ?? '');
  const visitor = plain(input.cfConnectingIp ?? '');
  if (isIP(visitor) && isCloudflare(peer)) return visitor;
  return isIP(peer) ? peer : null;
}
