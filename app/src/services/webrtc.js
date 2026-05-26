/**
 * webrtc.js
 * Maneja la conexión peer-to-peer de audio usando WebRTC.
 *
 * Flujo de llamada:
 *   Creador de sala  →  startCall()  →  envía offer
 *   El que se une   →  handleOffer() →  envía answer
 *   Ambos           ←  ICE candidates se intercambian automáticamente
 *   Resultado       →  audio P2P directo entre los celulares
 *
 * Auriculares Bluetooth:
 *   El sistema operativo enruta el audio automáticamente al dispositivo
 *   Bluetooth conectado. No requiere configuración adicional en WebRTC.
 */

import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
} from 'react-native-webrtc';
import { ICE_SERVERS } from '../config';
import { sendOffer, sendAnswer, sendIceCandidate } from './socket';

let peerConnection = null;
let localStream = null;

// Callbacks registrados por la UI
const handlers = {
  onRemoteStream: null,
  onConnectionStateChange: null,
  onIceStateChange: null,
};

export function setWebRTCHandlers(h) {
  Object.assign(handlers, h);
}

// ── Obtener audio del micrófono ───────────────────────────────────────────────
// echoCancellation y noiseSuppression son críticos para la moto
// (reducen el ruido del viento y el motor)
export async function getLocalStream() {
  if (localStream) return localStream;

  try {
    localStream = await mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,   // cancela el eco del casco
        noiseSuppression: true,   // suprime ruido de motor/viento
        autoGainControl: true,    // ajusta volumen automáticamente
        sampleRate: 16000,        // 16kHz es suficiente para voz, ahorra ancho de banda
      },
      video: false,
    });
  } catch (err) {
    console.error('[webrtc] error al obtener micrófono:', err.message);
    throw err;
  }

  return localStream;
}

// ── Crear RTCPeerConnection ───────────────────────────────────────────────────
function buildPeerConnection(roomCode) {
  // Cerrar conexión previa si existe
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }

  peerConnection = new RTCPeerConnection({
    iceServers: ICE_SERVERS,
    // Usar solo audio (no video) — reduce uso de datos
    sdpSemantics: 'unified-plan',
    iceTransportPolicy: 'all', // intentar P2P directo, caer en TURN si es necesario
  });

  // ICE candidate listo → enviarlo al otro peer
  peerConnection.addEventListener('icecandidate', ({ candidate }) => {
    if (candidate) {
      sendIceCandidate(roomCode, candidate.toJSON());
    }
  });

  // Stream remoto recibido → pasarlo a la UI para reproducirlo
  peerConnection.addEventListener('track', (event) => {
    if (event.streams && event.streams[0]) {
      console.log('[webrtc] track remoto recibido');
      handlers.onRemoteStream?.(event.streams[0]);
    }
  });

  // Cambios en el estado de la conexión
  peerConnection.addEventListener('connectionstatechange', () => {
    const state = peerConnection?.connectionState;
    console.log('[webrtc] connectionState:', state);
    handlers.onConnectionStateChange?.(state);
  });

  peerConnection.addEventListener('iceconnectionstatechange', () => {
    const state = peerConnection?.iceConnectionState;
    console.log('[webrtc] iceConnectionState:', state);
    handlers.onIceStateChange?.(state);
  });

  return peerConnection;
}

// ── Iniciar llamada (quien crea la sala) ──────────────────────────────────────
export async function startCall(roomCode) {
  try {
    const stream = await getLocalStream();
    const pc = buildPeerConnection(roomCode);

    stream.getTracks().forEach((track) => {
      pc.addTrack(track, stream);
    });

    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });
    await pc.setLocalDescription(offer);
    sendOffer(roomCode, offer);

    console.log('[webrtc] offer enviado');
  } catch (err) {
    console.error('[webrtc] error en startCall:', err.message);
    throw err;
  }
}

// ── Responder a offer (quien se une a la sala) ────────────────────────────────
export async function handleOffer(roomCode, offerData) {
  try {
    const stream = await getLocalStream();
    const pc = buildPeerConnection(roomCode);

    stream.getTracks().forEach((track) => {
      pc.addTrack(track, stream);
    });

    await pc.setRemoteDescription(new RTCSessionDescription(offerData));

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sendAnswer(roomCode, answer);

    console.log('[webrtc] answer enviado');
  } catch (err) {
    console.error('[webrtc] error en handleOffer:', err.message);
    throw err;
  }
}

// ── Procesar answer recibido ──────────────────────────────────────────────────
export async function handleAnswer(answerData) {
  if (!peerConnection) {
    console.warn('[webrtc] handleAnswer: no hay peerConnection');
    return;
  }
  try {
    await peerConnection.setRemoteDescription(
      new RTCSessionDescription(answerData)
    );
    console.log('[webrtc] remote description seteada (answer)');
  } catch (err) {
    console.error('[webrtc] error en handleAnswer:', err.message);
  }
}

// ── Agregar ICE candidate del peer ────────────────────────────────────────────
export async function handleIceCandidate(candidateData) {
  if (!peerConnection || !candidateData) return;
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidateData));
  } catch (err) {
    // Ignorar errores de ICE candidates tardíos
    console.warn('[webrtc] ICE candidate ignorado:', err.message);
  }
}

// ── Silenciar / activar micrófono ─────────────────────────────────────────────
export function setMuted(muted) {
  if (!localStream) return;
  localStream.getAudioTracks().forEach((track) => {
    track.enabled = !muted;
  });
  console.log('[webrtc] micrófono', muted ? 'silenciado' : 'activado');
}

// ── Terminar llamada y liberar recursos ───────────────────────────────────────
export function endCall() {
  try {
    localStream?.getTracks().forEach((t) => t.stop());
    peerConnection?.close();
  } catch (err) {
    console.warn('[webrtc] error al limpiar:', err.message);
  } finally {
    localStream = null;
    peerConnection = null;
    console.log('[webrtc] llamada terminada');
  }
}
