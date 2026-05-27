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
  StatusBar,
} from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { Ionicons } from '@expo/vector-icons';
import {
  getSocket,
  sendChatMessage,
  sendCallEnd,
  disconnectSocket,
  sendOffer as socketSendOffer,
  sendAnswer as socketSendAnswer,
  sendIceCandidate as socketSendIce,
} from '../services/socket';
import {
  startCall,
  handleOffer,
  handleAnswer,
  handleIceCandidate,
  setWebRTCHandlers,
  setSignalingFunctions,
  setIceServers,
  setMuted,
  endCall,
  getLocalStream,
} from '../services/webrtc';
import {
  localSocket,
  startLocalServer,
  connectToLocalHost,
  sendLocalOffer,
  sendLocalAnswer,
  sendLocalIceCandidate,
  sendLocalChatMessage,
  sendLocalCallEnd,
  disconnectLocal,
} from '../services/localSignaling';
import { setupReconnect, clearReconnect } from '../services/reconnect';
import { C, FONT, RADIUS, SHADOW } from '../theme';

// ── Estados de la llamada ─────────────────────────────────────────────────────
const CALL_STATE = {
  WAITING:      'waiting',
  CONNECTING:   'connecting',
  CONNECTED:    'connected',
  RECONNECTING: 'reconnecting',
  ENDED:        'ended',
};

const STATE_CONFIG = {
  [CALL_STATE.WAITING]: {
    icon: 'radio-outline',
    iconColor: C.primary,
    title: 'Sala creada',
    ringColor: C.primaryGlow,
    ringBorder: C.primary,
  },
  [CALL_STATE.CONNECTING]: {
    icon: 'sync-outline',
    iconColor: C.warning,
    title: 'Conectando…',
    ringColor: 'rgba(245,158,11,0.12)',
    ringBorder: C.warning,
  },
  [CALL_STATE.CONNECTED]: {
    icon: 'headset-outline',
    iconColor: C.success,
    title: 'En llamada',
    ringColor: C.successGlow,
    ringBorder: C.success,
  },
  [CALL_STATE.RECONNECTING]: {
    icon: 'cellular-outline',
    iconColor: '#F97316',
    title: 'Reconectando…',
    ringColor: 'rgba(249,115,22,0.12)',
    ringBorder: '#F97316',
  },
};

export default function CallScreen({ route, navigation }) {
  const { roomCode, userName, isCreator, offlineMode = false, hostIp } = route.params;

  const [callState, setCallState] = useState(
    isCreator ? CALL_STATE.WAITING : CALL_STATE.CONNECTING
  );
  const [isMuted,      setIsMuted]      = useState(false);
  const [showChat,     setShowChat]     = useState(false);
  const [messages,     setMessages]     = useState([]);
  const [chatInput,    setChatInput]    = useState('');
  const [peerName,     setPeerName]     = useState('');
  const [remoteStream, setRemoteStream] = useState(null);
  const [unreadCount,  setUnreadCount]  = useState(0);
  const [callDuration, setCallDuration] = useState(0);
  const [codeCopied,   setCodeCopied]   = useState(false);

  const chatRef      = useRef(null);
  const callTimerRef = useRef(null);
  const appStateRef  = useRef(AppState.currentState);

  function formatDuration(secs) {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // ── Setup al montar ───────────────────────────────────────────────────────
  useEffect(() => {
    const socket = offlineMode ? localSocket : getSocket();

    if (offlineMode) {
      setIceServers([]);
      setSignalingFunctions({
        sendOffer:        (_, offer)     => sendLocalOffer(offer),
        sendAnswer:       (_, answer)    => sendLocalAnswer(answer),
        sendIceCandidate: (_, candidate) => sendLocalIceCandidate(candidate),
      });
    } else {
      setSignalingFunctions({
        sendOffer:        (code, offer)     => socketSendOffer(code, offer),
        sendAnswer:       (code, answer)    => socketSendAnswer(code, answer),
        sendIceCandidate: (code, candidate) => socketSendIce(code, candidate),
      });
    }

    setWebRTCHandlers({
      onRemoteStream: (stream) => {
        setRemoteStream(stream);
        setCallState(CALL_STATE.CONNECTED);
        callTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);
      },
      onConnectionStateChange: (state) => {
        if (state === 'disconnected' || state === 'failed') setCallState(CALL_STATE.RECONNECTING);
        else if (state === 'connected') setCallState(CALL_STATE.CONNECTED);
      },
    });

    if (offlineMode) {
      if (isCreator) {
        startLocalServer(() => console.log('[call] servidor local listo'));
      } else {
        connectToLocalHost(hostIp, userName);
      }
    }

    getLocalStream()
      .then(() => console.log('[call] micrófono listo'))
      .catch(() =>
        Alert.alert(
          'Permiso de micrófono',
          'La app necesita acceso al micrófono.\n\nVe a Ajustes → Apps → Intercom → Permisos → Micrófono.',
          [{ text: 'OK' }]
        )
      );

    if (!offlineMode) {
      setupReconnect({
        roomCode, userName, isCreator,
        onStateChange: (state) => {
          if (state === 'reconnecting') setCallState(CALL_STATE.RECONNECTING);
          if (state === 'reconnected')  setCallState(CALL_STATE.CONNECTING);
          if (state === 'failed') {
            Alert.alert('Sin conexión', 'No se pudo reconectar.', [
              { text: 'Salir', onPress: () => doHangUp() },
            ]);
          }
        },
      });
    }

    socket.on('peer-joined', async ({ name }) => {
      setPeerName(name);
      setCallState(CALL_STATE.CONNECTING);
      if (isCreator) {
        try { await startCall(roomCode); } catch (e) {
          Alert.alert('Error de micrófono', `No se pudo acceder al micrófono: ${e.message}`);
        }
      }
    });

    socket.on('webrtc-offer',         async ({ offer })     => { try { await handleOffer(roomCode, offer); } catch (e) { Alert.alert('Error de conexión', e.message); } });
    socket.on('webrtc-answer',        async ({ answer })    => { await handleAnswer(answer); });
    socket.on('webrtc-ice-candidate', async ({ candidate }) => { await handleIceCandidate(candidate); });

    socket.on('chat-message', (msg) => {
      Vibration.vibrate([0, 60, 40, 60]);
      setMessages((prev) => [...prev, { ...msg, isMe: false }]);
      if (!showChat) setUnreadCount((n) => n + 1);
    });

    socket.on('call-ended',       () => callEndedByPeer());
    socket.on('peer-disconnected', () => callEndedByPeer());

    if (offlineMode && !isCreator) socket.on('scanning', () => setCallState(CALL_STATE.CONNECTING));

    if (offlineMode) {
      socket.on('connect-failed', ({ reason }) => {
        endCall();
        Alert.alert(
          'Sin conexión',
          `No se encontró al host en ${hostIp || '192.168.43.1'}.\n\nVerifica:\n• Hotspot activo\n• Conectado al hotspot correcto\n\nDetalle: ${reason}`,
          [{ text: 'Volver', onPress: () => navigation.replace('Home') }]
        );
      });
    }

    const appStateSub = AppState.addEventListener('change', (next) => { appStateRef.current = next; });

    return () => {
      socket.off('peer-joined');
      socket.off('webrtc-offer');
      socket.off('webrtc-answer');
      socket.off('webrtc-ice-candidate');
      socket.off('chat-message');
      socket.off('call-ended');
      socket.off('peer-disconnected');
      socket.off('connect-failed');
      socket.off('scanning');
      if (!offlineMode) clearReconnect();
      clearInterval(callTimerRef.current);
      appStateSub.remove();
      if (offlineMode) disconnectLocal();
    };
  }, []);

  useEffect(() => { if (showChat) setUnreadCount(0); }, [showChat]);

  const doHangUp = useCallback(() => {
    clearInterval(callTimerRef.current);
    clearReconnect();
    if (offlineMode) { sendLocalCallEnd(); disconnectLocal(); }
    else             { sendCallEnd(roomCode); disconnectSocket(); }
    endCall();
    navigation.replace('Home');
  }, [roomCode, navigation, offlineMode]);

  function callEndedByPeer() {
    clearInterval(callTimerRef.current);
    clearReconnect();
    endCall();
    Alert.alert('Llamada terminada', 'Tu pareja colgó la llamada.', [{
      text: 'OK',
      onPress: () => {
        if (offlineMode) disconnectLocal(); else disconnectSocket();
        navigation.replace('Home');
      },
    }]);
  }

  function toggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    setMuted(next);
  }

  function sendMessage() {
    const msg = chatInput.trim();
    if (!msg) return;
    const payload = { id: Date.now().toString(), message: msg, senderName: userName, timestamp: new Date().toISOString(), isMe: true };
    setMessages((prev) => [...prev, payload]);
    if (offlineMode) sendLocalChatMessage(msg, userName);
    else             sendChatMessage(roomCode, msg, userName);
    setChatInput('');
    setTimeout(() => chatRef.current?.scrollToEnd(), 100);
  }

  function copyCode() {
    Clipboard.setString(roomCode);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  }

  const stateInfo = STATE_CONFIG[callState] ?? STATE_CONFIG[CALL_STATE.CONNECTING];

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      style={s.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* ── HEADER ─────────────────────────────────────────────────────────── */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          {offlineMode ? (
            <View style={s.offlinePill}>
              <Ionicons name="wifi-off-outline" size={13} color={C.warning} />
              <Text style={s.offlinePillText}>Sin internet</Text>
            </View>
          ) : (
            <TouchableOpacity style={s.codePill} onPress={copyCode} activeOpacity={0.7}>
              <Ionicons name="key-outline" size={14} color={C.success} />
              <Text style={s.codeText}>{roomCode}</Text>
              <Ionicons
                name={codeCopied ? 'checkmark-outline' : 'copy-outline'}
                size={14}
                color={codeCopied ? C.success : C.textMuted}
              />
            </TouchableOpacity>
          )}
        </View>

        <View style={s.headerCenter}>
          <Ionicons
            name={peerName ? 'person-circle-outline' : 'time-outline'}
            size={16}
            color={peerName ? C.success : C.textMuted}
          />
          <Text style={[s.peerNameText, { color: peerName ? C.textSub : C.textMuted }]}>
            {peerName || 'Esperando pareja…'}
          </Text>
        </View>

        {callState === CALL_STATE.CONNECTED && (
          <View style={s.headerRight}>
            <Ionicons name="time-outline" size={13} color={C.textMuted} />
            <Text style={s.durationText}>{formatDuration(callDuration)}</Text>
          </View>
        )}
      </View>

      {/* ── ESTADO CENTRAL ─────────────────────────────────────────────────── */}
      <View style={s.callVisual}>
        {/* Anillo de estado */}
        <View style={[s.stateRing, { borderColor: stateInfo.ringBorder, backgroundColor: stateInfo.ringColor }]}>
          <View style={[s.stateInner, { backgroundColor: stateInfo.ringColor }]}>
            <Ionicons name={stateInfo.icon} size={48} color={stateInfo.iconColor} />
          </View>
        </View>

        <Text style={[s.stateTitle, { color: stateInfo.iconColor }]}>{stateInfo.title}</Text>

        {callState === CALL_STATE.WAITING && (
          <>
            <Text style={s.stateSub}>
              Comparte el código{' '}
              <Text style={[s.stateSub, { color: C.success, fontWeight: '800', letterSpacing: 2 }]}>
                {roomCode}
              </Text>
              {'\n'}con tu pareja para conectarse
            </Text>
            <TouchableOpacity style={s.copyCodeBtn} onPress={copyCode} activeOpacity={0.8}>
              <Ionicons name={codeCopied ? 'checkmark-circle-outline' : 'copy-outline'} size={18} color={C.success} />
              <Text style={s.copyCodeBtnText}>{codeCopied ? 'Código copiado' : 'Copiar código'}</Text>
            </TouchableOpacity>
          </>
        )}

        {callState === CALL_STATE.CONNECTING && (
          <Text style={s.stateSub}>Estableciendo canal de audio…</Text>
        )}

        {callState === CALL_STATE.CONNECTED && (
          <View style={s.micStatusRow}>
            <Ionicons
              name={isMuted ? 'mic-off-outline' : 'mic-outline'}
              size={16}
              color={isMuted ? C.danger : C.success}
            />
            <Text style={[s.stateSub, { color: isMuted ? C.danger : C.success, marginTop: 0 }]}>
              {isMuted ? 'Micrófono silenciado' : 'Micrófono activo'}
            </Text>
          </View>
        )}

        {callState === CALL_STATE.RECONNECTING && (
          <Text style={s.stateSub}>
            Señal perdida — reconectando…{'\n'}
            El audio volverá automáticamente
          </Text>
        )}

        {remoteStream && (
          <RTCView streamURL={remoteStream.toURL()} style={{ width: 0, height: 0 }} />
        )}
      </View>

      {/* ── CHAT ───────────────────────────────────────────────────────────── */}
      {showChat && (
        <View style={s.chatContainer}>
          <FlatList
            ref={chatRef}
            data={messages}
            keyExtractor={(item) => item.id}
            onContentSizeChange={() => chatRef.current?.scrollToEnd()}
            ListEmptyComponent={
              <Text style={s.chatEmpty}>Envía un mensaje a tu pareja</Text>
            }
            renderItem={({ item }) => (
              <View style={[s.bubble, item.isMe ? s.bubbleMe : s.bubblePeer]}>
                {!item.isMe && (
                  <Text style={s.bubbleName}>{item.senderName}</Text>
                )}
                <Text style={s.bubbleText}>{item.message}</Text>
              </View>
            )}
            style={s.chatList}
            contentContainerStyle={{ paddingVertical: 8, flexGrow: 1 }}
          />
          <View style={s.chatInputRow}>
            <TextInput
              style={s.chatInput}
              placeholder="Escribe un mensaje…"
              placeholderTextColor={C.textMuted}
              value={chatInput}
              onChangeText={setChatInput}
              onSubmitEditing={sendMessage}
              returnKeyType="send"
              blurOnSubmit={false}
            />
            <TouchableOpacity style={s.sendBtn} onPress={sendMessage} activeOpacity={0.8}>
              <Ionicons name="send-outline" size={20} color={C.white} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── CONTROLES ──────────────────────────────────────────────────────── */}
      <View style={s.controls}>
        {/* Mute */}
        <TouchableOpacity
          style={[s.controlBtn, isMuted && s.controlBtnDanger]}
          onPress={toggleMute}
          activeOpacity={0.8}
        >
          <Ionicons
            name={isMuted ? 'mic-off-outline' : 'mic-outline'}
            size={26}
            color={isMuted ? C.danger : C.textSub}
          />
          <Text style={[s.controlLabel, isMuted && { color: C.danger }]}>
            {isMuted ? 'Activar' : 'Silenciar'}
          </Text>
        </TouchableOpacity>

        {/* Colgar */}
        <TouchableOpacity style={s.hangupBtn} onPress={doHangUp} activeOpacity={0.8}>
          <Ionicons name="call-outline" size={32} color={C.white} style={{ transform: [{ rotate: '135deg' }] }} />
        </TouchableOpacity>

        {/* Chat */}
        <TouchableOpacity
          style={[s.controlBtn, showChat && s.controlBtnActive]}
          onPress={() => setShowChat((v) => !v)}
          activeOpacity={0.8}
        >
          <View>
            <Ionicons
              name={showChat ? 'chatbubble-ellipses-outline' : 'chatbubble-outline'}
              size={26}
              color={showChat ? C.primary : C.textSub}
            />
            {unreadCount > 0 && (
              <View style={s.badge}>
                <Text style={s.badgeText}>{unreadCount}</Text>
              </View>
            )}
          </View>
          <Text style={[s.controlLabel, showChat && { color: C.primary }]}>Chat</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ── Estilos ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'ios' ? 56 : 42,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    backgroundColor: C.surface,
  },
  headerLeft:   { flex: 1, alignItems: 'flex-start' },
  headerCenter: { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  headerRight:  { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },

  codePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: C.successGlow,
    borderRadius: RADIUS.full, borderWidth: 1, borderColor: C.success,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  codeText: { color: C.success, fontSize: 13, fontWeight: '800', letterSpacing: 2 },

  offlinePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: RADIUS.full, borderWidth: 1, borderColor: C.warning,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  offlinePillText: { color: C.warning, fontSize: 12, fontWeight: '700' },

  peerNameText: { fontSize: 14, fontWeight: '600' },
  durationText: { color: C.textMuted, fontSize: 13, fontVariant: ['tabular-nums'] },

  // Call visual
  callVisual: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  stateRing: {
    width: 144, height: 144, borderRadius: 72,
    borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 28,
    ...SHADOW.primary,
  },
  stateInner: {
    width: 112, height: 112, borderRadius: 56,
    alignItems: 'center', justifyContent: 'center',
  },
  stateTitle: { fontSize: 26, fontWeight: '800', marginBottom: 12, letterSpacing: -0.3 },
  stateSub:   { color: C.textSub, fontSize: 15, textAlign: 'center', lineHeight: 22, marginTop: 4 },

  micStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },

  copyCodeBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginTop: 24,
    backgroundColor: C.successGlow,
    borderWidth: 1, borderColor: C.success,
    borderRadius: RADIUS.md,
    paddingVertical: 13, paddingHorizontal: 28,
  },
  copyCodeBtnText: { color: C.success, fontWeight: '700', fontSize: 15 },

  // Chat
  chatContainer: {
    height: 280,
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.surface,
  },
  chatList: { flex: 1, paddingHorizontal: 12 },
  chatEmpty: { color: C.textMuted, textAlign: 'center', marginTop: 40, fontSize: 14 },
  bubble: {
    maxWidth: '82%',
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    paddingHorizontal: 14,
    marginVertical: 4,
  },
  bubbleMe: {
    backgroundColor: '#1E3A5F',
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderColor: C.primary + '44',
  },
  bubblePeer: {
    backgroundColor: C.surfaceAlt,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: C.border,
  },
  bubbleName: { color: C.success, fontSize: 11, fontWeight: '700', marginBottom: 3 },
  bubbleText: { color: C.text, fontSize: 15, lineHeight: 20 },

  chatInputRow: {
    flexDirection: 'row',
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
    gap: 8,
  },
  chatInput: {
    flex: 1,
    backgroundColor: C.bg,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    paddingHorizontal: 16,
    paddingVertical: 9,
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: C.primary,
    borderRadius: 22,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Controls bar
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 20,
    paddingBottom: Platform.OS === 'ios' ? 44 : 20,
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.surface,
  },
  controlBtn: {
    alignItems: 'center',
    backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.full,
    width: 72, height: 72,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.border,
  },
  controlBtnDanger: {
    backgroundColor: C.dangerGlow,
    borderColor: C.danger,
  },
  controlBtnActive: {
    backgroundColor: C.primaryGlow,
    borderColor: C.primary,
  },
  controlLabel: { color: C.textMuted, fontSize: 10, marginTop: 3, fontWeight: '600' },

  hangupBtn: {
    backgroundColor: C.dangerDark,
    borderRadius: RADIUS.full,
    width: 82, height: 82,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: C.danger,
    ...SHADOW.danger,
  },

  badge: {
    position: 'absolute',
    top: -4, right: -8,
    backgroundColor: C.danger,
    borderRadius: 10,
    minWidth: 18, height: 18,
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: C.white, fontSize: 11, fontWeight: '800' },
});
