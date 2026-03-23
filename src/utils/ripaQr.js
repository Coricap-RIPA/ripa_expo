/**
 * Parse un QR RIPA : ripa://p/{token}[?d=carte_virtuelle|mobile_money|compte_bancaire]
 * Paramètre court : d= (ou dest=)
 */
const VALID_DEST = ['carte_virtuelle', 'mobile_money', 'compte_bancaire'];

export function parseRipaPayQr(raw) {
  const s = String(raw || '').trim();
  let token = '';
  let destination_type = null;
  if (!s) return { token, destination_type };

  let rest = s;
  if (rest.toLowerCase().startsWith('ripa://p/')) {
    rest = rest.slice('ripa://p/'.length);
  }

  const qIdx = rest.indexOf('?');
  const hashIdx = rest.indexOf('#');
  const cut = qIdx >= 0 ? qIdx : hashIdx >= 0 ? hashIdx : -1;
  const pathPart = cut >= 0 ? rest.slice(0, cut) : rest;
  token = pathPart.split('/')[0].trim();

  if (qIdx >= 0) {
    const query = rest.slice(qIdx + 1).split('#')[0];
    try {
      const params = new URLSearchParams(query);
      let d = params.get('d') || params.get('dest');
      if (d) {
        d = decodeURIComponent(d.trim());
        if (VALID_DEST.includes(d)) destination_type = d;
      }
    } catch (_) {
      /* ignore */
    }
  }

  return { token, destination_type };
}
