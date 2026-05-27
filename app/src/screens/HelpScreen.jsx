/**
 * HelpScreen.jsx — Documentación de uso de la app Intercom
 */

import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, Platform, StatusBar, Linking,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { C, FONT, RADIUS, SHADOW } from '../theme';

const KOFI_URL = 'https://ko-fi.com/devmoises';

// ── Secciones de ayuda ────────────────────────────────────────────────────────
const SECTIONS = [
  {
    id: 'online',
    icon: 'globe-outline',
    iconLib: 'ion',
    color: C.primary,
    glow: C.primaryGlow,
    title: 'Modo con internet',
    sub: 'Datos móviles o WiFi compartido',
    steps: [
      {
        icon: 'person-outline',
        title: 'Pon tu nombre',
        body: 'Escribe cómo quieres que te vea tu pareja en la llamada.',
      },
      {
        icon: 'add-circle-outline',
        title: 'Crear sala',
        body: 'El "creador" genera un código de 6 letras. Compártelo por WhatsApp o SMS.',
      },
      {
        icon: 'link-outline',
        title: 'Unirse a sala',
        body: 'El otro celular escribe el código de 6 letras que recibió y toca "Unirse".',
      },
      {
        icon: 'headset-outline',
        title: '¡A hablar!',
        body: 'El audio conecta en segundos. Puedes silenciarte o usar el chat de texto.',
      },
    ],
  },
  {
    id: 'offline',
    icon: 'wifi-outline',
    iconLib: 'ion',
    color: C.warning,
    glow: 'rgba(245,158,11,0.12)',
    title: 'Modo sin internet · Hotspot',
    sub: 'Directo entre dos celulares, sin datos',
    steps: [
      {
        icon: 'wifi',
        title: 'Activar hotspot',
        body: 'El celular HOST activa su hotspot personal en Ajustes del sistema. El GUEST se conecta a ese hotspot.',
      },
      {
        icon: 'radio-outline',
        title: 'Host: Crear hotspot',
        body: 'En la app, selecciona "Sin internet → Crear hotspot". Se genera un código de conexión.',
      },
      {
        icon: 'share-social-outline',
        title: 'Compartir código',
        body: 'El host comparte su código por WhatsApp, SMS o mostrando el código QR al guest.',
      },
      {
        icon: 'phone-portrait-outline',
        title: 'Guest: Conectarme',
        body: 'El guest pega el código del host, genera su respuesta y la envía de vuelta al host.',
      },
      {
        icon: 'link-outline',
        title: 'Host conecta',
        body: 'El host pega el código que le mandó el guest. El audio conecta automáticamente.',
      },
    ],
  },
  {
    id: 'call',
    icon: 'headset-outline',
    iconLib: 'ion',
    color: C.success,
    glow: C.successGlow,
    title: 'Durante la llamada',
    sub: 'Controles disponibles en pantalla',
    steps: [
      {
        icon: 'mic-outline',
        title: 'Silenciar / Activar',
        body: 'Toca el botón del micrófono para silenciarte. Tu pareja no escuchará nada mientras estés silenciado.',
      },
      {
        icon: 'call-outline',
        title: 'Colgar',
        body: 'El botón rojo central termina la llamada. Ambos regresarán a la pantalla de inicio.',
      },
      {
        icon: 'chatbubble-outline',
        title: 'Chat de texto',
        body: 'El botón de burbuja abre un chat para enviarse mensajes mientras hablan.',
      },
      {
        icon: 'copy-outline',
        title: 'Código de sala',
        body: 'En modo internet, toca el código en la parte superior para copiarlo y compartirlo.',
      },
    ],
  },
  {
    id: 'faq',
    icon: 'help-circle-outline',
    iconLib: 'ion',
    color: C.textSub,
    glow: C.border,
    title: 'Preguntas frecuentes',
    sub: 'Problemas comunes y soluciones',
    faqs: [
      {
        q: '¿Por qué no conecta en modo hotspot?',
        a: 'Asegúrate de que el celular guest esté conectado al hotspot del host (no a otro WiFi). Ambos deben estar en la misma red.',
      },
      {
        q: '¿El código QR del modo offline es largo, es normal?',
        a: 'Sí. Contiene toda la información de seguridad WebRTC (fingerprints, IPs, contraseñas ICE) necesaria para conectar directamente sin servidor.',
      },
      {
        q: '¿Necesita internet para modo hotspot?',
        a: 'No. El modo hotspot funciona 100% sin datos móviles ni WiFi externo. Solo necesitas que ambos celulares estén en el mismo hotspot WiFi local.',
      },
      {
        q: '¿Qué pasa si se va la señal en modo internet?',
        a: 'La app intenta reconectarse automáticamente. Si la señal regresa en menos de 30 segundos, el audio vuelve sin necesidad de volver a marcar.',
      },
      {
        q: '¿Mis conversaciones son privadas?',
        a: 'Sí. El audio viaja directamente entre los dos celulares (P2P) cifrado con DTLS-SRTP. El servidor solo actúa de "puente" para iniciar la conexión.',
      },
      {
        q: 'El micrófono no funciona',
        a: 'Ve a Ajustes → Apps → Intercom → Permisos → Micrófono y actívalo. En Android 13+ debes conceder el permiso manualmente.',
      },
    ],
  },
];

export default function HelpScreen({ navigation }) {
  const [open, setOpen] = useState({ online: true });

  function toggle(id) {
    setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Ionicons name="arrow-back-outline" size={22} color={C.text} />
        </TouchableOpacity>
        <View style={s.headerTitle}>
          <Ionicons name="book-outline" size={20} color={C.primary} />
          <Text style={s.headerText}>Cómo usar Intercom</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Intro */}
        <View style={s.introCard}>
          <View style={s.introIcon}>
            <MaterialCommunityIcons name="radio-handheld" size={32} color={C.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.introTitle}>Intercomunicador P2P</Text>
            <Text style={s.introBody}>
              Habla con tu pareja en tiempo real — sin límites de distancia usando internet, o directamente por hotspot sin gastar datos.
            </Text>
          </View>
        </View>

        {/* Sections */}
        {SECTIONS.map((sec) => (
          <View key={sec.id} style={s.section}>
            {/* Section header — collapsible */}
            <TouchableOpacity
              style={[s.sectionHeader, { borderColor: sec.color + '55' }]}
              onPress={() => toggle(sec.id)}
              activeOpacity={0.8}
            >
              <View style={[s.sectionIconWrap, { backgroundColor: sec.glow }]}>
                <Ionicons name={sec.icon} size={20} color={sec.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.sectionTitle, { color: sec.color }]}>{sec.title}</Text>
                <Text style={s.sectionSub}>{sec.sub}</Text>
              </View>
              <Ionicons
                name={open[sec.id] ? 'chevron-up-outline' : 'chevron-down-outline'}
                size={20}
                color={C.textMuted}
              />
            </TouchableOpacity>

            {/* Section body */}
            {open[sec.id] && (
              <View style={s.sectionBody}>
                {sec.steps && sec.steps.map((step, i) => (
                  <View key={i} style={s.stepRow}>
                    <View style={[s.stepIconWrap, { backgroundColor: sec.glow, borderColor: sec.color + '44' }]}>
                      <Ionicons name={step.icon} size={18} color={sec.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.stepTitle}>{step.title}</Text>
                      <Text style={s.stepBody}>{step.body}</Text>
                    </View>
                  </View>
                ))}

                {sec.faqs && sec.faqs.map((faq, i) => (
                  <View key={i} style={s.faqItem}>
                    <View style={s.faqQ}>
                      <Ionicons name="help-circle-outline" size={16} color={C.textMuted} style={{ marginTop: 2 }} />
                      <Text style={s.faqQuestion}>{faq.q}</Text>
                    </View>
                    <Text style={s.faqAnswer}>{faq.a}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ))}

        {/* Ko-fi — Apoya el proyecto */}
        <TouchableOpacity
          style={s.kofiCard}
          onPress={() => Linking.openURL(KOFI_URL)}
          activeOpacity={0.85}
        >
          <View style={s.kofiIconWrap}>
            <Text style={s.kofiCup}>☕</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.kofiTitle}>¿Te sirve la app? Invítame un café</Text>
            <Text style={s.kofiSub}>ko-fi.com/devmoises · Tu apoyo mantiene el proyecto vivo</Text>
          </View>
          <Ionicons name="open-outline" size={16} color="#FF5E5B" />
        </TouchableOpacity>

        {/* Footer */}
        <View style={s.footer}>
          <MaterialCommunityIcons name="radio-handheld" size={18} color={C.textMuted} />
          <Text style={s.footerText}>Intercom · Intercomunicador P2P</Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ── Estilos ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },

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
  backBtn: {
    width: 38, height: 38,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.full,
    borderWidth: 1, borderColor: C.border,
  },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerText:  { color: C.text, fontSize: 17, fontWeight: '700' },

  scroll: { padding: 16, paddingBottom: 48 },

  // Intro card
  introCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 14,
    backgroundColor: C.surface,
    borderRadius: RADIUS.lg, borderWidth: 1, borderColor: C.border,
    padding: 16, marginBottom: 20,
    ...SHADOW.card,
  },
  introIcon: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: C.primaryGlow,
    alignItems: 'center', justifyContent: 'center',
  },
  introTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  introBody:  { color: C.textSub, fontSize: 13, lineHeight: 19 },

  // Section
  section: { marginBottom: 12 },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface,
    borderRadius: RADIUS.lg, borderWidth: 1,
    padding: 14,
    ...SHADOW.card,
  },
  sectionIconWrap: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionSub:   { color: C.textMuted, fontSize: 12, marginTop: 2 },

  sectionBody: {
    backgroundColor: C.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1, borderColor: C.border,
    borderTopWidth: 0,
    borderTopLeftRadius: 0, borderTopRightRadius: 0,
    padding: 16, gap: 16,
  },

  // Steps
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepIconWrap: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, marginTop: 2,
  },
  stepTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginBottom: 3 },
  stepBody:  { color: C.textSub, fontSize: 13, lineHeight: 19 },

  // FAQ
  faqItem: {
    backgroundColor: C.surfaceAlt,
    borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.border,
    padding: 14, gap: 8,
  },
  faqQ:        { flexDirection: 'row', gap: 8 },
  faqQuestion: { flex: 1, color: C.text, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  faqAnswer:   { color: C.textSub, fontSize: 13, lineHeight: 19, paddingLeft: 24 },

  // Ko-fi
  kofiCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: 'rgba(255,94,91,0.08)',
    borderRadius: RADIUS.lg, borderWidth: 1, borderColor: 'rgba(255,94,91,0.35)',
    padding: 16, marginBottom: 16, marginTop: 8,
  },
  kofiIconWrap: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: 'rgba(255,94,91,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  kofiCup:   { fontSize: 24 },
  kofiTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginBottom: 3 },
  kofiSub:   { color: C.textMuted, fontSize: 12, lineHeight: 17 },

  // Footer
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingTop: 8, paddingBottom: 8,
  },
  footerText: { color: C.textMuted, fontSize: 13 },
});
