import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { connectSocket, createRoom, joinRoom, getSocket } from '../services/socket';
import { SERVER_URL } from '../config';

export default function HomeScreen({ navigation }) {
  const [userName, setUserName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState(null); // 'create' | 'join'

  // ── Verificar que el servidor esté disponible ────────────────────────────────
  async function checkServer() {
    try {
      const res = await fetch(`${SERVER_URL}/health`);
      return res.ok;
    } catch {
      return false;
    }
  }

  // ── Preparar socket y navegar a la sala ──────────────────────────────────────
  function setupSocketAndNavigate(code, isCreator) {
    const socket = connectSocket();

    // Limpiar listeners previos
    socket.off('room-joined');
    socket.off('error');

    socket.on('room-joined', (data) => {
      console.log('[home] sala unida:', data);
      navigation.navigate('Call', {
        roomCode: code,
        userName: userName.trim(),
        isCreator,
        userId: data.userId,
      });
    });

    socket.on('error', (data) => {
      Alert.alert('Error', data.message);
      setLoading(false);
    });

    joinRoom(code, userName.trim());
  }

  // ── Crear sala nueva ─────────────────────────────────────────────────────────
  async function handleCreate() {
    if (!userName.trim()) {
      Alert.alert('Falta tu nombre', 'Escribe tu nombre para continuar.');
      return;
    }

    setLoading(true);

    const ok = await checkServer();
    if (!ok) {
      Alert.alert(
        'Sin conexión al servidor',
        `No se pudo conectar a ${SERVER_URL}.\n\nVerifica que Docker esté corriendo y que estés en la misma WiFi que tu PC.`
      );
      setLoading(false);
      return;
    }

    try {
      const code = await createRoom();
      setupSocketAndNavigate(code, true);
    } catch (e) {
      Alert.alert('Error', 'No se pudo crear la sala. Intenta de nuevo.');
      setLoading(false);
    }
  }

  // ── Unirse a sala existente ──────────────────────────────────────────────────
  async function handleJoin() {
    if (!userName.trim()) {
      Alert.alert('Falta tu nombre', 'Escribe tu nombre para continuar.');
      return;
    }
    if (roomCode.trim().length < 4) {
      Alert.alert('Código inválido', 'El código de sala tiene 6 letras.');
      return;
    }

    setLoading(true);

    const ok = await checkServer();
    if (!ok) {
      Alert.alert(
        'Sin conexión al servidor',
        `No se pudo conectar a ${SERVER_URL}.\n\nVerifica que estés en la misma WiFi o que el servidor esté en internet.`
      );
      setLoading(false);
      return;
    }

    setupSocketAndNavigate(roomCode.trim().toUpperCase(), false);
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.emoji}>🏍️</Text>
        <Text style={styles.title}>Intercom</Text>
        <Text style={styles.subtitle}>Intercomunicador P2P</Text>
      </View>

      {/* Tu nombre */}
      <View style={styles.card}>
        <Text style={styles.label}>Tu nombre</Text>
        <TextInput
          style={styles.input}
          placeholder="Ej: Moises"
          placeholderTextColor="#555"
          value={userName}
          onChangeText={setUserName}
          maxLength={20}
          autoCapitalize="words"
        />
      </View>

      {/* Acciones */}
      {!mode && (
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.btn, styles.btnPrimary]}
            onPress={() => setMode('create')}
          >
            <Text style={styles.btnText}>📡  Crear sala</Text>
            <Text style={styles.btnSub}>Tú compartes el código</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, styles.btnSecondary]}
            onPress={() => setMode('join')}
          >
            <Text style={styles.btnText}>🔗  Unirse a sala</Text>
            <Text style={styles.btnSub}>Ya tienes el código</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Crear sala */}
      {mode === 'create' && (
        <View style={styles.card}>
          <Text style={styles.infoText}>
            Se generará un código de 6 letras.{'\n'}
            Compártelo con tu pareja para que se una.
          </Text>
          {loading ? (
            <ActivityIndicator size="large" color="#4ade80" style={{ marginTop: 16 }} />
          ) : (
            <>
              <TouchableOpacity style={[styles.btn, styles.btnGreen]} onPress={handleCreate}>
                <Text style={styles.btnText}>✅  Crear sala</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnLink} onPress={() => setMode(null)}>
                <Text style={styles.btnLinkText}>← Volver</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      {/* Unirse a sala */}
      {mode === 'join' && (
        <View style={styles.card}>
          <Text style={styles.label}>Código de sala</Text>
          <TextInput
            style={[styles.input, styles.inputCode]}
            placeholder="XK92TM"
            placeholderTextColor="#555"
            value={roomCode}
            onChangeText={(t) => setRoomCode(t.toUpperCase())}
            maxLength={6}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          {loading ? (
            <ActivityIndicator size="large" color="#4ade80" style={{ marginTop: 16 }} />
          ) : (
            <>
              <TouchableOpacity style={[styles.btn, styles.btnGreen]} onPress={handleJoin}>
                <Text style={styles.btnText}>🔗  Unirse</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnLink} onPress={() => setMode(null)}>
                <Text style={styles.btnLinkText}>← Volver</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f0f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  emoji: {
    fontSize: 56,
    marginBottom: 8,
  },
  title: {
    fontSize: 36,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  card: {
    width: '100%',
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  label: {
    color: '#aaa',
    fontSize: 13,
    marginBottom: 8,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: '#0f0f0f',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#333',
    color: '#fff',
    fontSize: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  inputCode: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: 12,
  },
  btn: {
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginTop: 12,
  },
  btnPrimary: {
    backgroundColor: '#1e3a5f',
    borderWidth: 1,
    borderColor: '#2563eb',
  },
  btnSecondary: {
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#333',
  },
  btnGreen: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#4ade80',
  },
  btnText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  btnSub: {
    color: '#888',
    fontSize: 12,
    marginTop: 2,
  },
  btnLink: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  btnLinkText: {
    color: '#4ade80',
    fontSize: 15,
  },
  infoText: {
    color: '#aaa',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
