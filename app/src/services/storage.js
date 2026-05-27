/**
 * storage.js — Persistencia local con AsyncStorage
 * Guarda: nickname, código de dispositivo, contactos
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const K = {
  NICKNAME:    '@intercom:nickname',
  DEVICE_CODE: '@intercom:deviceCode',
  CONTACTS:    '@intercom:contacts',
};

// ── Helpers internos ──────────────────────────────────────────────────────────
function makeDeviceCode() {
  // 6 caracteres sin letras/números ambiguos (0/O, 1/I, etc.)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () =>
    chars[Math.floor(Math.random() * chars.length)]
  ).join('');
}

// ── Nickname ──────────────────────────────────────────────────────────────────
export async function getNickname() {
  try { return (await AsyncStorage.getItem(K.NICKNAME)) ?? ''; }
  catch { return ''; }
}

export async function saveNickname(name) {
  try { await AsyncStorage.setItem(K.NICKNAME, name.trim()); }
  catch {}
}

// ── Código de dispositivo (permanente, se genera 1 sola vez) ──────────────────
export async function getDeviceCode() {
  try {
    let code = await AsyncStorage.getItem(K.DEVICE_CODE);
    if (!code) {
      code = makeDeviceCode();
      await AsyncStorage.setItem(K.DEVICE_CODE, code);
    }
    return code;
  } catch {
    return makeDeviceCode(); // fallback no persistente
  }
}

// ── Contactos ─────────────────────────────────────────────────────────────────
export async function getContacts() {
  try {
    const raw = await AsyncStorage.getItem(K.CONTACTS);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function saveContact(contact) {
  try {
    const list = await getContacts();
    const idx  = list.findIndex((c) => c.id === contact.id);
    if (idx >= 0) list[idx] = contact;       // actualizar existente
    else          list.unshift(contact);      // añadir al inicio
    await AsyncStorage.setItem(K.CONTACTS, JSON.stringify(list));
    return list;
  } catch { return []; }
}

export async function deleteContact(id) {
  try {
    const list    = await getContacts();
    const updated = list.filter((c) => c.id !== id);
    await AsyncStorage.setItem(K.CONTACTS, JSON.stringify(updated));
    return updated;
  } catch { return []; }
}

export async function touchContact(id) {
  // Actualiza lastUsed sin cambiar nada más
  try {
    const list = await getContacts();
    const c    = list.find((x) => x.id === id);
    if (c) { c.lastUsed = Date.now(); await saveContact(c); }
  } catch {}
}

// ── Código de sala determinista para un par de dispositivos ──────────────────
// Siempre produce el mismo código para los mismos dos device codes
export function getRoomForPair(codeA, codeB) {
  const combined = [codeA, codeB].sort().join('');
  let h = 5381;
  for (let i = 0; i < combined.length; i++) {
    h = (Math.imul(h, 33) ^ combined.charCodeAt(i)) >>> 0;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  let n = h;
  for (let i = 0; i < 6; i++) {
    result += chars[n % chars.length];
    n = Math.floor(n / chars.length);
  }
  return result;
}

// ── Color de avatar determinista a partir del nombre ─────────────────────────
const AVATAR_COLORS = ['#5B7BFF', '#22D3A0', '#F59E0B', '#A855F7', '#EC4899', '#14B8A6'];
export function avatarColor(name) {
  if (!name) return AVATAR_COLORS[0];
  let h = 0;
  for (const c of name) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

// ── Tiempo relativo ───────────────────────────────────────────────────────────
export function timeAgo(ts) {
  if (!ts) return 'Nunca usado';
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'Ahora mismo';
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `hace ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}
