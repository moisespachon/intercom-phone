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
import { PermissionsAndroid, Platform } from 'react-native';
import { ICE_SERVERS } from '../config';

// Funciones de señalización — se configuran antes de cada llamada
// según el modo (online con Socket.io u offline con TCP local)
let _sendOffer = () => console.warn('[webrtc] sendOffer no configurado');
let _sendAnswer = () => console.warn('[webrtc] sendAnswer no configurado');
let _sendIceCandidate = () => console.warn('[webrtc] sendIceCandidate no configurado');
let _iceServers = ICE_SERVERS;

export function setSignalingFunctions({ sendOffer, sendAnswer, sendIceCandidate }) {
  _sendOffer = sendOffer;
  _sendAnswer = sendAnswer;
  _sendIceCandidate = sendIceCandidate;
}

// Permite sobreescribir ICE servers (ej. vacío para modo offline/hotspot)
export function setIceServers(servers) {
  _iceServers = servers;
  console.log('[webrtc] ICE servers configurados:', servers.length, 'servidor(es)');
}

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

// ── Pedir permiso de micrófono en Android ─────────────────────────────────────
async function requestMicPermission() {
  if (Platform.OS !== 'android') return true;

  try {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: 'Permiso de micrófono',
        message: 'Intercom necesita el micrófono para las llamadas de voz.',
        buttonPositive: 'Permitir',
        buttonNegative: 'Cancelar',
      }
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch (err) {
    console.warn('[webrtc] error pidiendo permiso:', err.message);
    return false;
  }
}

// ── Obtener audio del micrófono ───────────────────────────────────────────────
export async function getLocalStream() {
  if (localStream) return localStream;

  // Pedir permiso explícitamente antes de getUserMedia (crítico en MIUI/Xiaomi)
  const hasPermission = await requestMicPermission();
  if (!hasPermission) {
    throw new Error('Permiso de micrófono denegado. Ve a Ajustes → Apps → Intercom → Permisos.');
  }

  try {
    // Intentar primero con constraints mínimos para máxima compatibilidad
    try {
      localStream = await mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
    } catch (firstErr) {
      console.warn('[webrtc] primer intento falló, reintentando:', firstErr.message);
      // Segundo intento con objeto de constraints explícito
      localStream = await mediaDevices.getUserMedia({
        audio: { mandatory: {} },
        video: false,
      });
    }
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
    iceServers: _iceServers,
    // Usar solo audio (no video) — reduce uso de datos
    sdpSemantics: 'unified-plan',
    iceTransportPolicy: 'all', // intentar P2P directo, caer en TURN si es necesario
  });

  // ICE candidate listo → enviarlo al otro peer
  peerConnection.addEventListener('icecandidate', ({ candidate }) => {
    if (candidate) {
      _sendIceCandidate(roomCode, candidate.toJSON());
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

// ── Esperar a que ICE gathering termine ───────────────────────────────────────
function waitForIceComplete(pc) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') {
      resolve(pc.localDescription);
      return;
    }
    const onStateChange = () => {
      if (pc.iceGatheringState === 'complete') {
        resolve(pc.localDescription);
      }
    };
    pc.addEventListener('icegatheringstatechange', onStateChange);
    // Fallback: resolver tras 8 segundos aunque no esté completo
    setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onStateChange);
      resolve(pc.localDescription);
    }, 8000);
  });
}

// ── Crear offer y esperar ICE completo (modo QR offline) ──────────────────────
export async function createOfferFull(roomCode) {
  const stream = await getLocalStream();
  const pc = buildPeerConnection(roomCode);
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));

  const offer = await pc.createOffer({
    offerToReceiveAudio: true,
    offerToReceiveVideo: false,
  });
  await pc.setLocalDescription(offer);
  console.log('[webrtc] esperando ICE gathering para offer...');
  const finalSdp = await waitForIceComplete(pc);
  console.log('[webrtc] offer completo con candidatos ICE');
  return finalSdp;
}

// ── Responder a offer y esperar ICE completo (modo QR offline) ────────────────
export async function createAnswerFull(roomCode, offerData) {
  const stream = await getLocalStream();
  const pc = buildPeerConnection(roomCode);
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));

  await pc.setRemoteDescription(new RTCSessionDescription(offerData));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  console.log('[webrtc] esperando ICE gathering para answer...');
  const finalSdp = await waitForIceComplete(pc);
  console.log('[webrtc] answer completo con candidatos ICE');
  return finalSdp;
}

// ── Aplicar answer recibido por QR (el host lo aplica al recibir el answer) ───
export async function applyRemoteAnswer(answerData) {
  if (!peerConnection) throw new Error('Sin peerConnection');
  await peerConnection.setRemoteDescription(new RTCSessionDescription(answerData));
  console.log('[webrtc] answer remoto aplicado por QR');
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
    _sendOffer(roomCode, offer);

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
    _sendAnswer(roomCode, answer);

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
