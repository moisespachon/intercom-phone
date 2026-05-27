// theme.js — Design tokens para toda la app

export const C = {
  // Fondos
  bg:           '#0A0A12',
  surface:      '#12121C',
  surfaceAlt:   '#1A1A28',
  border:       '#24243A',
  borderLight:  '#2E2E48',

  // Primario — Azul eléctrico (señal/conexión)
  primary:      '#5B7BFF',
  primaryDark:  '#3A58D4',
  primaryGlow:  'rgba(91,123,255,0.18)',

  // Éxito — Verde (conectado/activo)
  success:      '#22D3A0',
  successDark:  '#15A07A',
  successGlow:  'rgba(34,211,160,0.18)',

  // Warning — Ámbar (hotspot/offline)
  warning:      '#F59E0B',
  warningDark:  '#D97706',
  warningGlow:  'rgba(245,158,11,0.18)',

  // Peligro — Rojo (colgar/error)
  danger:       '#FF4D6D',
  dangerDark:   '#CC2244',
  dangerGlow:   'rgba(255,77,109,0.18)',

  // Texto
  text:         '#EEF2FF',
  textSub:      '#8B8BAE',
  textMuted:    '#404060',

  // Especiales
  white:        '#FFFFFF',
  transparent:  'transparent',
};

export const FONT = {
  h1:  { fontSize: 32, fontWeight: '800', letterSpacing: -0.5, color: C.text },
  h2:  { fontSize: 22, fontWeight: '700', letterSpacing: -0.3, color: C.text },
  h3:  { fontSize: 18, fontWeight: '600', color: C.text },
  body:{ fontSize: 15, fontWeight: '400', lineHeight: 22, color: C.textSub },
  cap: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: C.textMuted },
  code:{ fontSize: 13, fontFamily: 'monospace', color: C.text },
};

export const RADIUS = {
  sm:  8,
  md:  14,
  lg:  20,
  xl:  28,
  full: 999,
};

export const SHADOW = {
  primary: {
    shadowColor: C.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  success: {
    shadowColor: C.success,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  danger: {
    shadowColor: C.danger,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 12,
  },
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
};
