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

/**
 * 基于 Stringers `Noon Underscore` 视觉系统（参见项目根目录 DESIGN.md）。
 * 纯净纸面 + 墨黑重字重 + 单一电光蓝标点下划线，零多余阴影与底色污染。
 */
export const THEMES: Record<ThemeId, ThemePalette> = {
  paper: {
    id: 'paper',
    label: '白纸',
    swatch: '#FFFFFF',
    isDark: false,
    bg: '#FFFFFF',
    sidebarBg: '#F4F1EA',
    surface: '#FFFFFF',
    surfaceMuted: '#F4F1EA',
    surfaceHover: '#ECE8DF',
    border: '#CFCFD2',
    borderSubtle: '#DEDEDE',
    text: '#0B0B0D',
    textSecondary: '#1D1D21',
    textMuted: '#5C5C61',
    accent: '#0A32FF',
    accentSoft: '#EEF2FF',
    accentText: '#0A32FF',
    highlightBg: '#FCEB66',
    highlightBorder: '#F5A742',
    codeBg: '#F4F1EA',
    codeText: '#1D1D21',
    badgeBg: '#F4F1EA',
    success: '#0B8A4B',
    successSoft: '#E6F5ED',
    shadow: 'rgba(11, 11, 13, 0.08)',
  },
  sepia: {
    id: 'sepia',
    label: '骨色',
    swatch: '#F4F1EA',
    isDark: false,
    bg: '#F4F1EA',
    sidebarBg: '#EAE4D7',
    surface: '#FFFFFF',
    surfaceMuted: '#EAE4D7',
    surfaceHover: '#E0D9C9',
    border: '#CFC9BC',
    borderSubtle: '#DED8CB',
    text: '#0B0B0D',
    textSecondary: '#2C2824',
    textMuted: '#5C5C61',
    accent: '#0A32FF',
    accentSoft: '#E5EBFF',
    accentText: '#0A32FF',
    highlightBg: '#FCEB66',
    highlightBorder: '#F5A742',
    codeBg: '#EAE4D7',
    codeText: '#1D1D21',
    badgeBg: '#EAE4D7',
    success: '#0B8A4B',
    successSoft: '#E2F0E8',
    shadow: 'rgba(11, 11, 13, 0.08)',
  },
  charcoal: {
    id: 'charcoal',
    label: '曜石',
    swatch: '#0B0B0D',
    isDark: true,
    bg: '#0B0B0D',
    sidebarBg: '#111114',
    surface: '#151518',
    surfaceMuted: '#1E1D1A',
    surfaceHover: '#26262B',
    border: '#333338',
    borderSubtle: '#2A2A2E',
    text: '#FFFFFF',
    textSecondary: '#E6E6EA',
    textMuted: '#A0A0A6',
    accent: '#4D6BFF',
    accentSoft: '#192247',
    accentText: '#7C93FF',
    highlightBg: '#4A3C19',
    highlightBorder: '#F5A742',
    codeBg: '#1A1A1E',
    codeText: '#E6E6EA',
    badgeBg: '#1E1D1A',
    success: '#3CCB83',
    successSoft: '#142E22',
    shadow: 'rgba(0, 0, 0, 0.42)',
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
    tint: '#0B0B0D',
    softLight: '#F0F0F2',
    softDark: '#26262B',
  },
  wechat: {
    label: '公众号',
    accountLabel: '我的微信收藏',
    short: '公众号',
    tint: '#0B8A4B',
    softLight: '#E6F5ED',
    softDark: '#142E22',
  },
  blog: {
    label: '技术博客',
    accountLabel: '网页收藏链接',
    short: '博客',
    tint: '#0A32FF',
    softLight: '#EEF2FF',
    softDark: '#192247',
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
