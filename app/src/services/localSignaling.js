/**
 * localSignaling.js
 * Señalización WebRTC sin internet usando TCP directo.
 *
 * Flujo:
 *   Host (crea hotspot) → startLocalServer() → espera conexión TCP
 *   Guest (se une al hotspot) → scanAndConnect() → prueba IPs comunes en paralelo
 *   Host recibe join → dispara peer-joined → inicia WebRTC
 *   Offer/answer/ICE se intercambian por TCP en lugar de Socket.io
 *   Audio sigue siendo P2P directo entre los celulares
 */

import TcpSocket from 'react-native-tcp-socket';

export const LOCAL_PORT = 3001;
export const DEFAULT_HOST_IP = '192.168.43.1';

// IPs comunes de hotspot Android (se prueban en paralelo)
export const HOTSPOT_IPS = [
  '192.168.43.1',  // Android estándar (la mayoría)
  '192.168.0.1',   // Algunos fabricantes
  '192.168.1.1',   // Algunos fabricantes
  '10.0.0.1',      // Algunos fabricantes
  '172.20.10.1',   // iOS hotspot (por si acaso)
];

let _tcpServer = null;
let _tcpSocket = null;
let _buffer = '';
let _everConnected = false; // true una vez que el peer se unió
const _listeners = {};

// ── EventEmitter mínimo (mismo API que socket.io) ────────────────────────────
export const localSocket = {
  on(event, handler) {
    _listeners[event] = handler;
  },
  off(event) {
    delete _listeners[event];
  },
};

function _fire(event, data) {
  if (event === 'peer-joined') _everConnected = true;
  _listeners[event]?.(data);
}

// ── Protocolo: JSON separado por \n ──────────────────────────────────────────
function _handleData(data) {
  _buffer += data.toString();
  const lines = _buffer.split('\n');
  _buffer = lines.pop(); // última línea incompleta
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      _fire(msg.type, msg);
    } catch (e) {
      console.warn('[localSig] mensaje inválido:', line);
    }
  }
}

function _send(type, payload = {}) {
  if (!_tcpSocket) {
    console.warn('[localSig] sin socket para enviar:', type);
    return;
  }
  const msg = JSON.stringify({ type, ...payload }) + '\n';
  _tcpSocket.write(msg);
}

// ── HOST: crear servidor TCP ─────────────────────────────────────────────────
export function startLocalServer(onReady) {
  if (_tcpServer) {
    console.warn('[localSig] servidor ya existente, cerrando...');
    try { _tcpServer.close(); } catch {}
  }

  _tcpServer = TcpSocket.createServer((socket) => {
    _tcpSocket = socket;
    _buffer = '';

    socket.on('data', _handleData);
    socket.on('close', () => {
      if (_everConnected) {
        _fire('peer-disconnected', {});
      } else {
        console.warn('[localSig] socket cerrado antes de conectar');
      }
    });
    socket.on('error', (e) => console.warn('[localSig] socket error:', e.message));

    console.log('[localSig] guest conectado');
  });

  _tcpServer.listen({ port: LOCAL_PORT, host: '0.0.0.0' }, () => {
    console.log('[localSig] servidor TCP en puerto', LOCAL_PORT);
    onReady?.();
  });

  _tcpServer.on('error', (e) => console.error('[localSig] server error:', e.message));
}

// ── GUEST: escanear IPs en paralelo y conectar a la primera que responda ─────
export function connectToLocalHost(customIp, userName) {
  _buffer = '';

  // Construir lista de IPs a probar:
  // 1. IP calculada/ingresada por el usuario (primera prioridad)
  // 2. IPs comunes de hotspot como fallback
  const ipSet = new Set(HOTSPOT_IPS);
  if (customIp) ipSet.delete(customIp); // evitar duplicado
  const ips = customIp ? [customIp, ...ipSet] : [...ipSet];

  console.log('[localSig] escaneando IPs:', ips.join(', '));
  _fire('scanning', { ips });

  let _resolved = false;
  const _trySockets = [];
  const SCAN_TIMEOUT_MS = 10000;

  // Timeout global
  const _globalTimer = setTimeout(() => {
    if (!_resolved) {
      _cleanup(null);
      _fire('connect-failed', {
        reason: `Sin respuesta en:\n${ips.join('\n')}\n\nVerifica que el hotspot esté activo.`,
      });
    }
  }, SCAN_TIMEOUT_MS);

  function _cleanup(winnerSocket) {
    clearTimeout(_globalTimer);
    _trySockets.forEach((s) => {
      if (s !== winnerSocket) {
        try { s.destroy(); } catch {}
      }
    });
  }

  ips.forEach((ip) => {
    let _thisConnected = false;

    const sock = TcpSocket.createConnection(
      { port: LOCAL_PORT, host: ip, timeout: SCAN_TIMEOUT_MS },
      () => {
        if (_resolved) {
          // Otra IP ya ganó, descartar esta
          sock.destroy();
          return;
        }
        _resolved = true;
        _thisConnected = true;
        _tcpSocket = sock;
        console.log('[localSig] ✅ host encontrado en', ip);
        _cleanup(sock);

        _send('peer-joined', { name: userName });
        _fire('peer-joined', { name: 'Pareja', hostIp: ip });
      }
    );

    _trySockets.push(sock);

    sock.on('data', (data) => {
      // Solo procesar datos del socket ganador
      if (_tcpSocket === sock) _handleData(data);
    });

    sock.on('close', () => {
      if (_tcpSocket !== sock) return; // era un intento fallido
      if (_everConnected) {
        _fire('peer-disconnected', {});
      } else {
        _fire('connect-failed', { reason: `Conexión perdida con ${ip}` });
      }
    });

    sock.on('timeout', () => {
      if (!_resolved) {
        console.log('[localSig] timeout en', ip);
        sock.destroy();
      }
    });

    sock.on('error', (e) => {
      if (!_resolved) {
        console.log('[localSig] sin host en', ip, ':', e.message);
      }
    });
  });
}

// ── Señalización WebRTC ───────────────────────────────────────────────────────
export function sendLocalOffer(offer) {
  _send('webrtc-offer', { offer });
}

export function sendLocalAnswer(answer) {
  _send('webrtc-answer', { answer });
}

export function sendLocalIceCandidate(candidate) {
  _send('webrtc-ice-candidate', { candidate });
}

export function sendLocalChatMessage(message, senderName) {
  _send('chat-message', {
    id: Date.now().toString(),
    message,
    senderName,
    timestamp: new Date().toISOString(),
  });
}

export function sendLocalCallEnd() {
  _send('call-ended', {});
}

// ── Limpieza ──────────────────────────────────────────────────────────────────
export function disconnectLocal() {
  try { _tcpSocket?.destroy(); } catch {}
  try { _tcpServer?.close(); } catch {}
  _tcpSocket = null;
  _tcpServer = null;
  _buffer = '';
  _everConnected = false;
  Object.keys(_listeners).forEach((k) => delete _listeners[k]);
  console.log('[localSig] desconectado');
}
