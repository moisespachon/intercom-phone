/**
 * QRScanner.jsx
 * Modal de cámara para escanear códigos QR de señalización Intercom.
 * Usa expo-camera v15 (CameraX API — sin com.google.android:cameraview externo).
 */

import React, { useState, useRef } from 'react';
import {
  Modal, View, Text, TouchableOpacity,
  StyleSheet, Platform, Alert,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { C, RADIUS, SHADOW } from '../theme';

export default function QRScanner({ visible, onScanned, onClose }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const cooldown = useRef(false);

  // Resetear estado al abrir
  React.useEffect(() => {
    if (visible) setScanned(false);
  }, [visible]);

  function handleBarCodeScanned({ data }) {
    if (cooldown.current) return;   // evitar lecturas duplicadas
    cooldown.current = true;
    setScanned(true);
    onScanned(data);
    setTimeout(() => { cooldown.current = false; }, 2000);
  }

  // ── Sin permiso aún ─────────────────────────────────────────────────────────
  function NoPermission() {
    return (
      <View style={s.permissionBox}>
        <Ionicons name="camera-outline" size={48} color={C.textMuted} style={{ marginBottom: 16 }} />
        <Text style={s.permTitle}>Permiso de cámara</Text>
        <Text style={s.permBody}>
          La app necesita acceso a la cámara para escanear el código QR.
        </Text>
        <TouchableOpacity style={s.permBtn} onPress={requestPermission} activeOpacity={0.8}>
          <Ionicons name="key-outline" size={18} color={C.primary} />
          <Text style={s.permBtnText}>Conceder permiso</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.cancelBtn} onPress={onClose} activeOpacity={0.7}>
          <Text style={s.cancelBtnText}>Cancelar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={s.root}>
        {!permission?.granted ? (
          <NoPermission />
        ) : (
          <>
            {/* Cámara */}
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing="back"
              onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            />

            {/* Overlay UI */}
            <View style={s.overlay}>
              {/* Cabecera */}
              <View style={s.topBar}>
                <TouchableOpacity style={s.closeBtn} onPress={onClose} activeOpacity={0.8}>
                  <Ionicons name="close-outline" size={26} color={C.white} />
                </TouchableOpacity>
                <Text style={s.topTitle}>Escanear código QR</Text>
                <View style={{ width: 44 }} />
              </View>

              {/* Marco de enfoque */}
              <View style={s.finderWrapper}>
                <View style={s.finder}>
                  {/* Esquinas del marco */}
                  <View style={[s.corner, s.cornerTL]} />
                  <View style={[s.corner, s.cornerTR]} />
                  <View style={[s.corner, s.cornerBL]} />
                  <View style={[s.corner, s.cornerBR]} />
                </View>
              </View>

              {/* Instrucción */}
              <View style={s.bottomBar}>
                {scanned ? (
                  <View style={s.successPill}>
                    <Ionicons name="checkmark-circle-outline" size={20} color={C.success} />
                    <Text style={s.successText}>¡Código leído!</Text>
                  </View>
                ) : (
                  <Text style={s.hint}>
                    Apunta al código QR que muestra{'\n'}la pantalla del otro celular
                  </Text>
                )}
              </View>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const CORNER = 24;
const BORDER = 3;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },

  // Sin permiso
  permissionBox: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.bg, padding: 32,
  },
  permTitle: { color: C.text, fontSize: 20, fontWeight: '800', marginBottom: 10, textAlign: 'center' },
  permBody:  { color: C.textSub, fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 28 },
  permBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: C.primaryGlow,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.primary,
    paddingVertical: 14, paddingHorizontal: 24, marginBottom: 12,
  },
  permBtnText: { color: C.primary, fontWeight: '700', fontSize: 15 },
  cancelBtn: { paddingVertical: 12, paddingHorizontal: 24 },
  cancelBtnText: { color: C.textMuted, fontSize: 14 },

  // Overlay
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },

  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: Platform.OS === 'ios' ? 56 : 42,
    paddingHorizontal: 16, paddingBottom: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  closeBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  topTitle: { color: C.white, fontSize: 17, fontWeight: '700' },

  // Finder (marco cuadrado)
  finderWrapper: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  finder: {
    width: 240, height: 240,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER, height: CORNER,
    borderColor: C.primary,
  },
  cornerTL: { top: 0, left: 0,   borderTopWidth: BORDER, borderLeftWidth: BORDER,  borderTopLeftRadius: 6 },
  cornerTR: { top: 0, right: 0,  borderTopWidth: BORDER, borderRightWidth: BORDER, borderTopRightRadius: 6 },
  cornerBL: { bottom: 0, left: 0,  borderBottomWidth: BORDER, borderLeftWidth: BORDER,  borderBottomLeftRadius: 6 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: BORDER, borderRightWidth: BORDER, borderBottomRightRadius: 6 },

  bottomBar: {
    alignItems: 'center',
    paddingBottom: Platform.OS === 'ios' ? 48 : 32,
    paddingTop: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  hint: { color: 'rgba(255,255,255,0.75)', fontSize: 14, textAlign: 'center', lineHeight: 21 },
  successPill: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: C.successGlow,
    borderRadius: RADIUS.full, borderWidth: 1, borderColor: C.success,
    paddingVertical: 10, paddingHorizontal: 20,
  },
  successText: { color: C.success, fontSize: 15, fontWeight: '700' },
});
