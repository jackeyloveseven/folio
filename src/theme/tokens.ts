import { Platform } from 'react-native';

export type ThemeId = 'paper' | 'sepia' | 'charcoal';
export type FontStyleId = 'serif' | 'sans';

export interface ThemePalette {
  id: ThemeId;
  label: string;
  swatch: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceMuted: string;
  surfaceHover: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  highlightBg: string;
  highlightBorder: string;
  codeBg: string;
  codeText: string;
  badgeBg: string;
  success: string;
  successSoft: string;
  shadow: string;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  paper: {
    id: 'paper',
    label: '暖纸',
    swatch: '#FAF8F4',
    isDark: false,
    bg: '#FAF8F4',
    surface: '#FFFFFF',
    surfaceMuted: '#F3EFE8',
    surfaceHover: '#EBE5DB',
    border: '#E6DFD5',
    borderSubtle: '#EFEAE0',
    text: '#1F1D1A',
    textSecondary: '#5B554E',
    textMuted: '#8D857C',
    accent: '#C96442',
    accentSoft: '#F6E6DF',
    accentText: '#A84B2C',
    highlightBg: '#FCEEB8',
    highlightBorder: '#DFBE54',
    codeBg: '#F4EFE6',
    codeText: '#352F29',
    badgeBg: '#F1ECE4',
    success: '#3F7D58',
    successSoft: '#E5F1E9',
    shadow: 'rgba(31, 29, 26, 0.05)',
  },
  sepia: {
    id: 'sepia',
    label: '羊皮',
    swatch: '#F3EBD8',
    isDark: false,
    bg: '#F3EBD8',
    surface: '#FBF5E8',
    surfaceMuted: '#EAE0C9',
    surfaceHover: '#E2D6BC',
    border: '#DDD0B5',
    borderSubtle: '#E7DCC4',
    text: '#2B2318',
    textSecondary: '#625442',
    textMuted: '#8D7D69',
    accent: '#B95836',
    accentSoft: '#EED9C8',
    accentText: '#964225',
    highlightBg: '#F3DB8B',
    highlightBorder: '#D4B046',
    codeBg: '#E9DFC9',
    codeText: '#382C1E',
    badgeBg: '#E8DEC7',
    success: '#3D7552',
    successSoft: '#E0EBDD',
    shadow: 'rgba(43, 35, 24, 0.06)',
  },
  charcoal: {
    id: 'charcoal',
    label: '暖炭',
    swatch: '#1B1917',
    isDark: true,
    bg: '#1A1816',
    surface: '#23201D',
    surfaceMuted: '#2B2723',
    surfaceHover: '#342F2A',
    border: '#38322C',
    borderSubtle: '#2E2925',
    text: '#ECE7DF',
    textSecondary: '#B3ABA0',
    textMuted: '#807970',
    accent: '#DA7756',
    accentSoft: '#3B261E',
    accentText: '#EE9B7F',
    highlightBg: '#4A3C19',
    highlightBorder: '#A3812D',
    codeBg: '#26221E',
    codeText: '#E2DBD0',
    badgeBg: '#2D2824',
    success: '#63A87D',
    successSoft: '#1E3326',
    shadow: 'rgba(0, 0, 0, 0.28)',
  },
};

export const FONTS = {
  serif: Platform.select({
    web: '"Newsreader", "Noto Serif SC", "Source Han Serif SC", Georgia, "Songti SC", serif',
    ios: 'Georgia',
    android: 'serif',
    default: 'serif',
  }),
  sans: Platform.select({
    web: '"Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
    ios: 'System',
    android: 'sans-serif',
    default: 'sans-serif',
  }),
  mono: Platform.select({
    web: '"JetBrains Mono", "Cascadia Code", "Fira Code", ui-monospace, SFMono-Regular, monospace',
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
};

export const SOURCE_META = {
  xiaohongshu: {
    label: '小红书',
    accountLabel: '我的小红书收藏',
    short: '红书',
    tint: '#D94B5A',
    softLight: '#FCECEE',
    softDark: '#3A2024',
  },
  x_thread: {
    label: 'X 书签',
    accountLabel: '我的 X Bookmarks',
    short: 'X',
    tint: '#2C2A27',
    softLight: '#EEECE8',
    softDark: '#322F2B',
  },
  wechat: {
    label: '公众号',
    accountLabel: '我的微信收藏',
    short: '微信',
    tint: '#3D8C5B',
    softLight: '#E8F3EC',
    softDark: '#1F3327',
  },
  blog: {
    label: '技术博客',
    accountLabel: '网页收藏链接',
    short: '博客',
    tint: '#4A6FA5',
    softLight: '#EBF0F7',
    softDark: '#202B3A',
  },
  arxiv: {
    label: 'arXiv 论文',
    accountLabel: '论文阅读清单',
    short: '论文',
    tint: '#8F4D3E',
    softLight: '#F5EAE6',
    softDark: '#36231F',
  },
} as const;
