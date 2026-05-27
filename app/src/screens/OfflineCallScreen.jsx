/**
 * OfflineCallScreen.jsx — Modo sin internet (hotspot WiFi)
 *
 * Flujo:
 *   HOST → genera offer → comparte código (WhatsApp/SMS/QR)
 *       → pega el código del guest → WebRTC conecta
 *
 *   GUEST → pega código del host → genera answer
 *        → comparte de vuelta → WebRTC conecta automáticamente
 */

import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  Alert, ActivityIndicator, Share, TextInput,
  ScrollView, Platform, Clipboard, StatusBar,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import {
  createOfferFull,
  createAnswerFull,
  applyRemoteAnswer,
  setWebRTCHandlers,
  setIceServers,
  setMuted,
  endCall,
} from '../services/webrtc';
import { compressSDP, decompressSDP } from '../services/sdpCompressor';
import { C, FONT, RADIUS, SHADOW } from '../theme';
import QRScanner from '../components/QRScanner';

const S = {
  INIT:        'init',
  HOST_SHARE:  'host_share',
  GUEST_PASTE: 'guest_paste',
  GUEST_SHARE: 'guest_share',
  CONNECTING:  'connecting',
  CONNECTED:   'connected',
  ERROR:       'error',
};

function encodeSDPObj(sdpObj) { return compressSDP(sdpObj); }
function decodeSDPStr(str)    { return decompressSDP(str.trim()); }

export default function OfflineCallScreen({ route, navigation }) {
  const { userName, isCreator } = route.params;

  const [step,        setStep]        = useState(isCreator ? S.INIT : S.GUEST_PASTE);
  const [myCode,      setMyCode]      = useState('');
  const [pasteInput,  setPasteInput]  = useState('');
  const [isMuted,     setIsMuted]     = useState(false);
  const [errMsg,      setErrMsg]      = useState('');
  const [copied,      setCopied]      = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    setIceServers([]);

    setWebRTCHandlers({
      onRemoteStream: () => setStep(S.CONNECTED),
      onConnectionStateChange: (state) => {
        if (state === 'connected') setStep(S.CONNECTED);
        if (state === 'failed') {
          setErrMsg(
            'No se pudo conectar el audio.\n\nVerifica que ambos celulares estén en el mismo hotspot WiFi y vuelve a intentarlo.'
          );
          setStep(S.ERROR);
        }
      },
    });

    if (isCreator) generarOffer();

    return () => { endCall(); };
  }, []);

  async function generarOffer() {
    try {
      const sdp  = await createOfferFull('LOCAL');
      const code = encodeSDPObj(sdp);
      setMyCode(code);
      setStep(S.HOST_SHARE);
    } catch (e) {
      setErrMsg('Error generando código: ' + e.message);
      setStep(S.ERROR);
    }
  }

  async function compartirCodigo() {
    const msg =
      `📻 Intercom — código de conexión:\n\n${myCode}\n\n` +
      `Pégalo en la app Intercom → "Conectar al host".`;
    try { await Share.share({ message: msg, title: 'Código Intercom' }); } catch {}
  }

  function copiarCodigo() {
    Clipboard.setString(myCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  async function procesarCodigoHost() {
    const offerData = decodeSDPStr(pasteInput.trim());
    if (!offerData) { Alert.alert('Código inválido', 'Pega el código completo que te mandó el host.'); return; }
    try {
      const sdp  = await createAnswerFull('LOCAL', offerData);
      const code = encodeSDPObj(sdp);
      setMyCode(code);
      setStep(S.GUEST_SHARE);
    } catch (e) {
      setErrMsg('Error procesando código: ' + e.message);
      setStep(S.ERROR);
    }
  }

  async function aplicarCodigoGuest() {
    const answerData = decodeSDPStr(pasteInput.trim());
    if (!answerData) { Alert.alert('Código inválido', 'Pega el código completo que te mandó el guest.'); return; }
    try {
      await applyRemoteAnswer(answerData);
      setStep(S.CONNECTING);
    } catch (e) {
      setErrMsg('Error conectando: ' + e.message);
      setStep(S.ERROR);
    }
  }

  function toggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    setMuted(next);
  }

  function colgar() { endCall(); navigation.replace('Home'); }

  // ── Shared UI pieces ─────────────────────────────────────────────────────────
  function ShareButtons() {
    return (
      <>
        <TouchableOpacity style={s.shareBtn} onPress={compartirCodigo} activeOpacity={0.8}>
          <Ionicons name="share-social-outline" size={20} color={C.white} />
          <Text style={s.shareBtnText}>Compartir código (WhatsApp, SMS…)</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.copyBtn} onPress={copiarCodigo} activeOpacity={0.8}>
          <Ionicons name={copied ? 'checkmark-outline' : 'copy-outline'} size={18} color={copied ? C.success : C.textSub} />
          <Text style={[s.copyBtnText, { color: copied ? C.success : C.textSub }]}>
            {copied ? 'Código copiado' : 'Copiar al portapapeles'}
          </Text>
        </TouchableOpacity>
      </>
    );
  }

  function QRBlock() {
    if (!myCode) return null;
    return (
      <View style={s.qrWrapper}>
        <View style={s.qrBox}>
          <QRCode value={myCode} size={200} ecl="L" backgroundColor="#fff" color="#000" />
        </View>
        <Text style={s.qrHint}>Escanea desde la otra app</Text>
      </View>
    );
  }

  function PasteBlock({ placeholder, onConnect, btnLabel, btnIcon }) {
    return (
      <>
        <TextInput
          style={s.pasteInput}
          placeholder={placeholder}
          placeholderTextColor={C.textMuted}
          value={pasteInput}
          onChangeText={setPasteInput}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
        />
        {/* Botón escanear QR */}
        <TouchableOpacity style={s.scanBtn} onPress={() => setScannerOpen(true)} activeOpacity={0.8}>
          <Ionicons name="qr-code-outline" size={20} color={C.warning} />
          <Text style={s.scanBtnText}>Escanear código QR</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.connectBtn, !pasteInput.trim() && s.connectBtnDisabled]}
          onPress={onConnect}
          disabled={!pasteInput.trim()}
          activeOpacity={0.8}
        >
          <Ionicons name={btnIcon} size={20} color={C.success} />
          <Text style={s.connectBtnText}>{btnLabel}</Text>
        </TouchableOpacity>
      </>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* Header */}
      <View style={s.header}>
        <View style={s.headerTopRow}>
          <View style={s.modePill}>
            <Ionicons name="wifi-off-outline" size={13} color={C.warning} />
            <Text style={s.modePillText}>Sin internet</Text>
          </View>
          <View style={s.rolePill}>
            <MaterialCommunityIcons
              name={isCreator ? 'radio-handheld' : 'phone-outline'}
              size={13}
              color={isCreator ? C.primary : C.textSub}
            />
            <Text style={[s.rolePillText, { color: isCreator ? C.primary : C.textSub }]}>
              {isCreator ? 'Host' : 'Guest'} · {userName}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── INIT ────────────────────────────────────────────────── */}
        {step === S.INIT && (
          <View style={s.centeredBlock}>
            <ActivityIndicator size="large" color={C.primary} />
            <Text style={s.centeredTitle}>Generando código de conexión…</Text>
            <Text style={s.centeredSub}>Esto tarda unos segundos</Text>
          </View>
        )}

        {/* ── HOST SHARE ──────────────────────────────────────────── */}
        {step === S.HOST_SHARE && (
          <>
            <StepHeader n="1" label="Comparte tu código con el guest" />
            <QRBlock />
            <ShareButtons />

            <View style={s.divider} />

            <StepHeader n="2" label="Pega el código que te mandó el guest" />
            <PasteBlock
              placeholder="Pega aquí el código del guest…"
              onConnect={aplicarCodigoGuest}
              btnLabel="Conectar con el guest"
              btnIcon="link-outline"
            />
          </>
        )}

        {/* ── GUEST PASTE ─────────────────────────────────────────── */}
        {step === S.GUEST_PASTE && (
          <>
            <StepHeader n="1" label="Pega el código que te mandó el host" />
            <Text style={s.subNote}>El host lo comparte desde su app por WhatsApp, SMS u otro medio.</Text>
            <PasteBlock
              placeholder="Pega aquí el código del host…"
              onConnect={procesarCodigoHost}
              btnLabel="Generar mi respuesta"
              btnIcon="arrow-forward-outline"
            />
          </>
        )}

        {/* ── GUEST SHARE ─────────────────────────────────────────── */}
        {step === S.GUEST_SHARE && (
          <>
            <StepHeader n="2" label="Comparte tu respuesta con el host" />
            <QRBlock />
            <ShareButtons />
            <View style={s.waitBox}>
              <ActivityIndicator size="small" color={C.success} style={{ marginRight: 8 }} />
              <Text style={s.waitText}>
                Esperando que el host pegue tu código…{'\n'}
                El audio conectará automáticamente.
              </Text>
            </View>
          </>
        )}

        {/* ── CONNECTING ──────────────────────────────────────────── */}
        {step === S.CONNECTING && (
          <View style={s.centeredBlock}>
            <ActivityIndicator size="large" color={C.primary} />
            <Text style={s.centeredTitle}>Conectando audio…</Text>
            <Text style={s.centeredSub}>
              Puede tardar hasta 15 segundos.{'\n'}
              Asegúrate de estar en el mismo hotspot.
            </Text>
          </View>
        )}

        {/* ── CONNECTED ───────────────────────────────────────────── */}
        {step === S.CONNECTED && (
          <View style={s.centeredBlock}>
            <View style={[s.stateRing, { borderColor: C.success, backgroundColor: C.successGlow }]}>
              <Ionicons name="headset-outline" size={52} color={C.success} />
            </View>
            <Text style={[s.centeredTitle, { color: C.success }]}>En llamada</Text>
            <View style={s.micRow}>
              <Ionicons name={isMuted ? 'mic-off-outline' : 'mic-outline'} size={16} color={isMuted ? C.danger : C.success} />
              <Text style={[s.centeredSub, { color: isMuted ? C.danger : C.success, marginTop: 0 }]}>
                {isMuted ? 'Micrófono silenciado' : 'Micrófono activo'}
              </Text>
            </View>
          </View>
        )}

        {/* ── ERROR ───────────────────────────────────────────────── */}
        {step === S.ERROR && (
          <View style={s.centeredBlock}>
            <View style={[s.stateRing, { borderColor: C.danger, backgroundColor: C.dangerGlow }]}>
              <Ionicons name="close-circle-outline" size={52} color={C.danger} />
            </View>
            <Text style={[s.centeredTitle, { color: C.danger }]}>Error de conexión</Text>
            <Text style={s.errText}>{errMsg}</Text>
            <TouchableOpacity style={s.retryBtn} onPress={() => { setStep(isCreator ? S.INIT : S.GUEST_PASTE); if (isCreator) generarOffer(); }} activeOpacity={0.8}>
              <Ionicons name="refresh-outline" size={18} color={C.primary} />
              <Text style={s.retryBtnText}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* ── Escáner QR ──────────────────────────────────────────────────────────── */}
      <QRScanner
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={(data) => {
          setScannerOpen(false);
          setPasteInput(data);
        }}
      />

      {/* ── Barra de controles ────────────────────────────────────────────────── */}
      <View style={s.controls}>
        {step === S.CONNECTED && (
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
        )}

        <TouchableOpacity style={s.hangupBtn} onPress={colgar} activeOpacity={0.8}>
          <Ionicons name="call-outline" size={32} color={C.white} style={{ transform: [{ rotate: '135deg' }] }} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Sub-componentes ────────────────────────────────────────────────────────────
function StepHeader({ n, label }) {
  return (
    <View style={s.stepHeader}>
      <View style={s.stepNum}>
        <Text style={s.stepNumText}>{n}</Text>
      </View>
      <Text style={s.stepLabel}>{label}</Text>
    </View>
  );
}

// ── Estilos ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },

  header: {
    backgroundColor: C.surface,
    paddingTop: Platform.OS === 'ios' ? 56 : 40,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'center' },
  modePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: RADIUS.full, borderWidth: 1, borderColor: C.warning,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  modePillText: { color: C.warning, fontSize: 12, fontWeight: '700' },
  rolePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.full, borderWidth: 1, borderColor: C.border,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  rolePillText: { fontSize: 12, fontWeight: '700' },

  scroll: { padding: 20, paddingBottom: 40 },

  // Step header
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, marginTop: 4 },
  stepNum: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: C.primaryGlow, borderWidth: 1, borderColor: C.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  stepNumText: { color: C.primary, fontSize: 13, fontWeight: '800' },
  stepLabel:   { flex: 1, color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },

  subNote: { color: C.textSub, fontSize: 13, lineHeight: 19, marginBottom: 14 },

  // QR
  qrWrapper: { alignItems: 'center', marginBottom: 16 },
  qrBox: {
    padding: 12, backgroundColor: C.white,
    borderRadius: RADIUS.lg, elevation: 4,
    ...SHADOW.card,
  },
  qrHint: { color: C.textMuted, fontSize: 12, marginTop: 8 },

  // Buttons
  shareBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 16, paddingHorizontal: 20, marginBottom: 10,
  },
  shareBtnText: { color: C.white, fontWeight: '700', fontSize: 15, flex: 1 },

  copyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.border,
    paddingVertical: 14, paddingHorizontal: 20, marginBottom: 8,
  },
  copyBtnText: { fontSize: 14, fontWeight: '600' },

  divider: { height: 1, backgroundColor: C.border, marginVertical: 24 },

  pasteInput: {
    backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.border,
    color: C.text, fontSize: 13, padding: 14,
    minHeight: 100, textAlignVertical: 'top',
    marginBottom: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  scanBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.warning,
    paddingVertical: 14, paddingHorizontal: 20, marginBottom: 10,
  },
  scanBtnText: { color: C.warning, fontWeight: '700', fontSize: 15, flex: 1 },

  connectBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.successGlow,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.success,
    paddingVertical: 16, paddingHorizontal: 20,
  },
  connectBtnDisabled: { opacity: 0.4 },
  connectBtnText: { color: C.success, fontWeight: '700', fontSize: 15, flex: 1 },

  waitBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: C.successGlow,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.success,
    padding: 16, marginTop: 16,
  },
  waitText: { color: C.success, fontSize: 13, flex: 1, lineHeight: 19 },

  // Centered states
  centeredBlock: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 12 },
  stateRing: {
    width: 112, height: 112, borderRadius: 56, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', marginBottom: 8,
  },
  centeredTitle: { color: C.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  centeredSub:   { color: C.textSub, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  micRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  errText: { color: C.textSub, fontSize: 14, textAlign: 'center', lineHeight: 21 },
  retryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginTop: 8,
    backgroundColor: C.primaryGlow,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.primary,
    paddingVertical: 14, paddingHorizontal: 24,
  },
  retryBtnText: { color: C.primary, fontWeight: '700', fontSize: 15 },

  // Controls
  controls: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: 32, paddingVertical: 20,
    paddingBottom: Platform.OS === 'ios' ? 44 : 20,
    borderTopWidth: 1, borderTopColor: C.border,
    backgroundColor: C.surface,
  },
  controlBtn: {
    alignItems: 'center', backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.full, width: 72, height: 72,
    justifyContent: 'center', borderWidth: 1, borderColor: C.border,
  },
  controlBtnDanger: { backgroundColor: C.dangerGlow, borderColor: C.danger },
  controlLabel: { color: C.textMuted, fontSize: 10, marginTop: 3, fontWeight: '600' },
  hangupBtn: {
    backgroundColor: C.dangerDark,
    borderRadius: RADIUS.full, width: 82, height: 82,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: C.danger,
    ...SHADOW.danger,
  },
});
