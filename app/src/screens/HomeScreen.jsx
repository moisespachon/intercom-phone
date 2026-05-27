import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Modal,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, Alert, ScrollView, StatusBar, Clipboard, Linking,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { connectSocket, createRoom, joinRoom, ensureRoom } from '../services/socket';
import {
  getNickname, saveNickname, getDeviceCode, getContacts,
  saveContact, deleteContact, touchContact,
  getRoomForPair, avatarColor, timeAgo,
} from '../services/storage';
import { SERVER_URL } from '../config';
import { C, FONT, RADIUS, SHADOW } from '../theme';

export default function HomeScreen({ navigation }) {
  const [nickname,     setNickname]     = useState('');
  const [deviceCode,   setDeviceCode]   = useState('');
  const [contacts,     setContacts]     = useState([]);
  const [editingName,  setEditingName]  = useState(false);
  const [nameInput,    setNameInput]    = useState('');
  const [codeCopied,   setCodeCopied]   = useState(false);
  const [roomCode,     setRoomCode]     = useState('');
  const [loading,      setLoading]      = useState(false);
  const [mode,         setMode]         = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // ── Cargar datos al montar ────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const [nick, code, saved] = await Promise.all([
        getNickname(), getDeviceCode(), getContacts(),
      ]);
      setNickname(nick);
      setDeviceCode(code);
      setContacts(saved);
      if (!nick) setEditingName(true); // primer arranque
    })();
  }, []);

  // ── Guardar nickname ──────────────────────────────────────────────────────
  async function confirmName() {
    const name = nameInput.trim();
    if (!name) { Alert.alert('Falta tu nombre', 'Escribe tu nombre para continuar.'); return; }
    await saveNickname(name);
    setNickname(name);
    setEditingName(false);
  }

  function requireName() {
    if (!nickname.trim()) {
      Alert.alert('Falta tu nombre', 'Escribe tu nombre para continuar.');
      return false;
    }
    return true;
  }

  function copyDeviceCode() {
    Clipboard.setString(deviceCode);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  }

  // ── Servidor ──────────────────────────────────────────────────────────────
  async function checkServer() {
    try { return (await fetch(`${SERVER_URL}/health`)).ok; } catch { return false; }
  }

  // ── Flujo online estándar ─────────────────────────────────────────────────
  function setupSocketAndNavigate(code, isCreator) {
    const socket = connectSocket();
    socket.off('room-joined');
    socket.off('error');
    socket.on('room-joined', () =>
      navigation.navigate('Call', { roomCode: code, userName: nickname, isCreator, offlineMode: false })
    );
    socket.on('error', (data) => { Alert.alert('Error', data.message); setLoading(false); });
    joinRoom(code, nickname);
  }

  async function handleCreate() {
    if (!requireName()) return;
    setLoading(true);
    if (!await checkServer()) {
      Alert.alert('Sin conexión', `No se pudo conectar a ${SERVER_URL}.`);
      setLoading(false); return;
    }
    try {
      const code = await createRoom();
      setupSocketAndNavigate(code, true);
    } catch { Alert.alert('Error', 'No se pudo crear la sala.'); setLoading(false); }
  }

  async function handleJoin() {
    if (!requireName()) return;
    if (roomCode.trim().length < 4) { Alert.alert('Código inválido', 'El código tiene 6 letras.'); return; }
    setLoading(true);
    if (!await checkServer()) {
      Alert.alert('Sin conexión', `No se pudo conectar a ${SERVER_URL}.`);
      setLoading(false); return;
    }
    setupSocketAndNavigate(roomCode.trim().toUpperCase(), false);
  }

  // ── Llamar a contacto (online) ────────────────────────────────────────────
  async function callContactOnline(contact) {
    if (!requireName()) return;
    if (!contact.deviceCode) {
      Alert.alert('Sin código', 'Este contacto no tiene código para llamadas online.\nEdítalo y añade su código de dispositivo.');
      return;
    }
    setLoading(true);
    if (!await checkServer()) {
      Alert.alert('Sin conexión', `No se pudo conectar a ${SERVER_URL}.`);
      setLoading(false); return;
    }
    const room = getRoomForPair(deviceCode, contact.deviceCode);
    try {
      await ensureRoom(room);
    } catch {
      Alert.alert('Error', 'No se pudo preparar la sala.'); setLoading(false); return;
    }
    await touchContact(contact.id);
    setContacts(await getContacts());

    const socket = connectSocket();
    socket.off('room-joined');
    socket.off('error');
    socket.on('room-joined', (data) => {
      // isCreator determinado por el servidor (quien llegó primero)
      navigation.navigate('Call', {
        roomCode: room,
        userName: nickname,
        isCreator: data.isCreator ?? true,
        offlineMode: false,
      });
    });
    socket.on('error', (d) => { Alert.alert('Error', d.message); setLoading(false); });
    joinRoom(room, nickname);
  }

  // ── Llamar a contacto (offline/hotspot) ───────────────────────────────────
  async function callContactOffline(contact) {
    if (!requireName()) return;
    await touchContact(contact.id);
    setContacts(await getContacts());
    navigation.navigate('OfflineCall', {
      userName: nickname,
      isCreator: contact.offlineRole === 'host',
    });
  }

  // ── Flujo offline estándar ────────────────────────────────────────────────
  function handleOfflineHost() {
    if (!requireName()) return;
    navigation.navigate('OfflineCall', { userName: nickname, isCreator: true });
  }
  function handleOfflineGuest() {
    if (!requireName()) return;
    navigation.navigate('OfflineCall', { userName: nickname, isCreator: false });
  }

  // ── Contactos ─────────────────────────────────────────────────────────────
  async function onContactSaved(contact) {
    const updated = await saveContact(contact);
    setContacts(updated);
    setShowAddModal(false);
  }

  async function onContactDeleted(id) {
    Alert.alert('Eliminar contacto', '¿Eliminar este contacto?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: async () => {
        const updated = await deleteContact(id);
        setContacts(updated);
      }},
    ]);
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >

        {/* ── LOGO ─────────────────────────────────────────────────────────── */}
        <View style={s.logoArea}>
          <View style={s.logoRing}>
            <View style={s.logoInner}>
              <MaterialCommunityIcons name="radio-handheld" size={36} color={C.primary} />
            </View>
          </View>
          <Text style={s.logoTitle}>INTERCOM</Text>
        </View>

        {/* ── TARJETA DE USUARIO ───────────────────────────────────────────── */}
        <View style={s.userCard}>
          {/* Avatar */}
          <View style={[s.avatar, { backgroundColor: avatarColor(nickname) + '33', borderColor: avatarColor(nickname) + '88' }]}>
            <Text style={[s.avatarText, { color: avatarColor(nickname) }]}>
              {nickname ? nickname[0].toUpperCase() : '?'}
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            {editingName ? (
              <View style={s.nameEditRow}>
                <TextInput
                  style={s.nameInput}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="Tu nombre…"
                  placeholderTextColor={C.textMuted}
                  autoFocus
                  maxLength={20}
                  autoCapitalize="words"
                  onSubmitEditing={confirmName}
                />
                <TouchableOpacity style={s.nameConfirmBtn} onPress={confirmName} activeOpacity={0.8}>
                  <Ionicons name="checkmark-outline" size={20} color={C.success} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={s.nameRow}
                onPress={() => { setNameInput(nickname); setEditingName(true); }}
                activeOpacity={0.7}
              >
                <Text style={s.nickText} numberOfLines={1}>
                  {nickname || 'Toca para añadir tu nombre'}
                </Text>
                <Ionicons name="pencil-outline" size={15} color={C.textMuted} style={{ marginLeft: 6 }} />
              </TouchableOpacity>
            )}

            {/* Código del dispositivo */}
            <TouchableOpacity style={s.codeRow} onPress={copyDeviceCode} activeOpacity={0.7}>
              <Ionicons name="finger-print-outline" size={13} color={C.textMuted} />
              <Text style={s.codeLabel}>Tu código · </Text>
              <Text style={s.codeValue}>{deviceCode}</Text>
              <Ionicons
                name={codeCopied ? 'checkmark-outline' : 'copy-outline'}
                size={13}
                color={codeCopied ? C.success : C.textMuted}
                style={{ marginLeft: 4 }}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── CONTACTOS GUARDADOS ───────────────────────────────────────────── */}
        {contacts.length > 0 && (
          <>
            <SectionRow
              icon="people-outline"
              label="Mis contactos"
              action={<TouchableOpacity onPress={() => setShowAddModal(true)} style={s.addBtn} activeOpacity={0.7}>
                <Ionicons name="add" size={18} color={C.primary} />
              </TouchableOpacity>}
            />
            {contacts.map((c) => (
              <ContactCard
                key={c.id}
                contact={c}
                onCallOnline={() => callContactOnline(c)}
                onCallOffline={() => callContactOffline(c)}
                onDelete={() => onContactDeleted(c.id)}
                loading={loading}
              />
            ))}
          </>
        )}

        {/* ── DIVIDER ───────────────────────────────────────────────────────── */}
        <View style={s.divider} />

        {/* ── NUEVA CONEXIÓN — ONLINE ───────────────────────────────────────── */}
        <SectionRow icon="globe-outline" label="Con internet" />

        {!mode && (
          <View style={s.row}>
            <ModeCard icon="add-circle-outline" iconColor={C.primary} title="Crear sala" sub="Tú generas el código" border={C.primary} onPress={() => setMode('create')} flex />
            <View style={{ width: 12 }} />
            <ModeCard icon="link-outline" iconColor={C.textSub} title="Unirse" sub="Ya tienes el código" border={C.border} onPress={() => setMode('join')} flex />
          </View>
        )}

        {mode === 'create' && (
          <View style={s.card}>
            <Text style={s.infoText}>Se genera un código de 6 letras. Compártelo con tu pareja.</Text>
            {loading
              ? <ActivityIndicator size="large" color={C.primary} style={{ marginTop: 20 }} />
              : <>
                  <PrimaryBtn icon="add-circle-outline" label="Crear sala" color={C.primary} onPress={handleCreate} />
                  <BackBtn onPress={() => setMode(null)} />
                </>
            }
          </View>
        )}

        {mode === 'join' && (
          <View style={s.card}>
            <Text style={s.label}>Código de sala</Text>
            <View style={s.inputRow}>
              <Ionicons name="key-outline" size={20} color={C.textMuted} style={s.inputIcon} />
              <TextInput
                style={[s.input, s.codeInput]}
                placeholder="XK92TM"
                placeholderTextColor={C.textMuted}
                value={roomCode}
                onChangeText={(t) => setRoomCode(t.toUpperCase())}
                maxLength={6}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </View>
            {loading
              ? <ActivityIndicator size="large" color={C.primary} style={{ marginTop: 20 }} />
              : <>
                  <PrimaryBtn icon="link-outline" label="Unirse a sala" color={C.primary} onPress={handleJoin} />
                  <BackBtn onPress={() => setMode(null)} />
                </>
            }
          </View>
        )}

        {/* ── NUEVA CONEXIÓN — OFFLINE ──────────────────────────────────────── */}
        {!mode && (
          <>
            <View style={s.divider} />
            <SectionRow icon="wifi-outline" label="Sin internet · Hotspot" color={C.warning} />
            <View style={[s.infoBox, { borderColor: C.warningGlow }]}>
              <Ionicons name="information-circle-outline" size={18} color={C.warning} />
              <Text style={[s.infoBoxText, { color: C.warning }]}>
                Un celular comparte hotspot WiFi · Sin datos móviles
              </Text>
            </View>
            <View style={s.row}>
              <ModeCard icon="wifi" iconColor={C.warning} title="Crear hotspot" sub="Este celular es el servidor" border={C.warning} onPress={handleOfflineHost} flex />
              <View style={{ width: 12 }} />
              <ModeCard icon="phone-portrait-outline" iconColor={C.textSub} title="Conectarme" sub="El otro ya lo creó" border={C.border} onPress={handleOfflineGuest} flex />
            </View>
          </>
        )}

        {/* ── AÑADIR PRIMER CONTACTO ────────────────────────────────────────── */}
        {contacts.length === 0 && !mode && (
          <TouchableOpacity style={s.addContactBanner} onPress={() => setShowAddModal(true)} activeOpacity={0.8}>
            <Ionicons name="person-add-outline" size={20} color={C.primary} />
            <View style={{ flex: 1 }}>
              <Text style={s.addContactTitle}>Guardar un contacto</Text>
              <Text style={s.addContactSub}>Llama con un toque, sin compartir códigos cada vez</Text>
            </View>
            <Ionicons name="chevron-forward-outline" size={18} color={C.textMuted} />
          </TouchableOpacity>
        )}

        {/* ── AYUDA + KO-FI ─────────────────────────────────────────────────── */}
        {!mode && (
          <View style={s.bottomRow}>
            <TouchableOpacity style={s.helpBtn} onPress={() => navigation.navigate('Help')}>
              <Ionicons name="help-circle-outline" size={18} color={C.textMuted} />
              <Text style={s.helpBtnText}>Ayuda</Text>
            </TouchableOpacity>
            <View style={s.bottomSep} />
            <TouchableOpacity
              style={s.helpBtn}
              onPress={() => Linking.openURL('https://ko-fi.com/devmoises')}
            >
              <Text style={{ fontSize: 16 }}>☕</Text>
              <Text style={[s.helpBtnText, { color: '#FF5E5B' }]}>Invítame un café</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* ── MODAL AÑADIR CONTACTO ─────────────────────────────────────────────── */}
      <AddContactModal
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSave={onContactSaved}
        myDeviceCode={deviceCode}
      />
    </KeyboardAvoidingView>
  );
}

// ── Subcomponentes ────────────────────────────────────────────────────────────

function SectionRow({ icon, label, color = C.textSub, action }) {
  return (
    <View style={s.sectionRow}>
      <Ionicons name={icon} size={15} color={color} />
      <Text style={[s.sectionLabel, { color }]}>{label}</Text>
      {action && <View style={{ marginLeft: 'auto' }}>{action}</View>}
    </View>
  );
}

function ContactCard({ contact, onCallOnline, onCallOffline, onDelete, loading }) {
  const color = avatarColor(contact.name);
  return (
    <View style={s.contactCard}>
      {/* Info row */}
      <View style={s.contactInfo}>
        <View style={[s.contactAvatar, { backgroundColor: color + '25', borderColor: color + '66' }]}>
          <Text style={[s.contactAvatarText, { color }]}>
            {contact.name?.[0]?.toUpperCase() ?? '?'}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.contactName} numberOfLines={1}>{contact.name}</Text>
          <Text style={s.contactMeta}>
            {contact.deviceCode ? `Código · ${contact.deviceCode}` : 'Solo hotspot'}
            {'  ·  '}
            {timeAgo(contact.lastUsed)}
          </Text>
        </View>
        <TouchableOpacity onPress={onDelete} style={s.deleteBtn} hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}>
          <Ionicons name="trash-outline" size={16} color={C.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Action row */}
      <View style={s.contactActions}>
        {contact.deviceCode ? (
          <TouchableOpacity
            style={[s.contactActionBtn, { borderColor: C.primary + '55', backgroundColor: C.primaryGlow }]}
            onPress={onCallOnline}
            disabled={loading}
            activeOpacity={0.8}
          >
            <Ionicons name="globe-outline" size={16} color={C.primary} />
            <Text style={[s.contactActionText, { color: C.primary }]}>Online</Text>
          </TouchableOpacity>
        ) : (
          <View style={[s.contactActionBtn, { borderColor: C.border, opacity: 0.4 }]}>
            <Ionicons name="globe-outline" size={16} color={C.textMuted} />
            <Text style={[s.contactActionText, { color: C.textMuted }]}>Online</Text>
          </View>
        )}
        <TouchableOpacity
          style={[s.contactActionBtn, { borderColor: C.warning + '55', backgroundColor: 'rgba(245,158,11,0.10)' }]}
          onPress={onCallOffline}
          activeOpacity={0.8}
        >
          <Ionicons name="wifi-outline" size={16} color={C.warning} />
          <Text style={[s.contactActionText, { color: C.warning }]}>
            Hotspot ({contact.offlineRole === 'host' ? 'Host' : 'Guest'})
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function AddContactModal({ visible, onClose, onSave, myDeviceCode }) {
  const [name,        setName]        = useState('');
  const [theirCode,   setTheirCode]   = useState('');
  const [offlineRole, setOfflineRole] = useState('host');

  function reset() { setName(''); setTheirCode(''); setOfflineRole('host'); }

  function handleClose() { reset(); onClose(); }

  function handleSave() {
    if (!name.trim()) { Alert.alert('Falta el nombre', 'Ponle un nombre a este contacto.'); return; }
    onSave({
      id:          Date.now().toString(),
      name:        name.trim(),
      deviceCode:  theirCode.trim().toUpperCase() || null,
      offlineRole,
      lastUsed:    null,
    });
    reset();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <TouchableOpacity style={s.modalOverlay} activeOpacity={1} onPress={handleClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalSheet}>
        {/* Handle */}
        <View style={s.modalHandle} />

        {/* Header */}
        <View style={s.modalHeader}>
          <Text style={s.modalTitle}>Añadir contacto</Text>
          <TouchableOpacity onPress={handleClose} style={s.modalCloseBtn}>
            <Ionicons name="close-outline" size={22} color={C.textSub} />
          </TouchableOpacity>
        </View>

        {/* Nombre */}
        <Text style={s.modalLabel}>Nombre</Text>
        <View style={s.modalInputRow}>
          <Ionicons name="person-outline" size={18} color={C.textMuted} style={s.inputIcon} />
          <TextInput
            style={s.modalInput}
            value={name}
            onChangeText={setName}
            placeholder="Ej: Mi pareja 🏍️"
            placeholderTextColor={C.textMuted}
            autoCapitalize="words"
            maxLength={30}
          />
        </View>

        {/* Código del dispositivo */}
        <Text style={s.modalLabel}>Código de dispositivo (para llamadas online)</Text>
        <View style={s.modalInputRow}>
          <Ionicons name="finger-print-outline" size={18} color={C.textMuted} style={s.inputIcon} />
          <TextInput
            style={[s.modalInput, { letterSpacing: 3, fontWeight: '700' }]}
            value={theirCode}
            onChangeText={(t) => setTheirCode(t.toUpperCase())}
            placeholder="LUNA3P"
            placeholderTextColor={C.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
          />
        </View>
        <Text style={s.modalHint}>
          Pídele a tu contacto que vaya a Inicio y comparta su código.{'\n'}
          El tuyo es <Text style={{ color: C.primary, fontWeight: '700' }}>{myDeviceCode}</Text>
        </Text>

        {/* Rol offline */}
        <Text style={s.modalLabel}>Mi rol en modo hotspot</Text>
        <View style={s.roleRow}>
          <TouchableOpacity
            style={[s.roleBtn, offlineRole === 'host' && s.roleBtnActive]}
            onPress={() => setOfflineRole('host')}
            activeOpacity={0.8}
          >
            <Ionicons name="wifi" size={16} color={offlineRole === 'host' ? C.warning : C.textMuted} />
            <Text style={[s.roleBtnText, offlineRole === 'host' && { color: C.warning }]}>Host</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.roleBtn, offlineRole === 'guest' && s.roleBtnActive]}
            onPress={() => setOfflineRole('guest')}
            activeOpacity={0.8}
          >
            <Ionicons name="phone-portrait-outline" size={16} color={offlineRole === 'guest' ? C.warning : C.textMuted} />
            <Text style={[s.roleBtnText, offlineRole === 'guest' && { color: C.warning }]}>Guest</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.modalHint}>
          Host = el que activa el hotspot · Guest = el que se conecta al hotspot
        </Text>

        {/* Guardar */}
        <TouchableOpacity style={s.saveBtn} onPress={handleSave} activeOpacity={0.8}>
          <Ionicons name="person-add-outline" size={18} color={C.white} />
          <Text style={s.saveBtnText}>Guardar contacto</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ModeCard({ icon, iconColor, title, sub, border, onPress, flex }) {
  return (
    <TouchableOpacity style={[s.modeCard, { borderColor: border }, flex && { flex: 1 }]} onPress={onPress} activeOpacity={0.75}>
      <View style={[s.modeIcon, { backgroundColor: iconColor + '22' }]}>
        <Ionicons name={icon} size={24} color={iconColor} />
      </View>
      <Text style={s.modeTitle}>{title}</Text>
      <Text style={s.modeSub}>{sub}</Text>
    </TouchableOpacity>
  );
}

function PrimaryBtn({ icon, label, color, onPress }) {
  return (
    <TouchableOpacity style={[s.btn, { backgroundColor: color + '22', borderColor: color }]} onPress={onPress} activeOpacity={0.8}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[s.btnText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function BackBtn({ onPress }) {
  return (
    <TouchableOpacity style={s.backBtn} onPress={onPress}>
      <Ionicons name="arrow-back" size={16} color={C.textMuted} />
      <Text style={s.backBtnText}>Volver</Text>
    </TouchableOpacity>
  );
}

// ── Estilos ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: C.bg },
  scroll: { padding: 20, paddingTop: Platform.OS === 'ios' ? 60 : 48, paddingBottom: 48 },

  // Logo
  logoArea:  { alignItems: 'center', marginBottom: 24 },
  logoRing: {
    width: 80, height: 80, borderRadius: 40,
    borderWidth: 2, borderColor: C.primaryGlow,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.surface, marginBottom: 12, ...SHADOW.primary,
  },
  logoInner: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: C.primaryGlow, alignItems: 'center', justifyContent: 'center',
  },
  logoTitle: { fontSize: 24, fontWeight: '900', color: C.text, letterSpacing: 4 },

  // User card
  userCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: C.surface, borderRadius: RADIUS.lg,
    borderWidth: 1, borderColor: C.border,
    padding: 16, marginBottom: 20, ...SHADOW.card,
  },
  avatar: {
    width: 52, height: 52, borderRadius: 26, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  avatarText: { fontSize: 22, fontWeight: '800' },

  nameRow:   { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  nameEditRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4, gap: 8 },
  nickText:  { color: C.text, fontSize: 18, fontWeight: '700' },
  nameInput: {
    flex: 1, color: C.text, fontSize: 17, fontWeight: '700',
    backgroundColor: C.bg, borderRadius: RADIUS.sm,
    borderWidth: 1, borderColor: C.primary,
    paddingHorizontal: 10, paddingVertical: 6,
  },
  nameConfirmBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: C.successGlow, borderWidth: 1, borderColor: C.success,
    alignItems: 'center', justifyContent: 'center',
  },

  codeRow:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeLabel: { color: C.textMuted, fontSize: 12 },
  codeValue: { color: C.textSub, fontSize: 12, fontWeight: '700', letterSpacing: 1 },

  // Contacts
  sectionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    marginBottom: 12, marginTop: 4,
  },
  sectionLabel: { ...FONT.cap },
  addBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: C.primaryGlow, borderWidth: 1, borderColor: C.primary,
    alignItems: 'center', justifyContent: 'center',
  },

  contactCard: {
    backgroundColor: C.surface, borderRadius: RADIUS.lg,
    borderWidth: 1, borderColor: C.border,
    marginBottom: 12, overflow: 'hidden', ...SHADOW.card,
  },
  contactInfo: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, paddingBottom: 12,
  },
  contactAvatar: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  contactAvatarText: { fontSize: 18, fontWeight: '800' },
  contactName: { color: C.text, fontSize: 15, fontWeight: '700', marginBottom: 2 },
  contactMeta: { color: C.textMuted, fontSize: 11 },
  deleteBtn:   { padding: 4 },

  contactActions: {
    flexDirection: 'row', gap: 10,
    paddingHorizontal: 14, paddingBottom: 14,
  },
  contactActionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, borderRadius: RADIUS.md, borderWidth: 1, paddingVertical: 10,
  },
  contactActionText: { fontSize: 13, fontWeight: '700' },

  // "Añadir primer contacto" banner
  addContactBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: C.surface, borderRadius: RADIUS.lg,
    borderWidth: 1, borderColor: C.primary + '44',
    borderStyle: 'dashed', padding: 16, marginBottom: 16,
  },
  addContactTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
  addContactSub:   { color: C.textMuted, fontSize: 12, marginTop: 2 },

  // Divider
  divider: { height: 1, backgroundColor: C.border, marginVertical: 20 },

  // Mode cards
  row: { flexDirection: 'row', marginBottom: 16 },
  modeCard: {
    backgroundColor: C.surface, borderRadius: RADIUS.lg, borderWidth: 1,
    padding: 16, alignItems: 'center', ...SHADOW.card,
  },
  modeIcon: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  modeTitle: { fontSize: 15, fontWeight: '700', color: C.text, textAlign: 'center' },
  modeSub:   { fontSize: 12, color: C.textMuted, textAlign: 'center', marginTop: 3 },

  // Card
  card: {
    backgroundColor: C.surface, borderRadius: RADIUS.lg, padding: 18,
    marginBottom: 16, borderWidth: 1, borderColor: C.border, ...SHADOW.card,
  },
  infoText: { color: C.textSub, fontSize: 14, lineHeight: 21, marginBottom: 4 },

  // Inputs
  label:    { ...FONT.cap, marginBottom: 10 },
  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: C.bg, borderRadius: RADIUS.md,
    borderWidth: 1, borderColor: C.border, paddingHorizontal: 14,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, color: C.text, fontSize: 17, paddingVertical: 13 },
  codeInput: { fontSize: 26, fontWeight: '800', letterSpacing: 6, textAlign: 'center' },

  // Info box
  infoBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: C.surfaceAlt, borderRadius: RADIUS.md, borderWidth: 1,
    padding: 14, marginBottom: 14,
  },
  infoBoxText: { flex: 1, fontSize: 13, lineHeight: 19 },

  // Buttons
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 10, borderRadius: RADIUS.md, borderWidth: 1,
    paddingVertical: 15, marginTop: 14,
  },
  btnText: { fontSize: 16, fontWeight: '700' },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 12, marginTop: 4,
  },
  backBtnText: { color: C.textMuted, fontSize: 14 },

  bottomRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginTop: 8,
  },
  bottomSep: { width: 1, height: 18, backgroundColor: C.border, marginHorizontal: 4 },
  helpBtn: {
    flexDirection: 'row', alignItems: 'center',
    gap: 6, paddingVertical: 16, paddingHorizontal: 12,
  },
  helpBtnText: { color: C.textMuted, fontSize: 14 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: C.surface, borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl, padding: 24, paddingBottom: 40,
    borderTopWidth: 1, borderColor: C.border,
  },
  modalHandle: {
    width: 40, height: 4, borderRadius: 2, backgroundColor: C.border,
    alignSelf: 'center', marginBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 24,
  },
  modalTitle: { color: C.text, fontSize: 18, fontWeight: '800' },
  modalCloseBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: C.surfaceAlt, alignItems: 'center', justifyContent: 'center',
  },
  modalLabel: { ...FONT.cap, marginBottom: 8, marginTop: 16 },
  modalInputRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: C.bg, borderRadius: RADIUS.md,
    borderWidth: 1, borderColor: C.border, paddingHorizontal: 14,
  },
  modalInput: { flex: 1, color: C.text, fontSize: 16, paddingVertical: 13 },
  modalHint:  { color: C.textMuted, fontSize: 12, lineHeight: 18, marginTop: 8 },

  roleRow: { flexDirection: 'row', gap: 12, marginTop: 4 },
  roleBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: C.bg, borderRadius: RADIUS.md,
    borderWidth: 1, borderColor: C.border, paddingVertical: 12,
  },
  roleBtnActive: {
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderColor: C.warning,
  },
  roleBtnText: { color: C.textMuted, fontWeight: '700', fontSize: 14 },

  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 10, backgroundColor: C.primary, borderRadius: RADIUS.md,
    paddingVertical: 16, marginTop: 24,
  },
  saveBtnText: { color: C.white, fontSize: 16, fontWeight: '700' },
});
