import { Platform } from 'react-native';

export type ThemeId = 'paper' | 'sepia' | 'charcoal';
export type FontStyleId = 'serif' | 'sans';

export interface ThemePalette {
  id: ThemeId;
  label: string;
  swatch: string;
  isDark: boolean;
  bg: string;
  sidebarBg: string;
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
    swatch: '#F9F7F2',
    isDark: false,
    bg: '#F9F7F2',
    sidebarBg: '#F2EDE3',
    surface: '#FFFFFF',
    surfaceMuted: '#F1ECE2',
    surfaceHover: '#E9E2D5',
    border: '#E4DCD0',
    borderSubtle: '#ECE5DA',
    text: '#141210',
    textSecondary: '#4E4841',
    textMuted: '#7A7268',
    accent: '#C45A3B',
    accentSoft: '#F6E5DE',
    accentText: '#9E4227',
    highlightBg: '#FCEEB8',
    highlightBorder: '#D9B545',
    codeBg: '#F2EDE4',
    codeText: '#2A2520',
    badgeBg: '#EFEAE0',
    success: '#2E724B',
    successSoft: '#E3F1E8',
    shadow: 'rgba(20, 18, 16, 0.06)',
  },
  sepia: {
    id: 'sepia',
    label: '羊皮',
    swatch: '#F2E9D5',
    isDark: false,
    bg: '#F2E9D5',
    sidebarBg: '#EAE0C8',
    surface: '#FBF5E8',
    surfaceMuted: '#E7DCBF',
    surfaceHover: '#DFD2B2',
    border: '#D8CAAE',
    borderSubtle: '#E3D7BE',
    text: '#221B12',
    textSecondary: '#584A38',
    textMuted: '#7C6D59',
    accent: '#B45232',
    accentSoft: '#ECD7C5',
    accentText: '#8E3D22',
    highlightBg: '#F3DB8B',
    highlightBorder: '#CEAA40',
    codeBg: '#E7DCC4',
    codeText: '#312619',
    badgeBg: '#E6DBC2',
    success: '#2E6C48',
    successSoft: '#DDEADB',
    shadow: 'rgba(34, 27, 18, 0.07)',
  },
  charcoal: {
    id: 'charcoal',
    label: '暖炭',
    swatch: '#141210',
    isDark: true,
    bg: '#141210',
    sidebarBg: '#191614',
    surface: '#1F1C19',
    surfaceMuted: '#282420',
    surfaceHover: '#322D28',
    border: '#35302A',
    borderSubtle: '#2A2521',
    text: '#F2EDE5',
    textSecondary: '#BCB3A7',
    textMuted: '#8E867C',
    accent: '#E07A57',
    accentSoft: '#3A251D',
    accentText: '#F2A388',
    highlightBg: '#4A3C19',
    highlightBorder: '#B08D32',
    codeBg: '#231F1B',
    codeText: '#E6DFD4',
    badgeBg: '#2B2622',
    success: '#6BB588',
    successSoft: '#1D3326',
    shadow: 'rgba(0, 0, 0, 0.36)',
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
    short: '小红书',
    tint: '#D44D5C',
    softLight: '#FBECEF',
    softDark: '#3A2024',
  },
  x_thread: {
    label: 'X 书签',
    accountLabel: '我的 X Bookmarks',
    short: 'X',
    tint: '#2D2A26',
    softLight: '#ECE9E3',
    softDark: '#322F2B',
  },
  wechat: {
    label: '公众号',
    accountLabel: '我的微信收藏',
    short: '公众号',
    tint: '#2E7D52',
    softLight: '#E5F2EA',
    softDark: '#1E3326',
  },
  blog: {
    label: '技术博客',
    accountLabel: '网页收藏链接',
    short: '技术博客',
    tint: '#3E658C',
    softLight: '#E8EFF6',
    softDark: '#202B3A',
  },
  arxiv: {
    label: 'arXiv 论文',
    accountLabel: '论文阅读清单',
    short: 'arXiv',
    tint: '#8F4D3E',
    softLight: '#F5E9E5',
    softDark: '#36231F',
  },
} as const;
