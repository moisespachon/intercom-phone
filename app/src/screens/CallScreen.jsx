import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Clipboard,
  Vibration,
  AppState,
} from 'react-native';
import { RTCView } from 'react-native-webrtc';
import {
  getSocket,
  sendChatMessage,
  sendCallEnd,
  disconnectSocket,
} from '../services/socket';
import {
  startCall,
  handleOffer,
  handleAnswer,
  handleIceCandidate,
  setWebRTCHandlers,
  setMuted,
  endCall,
} from '../services/webrtc';
import { setupReconnect, clearReconnect } from '../services/reconnect';

// ── Estados de la llamada ─────────────────────────────────────────────────────
const CALL_STATE = {
  WAITING: 'waiting',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  ENDED: 'ended',
};

// ── Configuración del estado ──────────────────────────────────────────────────
const STATE_CONFIG = {
  [CALL_STATE.WAITING]: {
    emoji: '📡',
    title: 'Sala creada',
    color: '#4ade80',
  },
  [CALL_STATE.CONNECTING]: {
    emoji: '🔄',
    title: 'Conectando...',
    color: '#facc15',
  },
  [CALL_STATE.CONNECTED]: {
    emoji: '🎧',
    title: 'En llamada',
    color: '#4ade80',
  },
  [CALL_STATE.RECONNECTING]: {
    emoji: '📶',
    title: 'Reconectando...',
    color: '#f97316',
  },
};

export default function CallScreen({ route, navigation }) {
  const { roomCode, userName, isCreator } = route.params;

  const [callState, setCallState] = useState(
    isCreator ? CALL_STATE.WAITING : CALL_STATE.CONNECTING
  );
  const [isMuted, setIsMuted] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [peerName, setPeerName] = useState('');
  const [remoteStream, setRemoteStream] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [callDuration, setCallDuration] = useState(0);

  const chatRef = useRef(null);
  const callTimerRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);

  // ── Formatea segundos a MM:SS ─────────────────────────────────────────────
  function formatDuration(secs) {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // ── Setup al montar ───────────────────────────────────────────────────────
  useEffect(() => {
    const socket = getSocket();

    // ── Handlers WebRTC ───────────────────────────────────────────────────────
    setWebRTCHandlers({
      onRemoteStream: (stream) => {
        setRemoteStream(stream);
        setCallState(CALL_STATE.CONNECTED);
        // Iniciar contador de duración
        callTimerRef.current = setInterval(() => {
          setCallDuration((d) => d + 1);
        }, 1000);
      },
      onConnectionStateChange: (state) => {
        if (state === 'disconnected' || state === 'failed') {
          setCallState(CALL_STATE.RECONNECTING);
        } else if (state === 'connected') {
          setCallState(CALL_STATE.CONNECTED);
        }
      },
    });

    // ── Reconexión automática ─────────────────────────────────────────────────
    setupReconnect({
      roomCode,
      userName,
      isCreator,
      onStateChange: (state) => {
        if (state === 'reconnecting') setCallState(CALL_STATE.RECONNECTING);
        if (state === 'reconnected') setCallState(CALL_STATE.CONNECTING);
        if (state === 'failed') {
          Alert.alert(
            'Sin conexión',
            'No se pudo reconectar. Revisa tu señal de datos.',
            [{ text: 'Salir', onPress: () => doHangUp() }]
          );
        }
      },
    });

    // ── Señalización WebRTC ───────────────────────────────────────────────────
    socket.on('peer-joined', async ({ name }) => {
      setPeerName(name);
      setCallState(CALL_STATE.CONNECTING);
      if (isCreator) {
        await startCall(roomCode);
      }
    });

    socket.on('webrtc-offer', async ({ offer }) => {
      await handleOffer(roomCode, offer);
    });

    socket.on('webrtc-answer', async ({ answer }) => {
      await handleAnswer(answer);
    });

    socket.on('webrtc-ice-candidate', async ({ candidate }) => {
      await handleIceCandidate(candidate);
    });

    // ── Chat ──────────────────────────────────────────────────────────────────
    socket.on('chat-message', (msg) => {
      Vibration.vibrate([0, 80, 60, 80]); // doble vibración suave
      setMessages((prev) => [...prev, { ...msg, isMe: false }]);
      if (!showChat) setUnreadCount((n) => n + 1);
    });

    // ── Fin de llamada ────────────────────────────────────────────────────────
    socket.on('call-ended', () => callEndedByPeer());
    socket.on('peer-disconnected', () => callEndedByPeer());

    // ── AppState: vuelve al frente después de background ─────────────────────
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === 'active'
      ) {
        console.log('[app] volvió al frente');
      }
      appStateRef.current = nextState;
    });

    return () => {
      socket.off('peer-joined');
      socket.off('webrtc-offer');
      socket.off('webrtc-answer');
      socket.off('webrtc-ice-candidate');
      socket.off('chat-message');
      socket.off('call-ended');
      socket.off('peer-disconnected');
      clearReconnect();
      clearInterval(callTimerRef.current);
      appStateSub.remove();
    };
  }, []);

  // ── Limpiar unread cuando se abre el chat ─────────────────────────────────
  useEffect(() => {
    if (showChat) setUnreadCount(0);
  }, [showChat]);

  // ── Colgar (iniciado por mí) ──────────────────────────────────────────────
  const doHangUp = useCallback(() => {
    clearInterval(callTimerRef.current);
    clearReconnect();
    sendCallEnd(roomCode);
    endCall();
    disconnectSocket();
    navigation.replace('Home');
  }, [roomCode, navigation]);

  // ── Llamada terminada por el otro ─────────────────────────────────────────
  function callEndedByPeer() {
    clearInterval(callTimerRef.current);
    clearReconnect();
    endCall();
    Alert.alert('Llamada terminada', 'Tu pareja colgó la llamada.', [
      {
        text: 'OK',
        onPress: () => {
          disconnectSocket();
          navigation.replace('Home');
        },
      },
    ]);
  }

  // ── Mute ──────────────────────────────────────────────────────────────────
  function toggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    setMuted(next);
  }

  // ── Enviar mensaje de chat ────────────────────────────────────────────────
  function sendMessage() {
    const msg = chatInput.trim();
    if (!msg) return;
    const payload = {
      id: Date.now().toString(),
      message: msg,
      senderName: userName,
      timestamp: new Date().toISOString(),
      isMe: true,
    };
    setMessages((prev) => [...prev, payload]);
    sendChatMessage(roomCode, msg, userName);
    setChatInput('');
    setTimeout(() => chatRef.current?.scrollToEnd(), 100);
  }

  function copyCode() {
    Clipboard.setString(roomCode);
    Alert.alert('✅ Copiado', `Código "${roomCode}" copiado.`);
  }

  const stateInfo = STATE_CONFIG[callState] ?? STATE_CONFIG[CALL_STATE.CONNECTING];

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* ── HEADER ─────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity onPress={copyCode}>
          <Text style={styles.roomCode}>🔑 {roomCode}</Text>
        </TouchableOpacity>
        <Text style={styles.peerName}>
          {peerName ? `👤 ${peerName}` : '⏳ Esperando pareja...'}
        </Text>
        {callState === CALL_STATE.CONNECTED && (
          <Text style={styles.duration}>🕐 {formatDuration(callDuration)}</Text>
        )}
      </View>

      {/* ── ESTADO CENTRAL ─────────────────────────────────────────────────── */}
      <View style={styles.callVisual}>
        <Text style={styles.stateEmoji}>{stateInfo.emoji}</Text>
        <Text style={[styles.stateTitle, { color: stateInfo.color }]}>
          {stateInfo.title}
        </Text>

        {callState === CALL_STATE.WAITING && (
          <>
            <Text style={styles.stateSub}>
              Comparte el código{' '}
              <Text style={styles.codeHighlight}>{roomCode}</Text>
              {'\n'}con tu pareja
            </Text>
            <TouchableOpacity style={styles.copyBtn} onPress={copyCode}>
              <Text style={styles.copyBtnText}>📋 Copiar código</Text>
            </TouchableOpacity>
          </>
        )}

        {callState === CALL_STATE.CONNECTING && (
          <Text style={styles.stateSub}>Estableciendo canal de audio...</Text>
        )}

        {callState === CALL_STATE.CONNECTED && (
          <Text style={styles.stateSub}>
            {isMuted ? '🔇 Micrófono silenciado' : '🎤 Micrófono activo'}
          </Text>
        )}

        {callState === CALL_STATE.RECONNECTING && (
          <Text style={styles.stateSub}>
            Señal perdida, reconectando...{'\n'}
            El audio volverá automáticamente
          </Text>
        )}

        {/* Stream remoto invisible — activa el audio */}
        {remoteStream && (
          <RTCView streamURL={remoteStream.toURL()} style={{ width: 0, height: 0 }} />
        )}
      </View>

      {/* ── CHAT ───────────────────────────────────────────────────────────── */}
      {showChat && (
        <View style={styles.chatContainer}>
          <FlatList
            ref={chatRef}
            data={messages}
            keyExtractor={(item) => item.id}
            onContentSizeChange={() => chatRef.current?.scrollToEnd()}
            ListEmptyComponent={
              <Text style={styles.chatEmpty}>
                Envía un mensaje a tu pareja 👇
              </Text>
            }
            renderItem={({ item }) => (
              <View style={[styles.bubble, item.isMe ? styles.bubbleMe : styles.bubblePeer]}>
                {!item.isMe && (
                  <Text style={styles.bubbleName}>{item.senderName}</Text>
                )}
                <Text style={styles.bubbleText}>{item.message}</Text>
              </View>
            )}
            style={styles.chatList}
            contentContainerStyle={{ paddingVertical: 8, flexGrow: 1 }}
          />
          <View style={styles.chatInputRow}>
            <TextInput
              style={styles.chatInput}
              placeholder="Escribe un mensaje..."
              placeholderTextColor="#555"
              value={chatInput}
              onChangeText={setChatInput}
              onSubmitEditing={sendMessage}
              returnKeyType="send"
              blurOnSubmit={false}
            />
            <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
              <Text style={styles.sendBtnText}>➤</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── CONTROLES ──────────────────────────────────────────────────────── */}
      <View style={styles.controls}>
        {/* Mute */}
        <TouchableOpacity
          style={[styles.controlBtn, isMuted && styles.controlBtnMuted]}
          onPress={toggleMute}
        >
          <Text style={styles.controlIcon}>{isMuted ? '🔇' : '🎤'}</Text>
          <Text style={styles.controlLabel}>{isMuted ? 'Activar' : 'Silenciar'}</Text>
        </TouchableOpacity>

        {/* Colgar */}
        <TouchableOpacity style={styles.hangupBtn} onPress={doHangUp}>
          <Text style={styles.hangupIcon}>📵</Text>
        </TouchableOpacity>

        {/* Chat con badge de no leídos */}
        <TouchableOpacity
          style={[styles.controlBtn, showChat && styles.controlBtnChatOpen]}
          onPress={() => setShowChat((v) => !v)}
        >
          <View>
            <Text style={styles.controlIcon}>💬</Text>
            {unreadCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount}</Text>
              </View>
            )}
          </View>
          <Text style={styles.controlLabel}>Chat</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ── Estilos ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f0f',
  },
  header: {
    alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 56 : 40,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  roomCode: {
    color: '#4ade80',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 3,
  },
  peerName: {
    color: '#aaa',
    fontSize: 15,
    marginTop: 6,
  },
  duration: {
    color: '#666',
    fontSize: 13,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  callVisual: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  stateEmoji: {
    fontSize: 80,
    marginBottom: 20,
  },
  stateTitle: {
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 10,
  },
  stateSub: {
    color: '#888',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  codeHighlight: {
    color: '#4ade80',
    fontWeight: '800',
    letterSpacing: 2,
  },
  copyBtn: {
    marginTop: 24,
    backgroundColor: '#1a3a2a',
    borderWidth: 1,
    borderColor: '#4ade80',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  copyBtnText: {
    color: '#4ade80',
    fontWeight: '700',
    fontSize: 15,
  },
  chatContainer: {
    height: 280,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
    backgroundColor: '#111',
  },
  chatList: {
    flex: 1,
    paddingHorizontal: 12,
  },
  chatEmpty: {
    color: '#555',
    textAlign: 'center',
    marginTop: 40,
    fontSize: 14,
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 14,
    marginVertical: 4,
  },
  bubbleMe: {
    backgroundColor: '#1e3a5f',
    alignSelf: 'flex-end',
  },
  bubblePeer: {
    backgroundColor: '#1e1e1e',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  bubbleName: {
    color: '#4ade80',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
  },
  bubbleText: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 20,
  },
  chatInputRow: {
    flexDirection: 'row',
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
    gap: 8,
  },
  chatInput: {
    flex: 1,
    backgroundColor: '#0f0f0f',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#333',
    color: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 9,
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: {
    color: '#fff',
    fontSize: 18,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 24,
    paddingBottom: Platform.OS === 'ios' ? 44 : 24,
    borderTopWidth: 1,
    borderTopColor: '#1a1a1a',
  },
  controlBtn: {
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    borderRadius: 50,
    width: 72,
    height: 72,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  controlBtnMuted: {
    backgroundColor: '#2d1515',
    borderColor: '#ef4444',
  },
  controlBtnChatOpen: {
    backgroundColor: '#1e3a5f',
    borderColor: '#2563eb',
  },
  controlIcon: {
    fontSize: 26,
    textAlign: 'center',
  },
  controlLabel: {
    color: '#666',
    fontSize: 10,
    marginTop: 2,
  },
  hangupBtn: {
    backgroundColor: '#7f1d1d',
    borderRadius: 50,
    width: 82,
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ef4444',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  hangupIcon: {
    fontSize: 34,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#ef4444',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
  },
});
