// Netzwerk-Logik, gemeinsam genutzt von Server und Browser.

export function parseIp(text) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(text ?? '').trim());
  if (!m) return null;
  let n = 0;
  for (const part of m.slice(1)) {
    if (part.length > 1 && part[0] === '0') return null;
    if (Number(part) > 255) return null;
    n = n * 256 + Number(part);
  }
  return n;
}

export const ipText = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');

export function parseCidr(text) {
  const m = /^([^/]+)\/(\d{1,2})$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const ip = parseIp(m[1]);
  const prefix = Number(m[2]);
  if (ip === null || prefix < 8 || prefix > 32) return null;
  const size = 2 ** (32 - prefix);
  const start = ip - (ip % size);
  return { start, end: start + size - 1, size, prefix, cidr: `${ipText(start)}/${prefix}` };
}

// Netz- und Broadcast-Adresse sind nicht vergebbar (ausser bei /31 und /32).
export const isEdge = (net, n) => net.prefix <= 30 && (n === net.start || n === net.end);
export const usable = (net) => (net.prefix <= 30 ? net.size - 2 : net.size);

export function normMac(text) {
  const raw = String(text ?? '').trim();
  if (!/^([0-9a-f]{12}|([0-9a-f]{2}[:-]){5}[0-9a-f]{2}|([0-9a-f]{4}\.){2}[0-9a-f]{4})$/i.test(raw)) return null;
  return raw.replace(/[^0-9a-f]/gi, '').toLowerCase().match(/../g).join(':');
}
