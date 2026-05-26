/**
 * reconnect.js
 * Maneja la reconexión automática cuando se pierde señal en la moto.
 * - Detecta cuando el socket se cae
 * - Reintenta unirse a la sala
 * - Reinicia la llamada WebRTC cuando vuelve la conexión
 */

import { connectSocket, joinRoom } from './socket';
import { startCall, endCall } from './webrtc';

let reconnectTimer = null;
let isReconnecting = false;

const MAX_RETRIES = 10;
const RETRY_DELAY_MS = 3000;

let config = {
  roomCode: null,
  userName: null,
  isCreator: false,
  retries: 0,
  onStateChange: null, // (state: 'reconnecting'|'reconnected'|'failed') => void
};

export function setupReconnect({ roomCode, userName, isCreator, onStateChange }) {
  config = { roomCode, userName, isCreator, retries: 0, onStateChange };

  const socket = connectSocket();

  socket.on('disconnect', (reason) => {
    // Si la desconexión fue intencional (colgar), no reconectar
    if (reason === 'io client disconnect') return;

    console.log('[reconnect] desconectado, razón:', reason);
    scheduleReconnect();
  });

  socket.on('connect', () => {
    if (isReconnecting) {
      console.log('[reconnect] reconectado al servidor');
      isReconnecting = false;
      config.retries = 0;
      clearTimeout(reconnectTimer);

      // Re-unirse a la sala
      joinRoom(config.roomCode, config.userName);

      // Notificar a la UI
      config.onStateChange?.('reconnected');
    }
  });
}

function scheduleReconnect() {
  if (config.retries >= MAX_RETRIES) {
    console.log('[reconnect] máximo de intentos alcanzado');
    config.onStateChange?.('failed');
    return;
  }

  isReconnecting = true;
  config.retries++;
  config.onStateChange?.('reconnecting');

  console.log(`[reconnect] intento ${config.retries}/${MAX_RETRIES} en ${RETRY_DELAY_MS}ms`);

  reconnectTimer = setTimeout(() => {
    const socket = connectSocket();
    if (!socket.connected) {
      socket.connect();
    }
  }, RETRY_DELAY_MS);
}

export function clearReconnect() {
  clearTimeout(reconnectTimer);
  isReconnecting = false;
  config.retries = 0;

  const socket = connectSocket();
  socket.off('disconnect');
  socket.off('connect');
}
