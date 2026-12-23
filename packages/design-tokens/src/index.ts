export const HUNCHLABS_COLORS = {
  obsidian: '#08090B',
  carbon: '#121418',
  slate: '#2A2F36',
  signalRed: '#E53935',
  accentRed: '#FF6B6B',
  cloud: '#F5F5F7',
  muted: '#B7B9BE',
  line: '#2A2F36',
  primaryContainer: '#410002',
  onPrimaryContainer: '#FFDAD6',
  success: '#2E7D32',
  warning: '#ED6C02',
  error: '#D32F2F',
  darkPrimary: '#C62828',
  darkOnPrimary: '#FFFFFF',
  lightSurface: '#F5F5F7',
  lightOnSurface: '#08090B',
  lightSurfaceContainer: '#FFFFFF',
  lightOnSurfaceVariant: '#464749',
  lightPrimary: '#C62828',
  lightOnPrimary: '#FFFFFF',
  lightOutline: '#C7C6C9',
} as const;

export const HUNCHLABS_TYPOGRAPHY = {
  fontFamilySans: 'var(--font-inter), Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  scale: {
    'display-xl': { fontSize: '72px', lineHeight: '76px', letterSpacing: '-2.16px', fontWeight: 300 },
    'display-xl-mobile': { fontSize: '32px', lineHeight: '38px', letterSpacing: '-0.64px', fontWeight: 300 },
    'display-lg': { fontSize: '56px', lineHeight: '62px', letterSpacing: '-1.68px', fontWeight: 300 },
    'display-lg-mobile': { fontSize: '32px', lineHeight: '38px', letterSpacing: '-0.64px', fontWeight: 300 },
    'headline-lg': { fontSize: '40px', lineHeight: '48px', letterSpacing: '-0.8px', fontWeight: 400 },
    'headline-lg-mobile': { fontSize: '28px', lineHeight: '34px', letterSpacing: '-0.42px', fontWeight: 400 },
    'headline-md': { fontSize: '28px', lineHeight: '36px', letterSpacing: '-0.42px', fontWeight: 400 },
    'title-lg': { fontSize: '20px', lineHeight: '28px', letterSpacing: '-0.2px', fontWeight: 500 },
    'title-md': { fontSize: '16px', lineHeight: '24px', letterSpacing: '-0.1px', fontWeight: 600 },
    'body-lg': { fontSize: '18px', lineHeight: '28px', letterSpacing: '0px', fontWeight: 400 },
    'body-md': { fontSize: '15px', lineHeight: '24px', letterSpacing: '0px', fontWeight: 400 },
    'label-lg': { fontSize: '14px', lineHeight: '20px', letterSpacing: '0px', fontWeight: 600 },
    'label-sm': { fontSize: '12px', lineHeight: '16px', letterSpacing: '0.24px', fontWeight: 500 },
  },
} as const;

export const HUNCHLABS_SPACING = {
  'gutter-xs': '4px',
  'gutter-sm': '8px',
  'gutter-md': '16px',
  'gutter-lg': '24px',
  'gutter-xl': '32px',
  'section-sm': '64px',
  'section-lg': '96px',
  'page-margin': '24px',
} as const;

export const HUNCHLABS_RADII = {
  sm: '6px',
  DEFAULT: '12px',
  md: '16px',
  lg: '20px',
  xl: '24px',
  full: '9999px',
} as const;

export const HUNCHLABS_MOTION = {
  stateChange: { durationMs: 150, easing: 'ease-out' },
  surfaceEnter: { durationMs: 400, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
  surfaceExit: { durationMs: 200, easing: 'cubic-bezier(0.3, 0, 1, 1)' },
} as const;

export const HUNCHLABS_BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  maxWidth: 1440,
} as const;
