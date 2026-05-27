/**
 * sdpCompressor.js
 * Comprime el SDP de WebRTC a un código corto (~250 chars) extrayendo
 * solo los campos esenciales y reconstruyendo el resto con valores fijos.
 *
 * Campos esenciales:
 *   t = tipo (o=offer / a=answer)
 *   u = ice-ufrag
 *   p = ice-pwd
 *   f = fingerprint sha-256 (64 hex sin colons)
 *   c = candidates [{ip, port}]
 *   s = ssrc
 *   n = cname
 *   r = setup role (ap=actpass / a=active / p=passive)
 */

// ── Comprimir SDP a string corto ─────────────────────────────────────────────
export function compressSDP(sdpObj) {
  const lines = sdpObj.sdp.split(/\r?\n/);

  const get = (prefix) => {
    const line = lines.find((l) => l.startsWith(prefix));
    return line ? line.slice(prefix.length) : null;
  };

  const ufrag = get('a=ice-ufrag:');
  const pwd   = get('a=ice-pwd:');
  const setup = get('a=setup:');
  const fpRaw = get('a=fingerprint:sha-256 ');

  // Fingerprint sin colons → 64 hex chars
  const fp = fpRaw ? fpRaw.replace(/:/g, '') : '';

  // SSRC + cname
  let ssrc = '0', cname = 'local';
  const ssrcLine = lines.find((l) => l.startsWith('a=ssrc:') && l.includes('cname:'));
  if (ssrcLine) {
    const m = ssrcLine.match(/a=ssrc:(\d+) cname:(.*)/);
    if (m) { ssrc = m[1]; cname = m[2].trim(); }
  }

  // Solo candidatos IPv4 host (los únicos útiles en hotspot)
  const candidates = lines
    .filter((l) => l.startsWith('a=candidate:'))
    .map((l) => {
      const p = l.split(' ');
      // formato: a=candidate:found comp transport priority ip port typ type ...
      const ip   = p[4];
      const port = p[5];
      const typ  = p[7]; // "host", "srflx", "relay"
      if (!ip || !port) return null;
      // Solo IPv4, preferir host candidates
      if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return null;
      if (ip.startsWith('127.') || ip === '0.0.0.0') return null;
      return { ip, port, typ };
    })
    .filter(Boolean)
    .slice(0, 6); // máximo 6 candidatos

  const minimal = {
    t: sdpObj.type === 'offer' ? 'o' : 'a',
    u: ufrag,
    p: pwd,
    f: fp,
    c: candidates,
    s: ssrc,
    n: cname,
    r: setup === 'actpass' ? 'ap' : setup === 'active' ? 'a' : 'p',
  };

  const json = JSON.stringify(minimal);
  // Base64 URL-safe
  return btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

// ── Descomprimir código a SDP ─────────────────────────────────────────────────
export function decompressSDP(code) {
  try {
    // Revertir base64 URL-safe
    const b64 = code
      .trim()
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const padded = b64 + '=='.slice(0, (4 - b64.length % 4) % 4);
    const m = JSON.parse(decodeURIComponent(escape(atob(padded))));

    const type  = m.t === 'o' ? 'offer' : 'answer';
    const ufrag = m.u;
    const pwd   = m.p;
    const ssrc  = m.s || '0';
    const cname = m.n || 'local';
    const setup = m.r === 'ap' ? 'actpass' : m.r === 'a' ? 'active' : 'passive';

    // Reconstruir fingerprint con colons
    const fp = (m.f || '')
      .toUpperCase()
      .match(/../g)
      ?.join(':') ?? '';

    // Reconstruir candidate lines
    const candidateLines = (m.c || []).map((c, i) => {
      const priority = 2122260223 - i;
      return (
        `a=candidate:${i + 1} 1 udp ${priority} ${c.ip} ${c.port} ` +
        `typ ${c.typ || 'host'} generation 0`
      );
    });

    // SDP mínimo funcional
    const sdp = [
      'v=0',
      `o=- ${Date.now()} 2 IN IP4 127.0.0.1`,
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'a=extmap-allow-mixed',
      'a=msid-semantic: WMS',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111 0 8',
      'c=IN IP4 0.0.0.0',
      'a=rtcp:9 IN IP4 0.0.0.0',
      ...candidateLines,
      `a=ice-ufrag:${ufrag}`,
      `a=ice-pwd:${pwd}`,
      'a=ice-options:trickle',
      `a=fingerprint:sha-256 ${fp}`,
      `a=setup:${setup}`,
      'a=mid:0',
      'a=extmap:1 urn:ietf:params:rtp-hdrext:ssrc-audio-level',
      'a=sendrecv',
      `a=msid:- ${cname}`,
      'a=rtcp-mux',
      'a=rtpmap:111 opus/48000/2',
      'a=rtcp-fb:111 transport-cc',
      'a=fmtp:111 minptime=10;useinbandfec=1',
      'a=rtpmap:0 PCMU/8000',
      'a=rtpmap:8 PCMA/8000',
      `a=ssrc:${ssrc} cname:${cname}`,
      `a=ssrc:${ssrc} msid:- ${cname}`,
    ].join('\r\n') + '\r\n';

    return { type, sdp };
  } catch (e) {
    console.error('[sdpCompressor] error decomprimiendo:', e.message);
    return null;
  }
}

// ── Test de tamaño (solo desarrollo) ─────────────────────────────────────────
export function testCompressionSize(sdpObj) {
  const compressed = compressSDP(sdpObj);
  const original   = btoa(unescape(encodeURIComponent(JSON.stringify(sdpObj))));
  console.log(`[sdpCompressor] original: ${original.length} chars`);
  console.log(`[sdpCompressor] comprimido: ${compressed.length} chars`);
  console.log(`[sdpCompressor] reducción: ${Math.round((1 - compressed.length / original.length) * 100)}%`);
  return compressed;
}
