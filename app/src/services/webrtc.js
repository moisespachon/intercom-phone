import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
} from 'react-native-webrtc';
import { ICE_SERVERS } from '../config';
import {
  sendOffer,
  sendAnswer,
  sendIceCandidate,
} from './socket';

let peerConnection = null;
let localStream = null;

// ── Callbacks que la UI puede registrar ──────────────────────────────────────
const handlers = {
  onRemoteStream: null,   // (stream) => void
  onConnectionStateChange: null, // (state) => void
  onIceStateChange: null, // (state) => void
};

export function setWebRTCHandlers(h) {
  Object.assign(handlers, h);
}

// ── Obtener audio del micrófono ───────────────────────────────────────────────
export async function getLocalStream() {
  if (localStream) return localStream;

  localStream = await mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });

  return localStream;
}

// ── Crear la conexión peer ────────────────────────────────────────────────────
function createPeerConnection(roomCode) {
  if (peerConnection) {
    peerConnection.close();
  }

  peerConnection = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  // Cuando tenemos un ICE candidate, lo mandamos al otro peer via señalización
  peerConnection.addEventListener('icecandidate', ({ candidate }) => {
    if (candidate) {
      sendIceCandidate(roomCode, candidate.toJSON());
    }
  });

  // Cuando llega el stream de audio remoto
  peerConnection.addEventListener('track', (event) => {
    const [remoteStream] = event.streams;
    console.log('[webrtc] stream remoto recibido');
    handlers.onRemoteStream?.(remoteStream);
  });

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

// ── Quien CREA la sala inicia la llamada (offer) ─────────────────────────────
export async function startCall(roomCode) {
  const stream = await getLocalStream();
  const pc = createPeerConnection(roomCode);

  // Agregar pistas de audio locales
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));

  // Crear y enviar offer
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  sendOffer(roomCode, offer);

  console.log('[webrtc] offer enviado');
}

// ── Quien SE UNE responde con answer ─────────────────────────────────────────
export async function handleOffer(roomCode, offerData) {
  const stream = await getLocalStream();
  const pc = createPeerConnection(roomCode);

  stream.getTracks().forEach((track) => pc.addTrack(track, stream));

  await pc.setRemoteDescription(new RTCSessionDescription(offerData));

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  sendAnswer(roomCode, answer);

  console.log('[webrtc] answer enviado');
}

// ── Procesar answer recibido ──────────────────────────────────────────────────
export async function handleAnswer(answerData) {
  if (!peerConnection) return;
  await peerConnection.setRemoteDescription(
    new RTCSessionDescription(answerData)
  );
  console.log('[webrtc] answer procesado — conexión establecida');
}

// ── Agregar ICE candidate del otro peer ──────────────────────────────────────
export async function handleIceCandidate(candidateData) {
  if (!peerConnection || !candidateData) return;
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidateData));
  } catch (e) {
    console.warn('[webrtc] error al agregar ICE candidate:', e.message);
  }
}

// ── Mutear/desmutear micrófono ────────────────────────────────────────────────
export function setMuted(muted) {
  if (!localStream) return;
  localStream.getAudioTracks().forEach((track) => {
    track.enabled = !muted;
  });
}

// ── Terminar llamada y limpiar recursos ───────────────────────────────────────
export function endCall() {
  localStream?.getTracks().forEach((t) => t.stop());
  peerConnection?.close();
  localStream = null;
  peerConnection = null;
  console.log('[webrtc] llamada terminada, recursos liberados');
}
