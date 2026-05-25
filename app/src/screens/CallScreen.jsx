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
  getLocalStream,
} from '../services/webrtc';

// ── Estados de la llamada ─────────────────────────────────────────────────────
const CALL_STATE = {
  WAITING: 'waiting',       // Esperando que el otro se una
  CONNECTING: 'connecting', // Señalización en progreso
  CONNECTED: 'connected',   // Audio activo
  ENDED: 'ended',           // Llamada terminada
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
  const [connectionInfo, setConnectionInfo] = useState('');

  const chatRef = useRef(null);
  const socketRef = useRef(null);

  // ── Setup al montar ───────────────────────────────────────────────────────────
  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;

    // Handlers WebRTC
    setWebRTCHandlers({
      onRemoteStream: (stream) => {
        setRemoteStream(stream);
        setCallState(CALL_STATE.CONNECTED);
        console.log('[call] stream remoto activo');
      },
      onConnectionStateChange: (state) => {
        if (state === 'failed' || state === 'disconnected') {
          setConnectionInfo('⚠️ Conexión inestable...');
        } else if (state === 'connected') {
          setConnectionInfo('');
        }
      },
      onIceStateChange: (state) => {
        if (state === 'checking') setConnectionInfo('🔄 Conectando...');
        if (state === 'connected') setConnectionInfo('');
        if (state === 'failed') setConnectionInfo('❌ No se pudo conectar');
      },
    });

    // ── El otro se unió → si soy el creador, inicio la llamada ─────────────────
    socket.on('peer-joined', async ({ name }) => {
      setPeerName(name);
      setCallState(CALL_STATE.CONNECTING);
      if (isCreator) {
        console.log('[call] peer se unió, iniciando offer...');
        await startCall(roomCode);
      }
    });

    // ── Recibí un offer → respondo con answer ───────────────────────────────────
    socket.on('webrtc-offer', async ({ offer }) => {
      console.log('[call] offer recibido');
      await handleOffer(roomCode, offer);
    });

    // ── Recibí answer → conexión establecida ────────────────────────────────────
    socket.on('webrtc-answer', async ({ answer }) => {
      console.log('[call] answer recibido');
      await handleAnswer(answer);
    });

    // ── ICE candidate del peer ──────────────────────────────────────────────────
    socket.on('webrtc-ice-candidate', async ({ candidate }) => {
      await handleIceCandidate(candidate);
    });

    // ── Mensaje de chat ─────────────────────────────────────────────────────────
    socket.on('chat-message', (msg) => {
      Vibration.vibrate(100);
      setMessages((prev) => [...prev, { ...msg, isMe: false }]);
    });

    // ── El otro colgó ───────────────────────────────────────────────────────────
    socket.on('call-ended', () => {
      handleCallEnded('Tu pareja terminó la llamada.');
    });

    // ── El otro se desconectó ───────────────────────────────────────────────────
    socket.on('peer-disconnected', () => {
      handleCallEnded('Tu pareja se desconectó.');
    });

    // Si no soy el creador, ya llegué a una sala con alguien esperando
    // La llamada se inicia cuando el peer-joined llega al creador
    if (!isCreator) {
      // El creador recibirá el evento peer-joined y mandará el offer
      setCallState(CALL_STATE.CONNECTING);
    }

    return () => {
      socket.off('peer-joined');
      socket.off('webrtc-offer');
      socket.off('webrtc-answer');
      socket.off('webrtc-ice-candidate');
      socket.off('chat-message');
      socket.off('call-ended');
      socket.off('peer-disconnected');
    };
  }, []);

  // ── Colgar ────────────────────────────────────────────────────────────────────
  const hangUp = useCallback(() => {
    sendCallEnd(roomCode);
    endCall();
    disconnectSocket();
    navigation.replace('Home');
  }, [roomCode, navigation]);

  function handleCallEnded(message) {
    endCall();
    Alert.alert('Llamada terminada', message, [
      {
        text: 'OK',
        onPress: () => {
          disconnectSocket();
          navigation.replace('Home');
        },
      },
    ]);
  }

  // ── Mute ──────────────────────────────────────────────────────────────────────
  function toggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    setMuted(next);
  }

  // ── Chat ──────────────────────────────────────────────────────────────────────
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
  }

  // ── Copiar código de sala ─────────────────────────────────────────────────────
  function copyRoomCode() {
    Clipboard.setString(roomCode);
    Alert.alert('✅ Copiado', `Código "${roomCode}" copiado al portapapeles.`);
  }

  // ── Renderizado ───────────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={copyRoomCode}>
          <Text style={styles.roomCode}>🔑 {roomCode}</Text>
        </TouchableOpacity>
        <Text style={styles.peerName}>
          {peerName ? `📞 ${peerName}` : '⏳ Esperando pareja...'}
        </Text>
        {connectionInfo ? (
          <Text style={styles.connectionInfo}>{connectionInfo}</Text>
        ) : null}
      </View>

      {/* Estado de la llamada */}
      <View style={styles.callVisual}>
        {callState === CALL_STATE.WAITING && (
          <View style={styles.statusBox}>
            <Text style={styles.statusEmoji}>📡</Text>
            <Text style={styles.statusTitle}>Sala creada</Text>
            <Text style={styles.statusSub}>
              Comparte el código{' '}
              <Text style={styles.codeHighlight}>{roomCode}</Text>
              {'\n'}con tu pareja para que se una
            </Text>
            <TouchableOpacity style={styles.copyBtn} onPress={copyRoomCode}>
              <Text style={styles.copyBtnText}>Copiar código</Text>
            </TouchableOpacity>
          </View>
        )}

        {callState === CALL_STATE.CONNECTING && (
          <View style={styles.statusBox}>
            <Text style={styles.statusEmoji}>🔄</Text>
            <Text style={styles.statusTitle}>Conectando...</Text>
            <Text style={styles.statusSub}>Estableciendo canal de audio</Text>
          </View>
        )}

        {callState === CALL_STATE.CONNECTED && (
          <View style={styles.statusBox}>
            <Text style={styles.statusEmoji}>🎧</Text>
            <Text style={styles.statusTitle}>En llamada</Text>
            <Text style={styles.statusSub}>
              {isMuted ? '🔇 Micrófono apagado' : '🎤 Micrófono activo'}
            </Text>
            {/* RTCView invisible — solo para activar el stream de audio remoto */}
            {remoteStream && (
              <RTCView
                streamURL={remoteStream.toURL()}
                style={{ width: 0, height: 0 }}
              />
            )}
          </View>
        )}
      </View>

      {/* Chat */}
      {showChat && (
        <View style={styles.chatContainer}>
          <FlatList
            ref={chatRef}
            data={messages}
            keyExtractor={(item) => item.id}
            onContentSizeChange={() => chatRef.current?.scrollToEnd()}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.bubble,
                  item.isMe ? styles.bubbleMe : styles.bubblePeer,
                ]}
              >
                {!item.isMe && (
                  <Text style={styles.bubbleName}>{item.senderName}</Text>
                )}
                <Text style={styles.bubbleText}>{item.message}</Text>
              </View>
            )}
            style={styles.chatList}
            contentContainerStyle={{ paddingVertical: 8 }}
          />
          <View style={styles.chatInputRow}>
            <TextInput
              style={styles.chatInput}
              placeholder="Escribe..."
              placeholderTextColor="#555"
              value={chatInput}
              onChangeText={setChatInput}
              onSubmitEditing={sendMessage}
              returnKeyType="send"
            />
            <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
              <Text style={styles.sendBtnText}>➤</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Controles */}
      <View style={styles.controls}>
        {/* Mute */}
        <TouchableOpacity
          style={[styles.controlBtn, isMuted && styles.controlBtnActive]}
          onPress={toggleMute}
        >
          <Text style={styles.controlIcon}>{isMuted ? '🔇' : '🎤'}</Text>
          <Text style={styles.controlLabel}>{isMuted ? 'Activar' : 'Silenciar'}</Text>
        </TouchableOpacity>

        {/* Colgar */}
        <TouchableOpacity style={styles.hangupBtn} onPress={hangUp}>
          <Text style={styles.hangupIcon}>📵</Text>
        </TouchableOpacity>

        {/* Chat */}
        <TouchableOpacity
          style={[styles.controlBtn, showChat && styles.controlBtnActive]}
          onPress={() => setShowChat((v) => !v)}
        >
          <Text style={styles.controlIcon}>💬</Text>
          <Text style={styles.controlLabel}>Chat</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f0f',
  },
  header: {
    alignItems: 'center',
    paddingTop: 56,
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
  connectionInfo: {
    color: '#facc15',
    fontSize: 13,
    marginTop: 4,
  },
  callVisual: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBox: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  statusEmoji: {
    fontSize: 72,
    marginBottom: 16,
  },
  statusTitle: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '700',
    marginBottom: 8,
  },
  statusSub: {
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
    marginTop: 20,
    backgroundColor: '#1a3a2a',
    borderWidth: 1,
    borderColor: '#4ade80',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  copyBtnText: {
    color: '#4ade80',
    fontWeight: '700',
    fontSize: 15,
  },
  chatContainer: {
    height: 260,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
    backgroundColor: '#111',
  },
  chatList: {
    flex: 1,
    paddingHorizontal: 12,
  },
  bubble: {
    maxWidth: '80%',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginVertical: 4,
  },
  bubbleMe: {
    backgroundColor: '#1e3a5f',
    alignSelf: 'flex-end',
  },
  bubblePeer: {
    backgroundColor: '#1a1a1a',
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
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#333',
    color: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 20,
    paddingHorizontal: 16,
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
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    borderTopWidth: 1,
    borderTopColor: '#1a1a1a',
  },
  controlBtn: {
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    borderRadius: 50,
    width: 70,
    height: 70,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  controlBtnActive: {
    backgroundColor: '#1e3a5f',
    borderColor: '#2563eb',
  },
  controlIcon: {
    fontSize: 24,
  },
  controlLabel: {
    color: '#888',
    fontSize: 10,
    marginTop: 2,
  },
  hangupBtn: {
    backgroundColor: '#7f1d1d',
    borderRadius: 50,
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ef4444',
  },
  hangupIcon: {
    fontSize: 32,
  },
});
