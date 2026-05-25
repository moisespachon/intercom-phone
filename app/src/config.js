// ─────────────────────────────────────────────────────────────────────────────
// CONFIGURACIÓN DEL SERVIDOR
// ─────────────────────────────────────────────────────────────────────────────
// Durante desarrollo: usa la IP local de tu PC (los celulares deben estar
//   en la misma WiFi que tu PC).
//
// En producción: cambia SERVER_URL por la URL de tu servidor en Railway/Render.
// ─────────────────────────────────────────────────────────────────────────────

const DEV_SERVER_IP = '192.168.1.5'; // ← IP de tu PC en la red local
const DEV_SERVER_PORT = 3001;

const PROD_SERVER_URL = 'https://TU-SERVIDOR.railway.app'; // ← cambiar al desplegar

const isDev = __DEV__;

export const SERVER_URL = isDev
  ? `http://${DEV_SERVER_IP}:${DEV_SERVER_PORT}`
  : PROD_SERVER_URL;

// Servidores ICE para WebRTC (STUN público + TURN propio)
export const ICE_SERVERS = [
  // STUN gratuito de Google (para redes simples)
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  // TURN propio (para redes móviles con NAT estricto)
  {
    urls: `turn:${DEV_SERVER_IP}:3478`,
    username: 'intercom',
    credential: 'intercom2024',
  },
];
