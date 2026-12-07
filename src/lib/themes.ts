import type { ReaderTheme } from '../types/book';

export interface ThemePalette {
  pageBg: string;
  pageAltBg: string;
  text: string;
  mutedText: string;
  heading: string;
  quoteBorder: string;
  quoteText: string;
  edgeColor: string;
  spineShadow: string;
}

export const THEME_PALETTES: Record<ReaderTheme, ThemePalette> = {
  paper: {
    pageBg: '#F6F1E7',
    pageAltBg: '#EBE3D5',
    text: '#231D17',
    mutedText: '#6A5F52',
    heading: '#17120D',
    quoteBorder: '#0284C7',
    quoteText: '#43382D',
    edgeColor: '#DAD1C0',
    spineShadow: 'rgba(55, 38, 20, 0.16)',
  },
  sepia: {
    pageBg: '#F2E5CE',
    pageAltBg: '#EAD9BC',
    text: '#362718',
    mutedText: '#7A634A',
    heading: '#23170C',
    quoteBorder: '#9A4A18',
    quoteText: '#553E28',
    edgeColor: '#DFCBB0',
    spineShadow: 'rgba(55, 35, 15, 0.2)',
  },
  night: {
    pageBg: '#1F2227',
    pageAltBg: '#191B20',
    text: '#DCD6CC',
    mutedText: '#8A8479',
    heading: '#F3EDE3',
    quoteBorder: '#D97706',
    quoteText: '#B8B0A4',
    edgeColor: '#2E323A',
    spineShadow: 'rgba(0, 0, 0, 0.45)',
  },
};

export interface AppUiTheme {
  isDark: boolean;
  canvasBg: string;
  headerBg: string;
  cardBg: string;
  heroBg: string;
  surfaceBg: string;
  borderColor: string;
  accentBg: string;
  accentText: string;
  deskBg: string;
}

export const GREY_UI_THEME: AppUiTheme = {
  isDark: false,
  canvasBg: 'linear-gradient(135deg, #F6E6D2 0%, #F5E2D4 48%, #E4EEF2 100%)',
  headerBg: 'rgba(253, 248, 241, 0.90)',
  cardBg: '#FDF8F0',
  heroBg: 'linear-gradient(120deg, #FDF5EA 0%, #FBE9D4 100%)',
  surfaceBg: '#F5E6D3',
  borderColor: 'rgba(180, 110, 50, 0.2)',
  accentBg: '#EA580C',
  accentText: '#C2410C',
  deskBg: 'linear-gradient(135deg, #DFD3C3 0%, #D4DEE4 100%)',
};

// Restores the original warm walnut & amber dark design
export const DARK_UI_THEME: AppUiTheme = {
  isDark: true,
  canvasBg: 'linear-gradient(to bottom, #1a1512 0%, #211a15 50%, #16110e 100%)',
  headerBg: 'rgba(26, 21, 18, 0.90)',
  cardBg: 'rgba(28, 25, 23, 0.72)',
  heroBg: 'linear-gradient(to right, #2a211b 0%, #251d17 50%, #1e1713 100%)',
  surfaceBg: 'rgba(28, 25, 23, 0.9)',
  borderColor: 'rgba(245, 158, 11, 0.2)',
  accentBg: '#D97706',
  accentText: '#FCD34D',
  deskBg: 'radial-gradient(ellipse at top, #2c221b 0%, #181310 65%, #110d0b 100%)',
};
