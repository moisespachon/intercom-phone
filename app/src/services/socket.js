import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(SERVER_URL, {
      transports: ['websocket'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    socket.on('connect', () => {
      console.log('[socket] conectado:', socket.id);
    });

    socket.on('disconnect', (reason) => {
      console.log('[socket] desconectado:', reason);
    });

    socket.on('connect_error', (err) => {
      console.error('[socket] error de conexión:', err.message);
    });
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
}

export function disconnectSocket() {
  if (socket?.connected) {
    socket.disconnect();
  }
  socket = null;
}

// ── Sala ──────────────────────────────────────────────────────────────────────
export async function createRoom() {
  const res = await fetch(`${SERVER_URL}/room/create`, { method: 'POST' });
  const data = await res.json();
  return data.code; // string de 6 letras
}

// Asegura que exista una sala con un código específico (para contactos guardados)
export async function ensureRoom(code) {
  const res = await fetch(`${SERVER_URL}/room/ensure`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await res.json();
  return data.code;
}

export function joinRoom(roomCode, userName) {
  const s = getSocket();
  s.emit('join-room', { roomCode, userName });
}

// ── WebRTC señalización ───────────────────────────────────────────────────────
export function sendOffer(roomCode, offer) {
  getSocket().emit('webrtc-offer', { roomCode, offer });
}

export function sendAnswer(roomCode, answer) {
  getSocket().emit('webrtc-answer', { roomCode, answer });
}

export function sendIceCandidate(roomCode, candidate) {
  getSocket().emit('webrtc-ice-candidate', { roomCode, candidate });
}

// ── Chat ──────────────────────────────────────────────────────────────────────
export function sendChatMessage(roomCode, message, senderName) {
  getSocket().emit('chat-message', { roomCode, message, senderName });
}

// ── Llamada ───────────────────────────────────────────────────────────────────
export function sendCallEnd(roomCode) {
  getSocket().emit('call-end', { roomCode });
}
