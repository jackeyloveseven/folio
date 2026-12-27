import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import {
  BookMarked,
  BookOpen,
  ChevronRight,
  Compass,
  Feather,
  FolderKanban,
  Plus,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { FONTS, ThemeId, THEMES } from '@/theme/tokens';

interface AdaptiveShellProps {
  children: React.ReactNode;
}

export const DESKTOP_BREAKPOINT = 920;

export const AdaptiveShell: React.FC<AdaptiveShellProps> = ({ children }) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const pathname = usePathname();
  const router = useRouter();
  const {
    theme,
    prefs,
    setThemeId,
    openIngest,
    accounts,
    sourcesOverview,
    collections,
    syntheses,
    notes,
    documents,
  } = useApp();

  if (!isDesktop) {
    return <View style={[styles.mobileRoot, { backgroundColor: theme.bg }]}>{children}</View>;
  }

  const totalPending = accounts.reduce((acc, item) => acc + item.pendingCount, 0);
  const connectedCount = [
    sourcesOverview.xiaohongshu.connected,
    sourcesOverview.x_thread.connected,
    sourcesOverview.wechat.connected,
  ].filter(Boolean).length;
  const digestedCount = documents.filter((d) => d.status === 'digested').length;
  const studyCollections = collections.filter((c) => c.group === 'study');

  const navItems = [
    {
      key: 'today',
      label: '今日轻读',
      href: '/' as const,
      active: pathname === '/' || pathname === '/index',
      icon: BookOpen,
      meta: `${documents.filter((d) => d.isTodayPick).length}`,
    },
    {
      key: 'library',
      label: '主题知识库',
      href: '/library' as const,
      active: pathname === '/library',
      icon: FolderKanban,
      meta: `${documents.length}`,
    },
    {
      key: 'sources',
      label: '来源体系',
      href: '/sources' as const,
      active: pathname === '/sources',
      icon: Compass,
      meta: `${
        [
          sourcesOverview.xiaohongshu.connected,
          sourcesOverview.x_thread.connected,
          sourcesOverview.wechat.connected,
        ].filter(Boolean).length
      }/3`,
    },
    {
      key: 'notes',
      label: '高亮与笔记',
      href: '/notes' as const,
      active: pathname === '/notes',
      icon: Feather,
      meta: `${notes.length}`,
    },
  ];

  return (
    <View style={[styles.desktopRoot, { backgroundColor: theme.bg }]}>
      {/* 左侧 Claude / Substack 极简暖纸侧栏 */}
      <View
        style={[
          styles.sidebar,
          {
            backgroundColor: theme.sidebarBg,
            borderRightColor: theme.borderSubtle,
          },
        ]}
      >
        <View style={styles.brandRow}>
          <View
            style={[
              styles.brandMark,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <BookMarked size={17} color={theme.accent} strokeWidth={1.9} />
          </View>
          <View>
            <Text
              style={[
                styles.brandTitle,
                { color: theme.text, fontFamily: FONTS.serif },
              ]}
            >
              Folio
            </Text>
            <Text style={[styles.brandSub, { color: theme.textMuted }]}>
              作岩居 · AI 知识私家报纸
            </Text>
          </View>
        </View>

        <Pressable
          onPress={openIngest}
          style={({ pressed }) => [
            styles.ingestBtn,
            {
              backgroundColor: theme.accent,
              opacity: pressed ? 0.88 : 1,
            },
          ]}
        >
          <Plus size={15} color="#FFFFFF" strokeWidth={2.2} />
          <Text style={styles.ingestBtnText}>收录 / 同步</Text>
          {totalPending > 0 && (
            <View style={styles.pendingPill}>
              <Text style={styles.pendingPillText}>{totalPending}</Text>
            </View>
          )}
        </Pressable>

        <View style={styles.navSection}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Pressable
                key={item.key}
                onPress={() => router.replace(item.href)}
                style={({ pressed }) => [
                  styles.navItem,
                  {
                    backgroundColor: item.active
                      ? theme.surface
                      : pressed
                      ? theme.surfaceHover
                      : 'transparent',
                    borderColor: item.active ? theme.border : 'transparent',
                  },
                ]}
              >
                <Icon
                  size={17}
                  color={item.active ? theme.accent : theme.textSecondary}
                  strokeWidth={item.active ? 2.1 : 1.8}
                />
                <Text
                  style={[
                    styles.navLabel,
                    {
                      color: item.active ? theme.text : theme.textSecondary,
                      fontWeight: item.active ? '600' : '500',
                    },
                  ]}
                >
                  {item.label}
                </Text>
                <Text style={[styles.navMeta, { color: theme.textMuted }]}>
                  {item.meta}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 我的知识体系板块 + 已连接收藏源 */}
        <ScrollView style={styles.accountsBox} showsVerticalScrollIndicator={false}>
          <View style={styles.accountsHeader}>
            <Text style={[styles.sectionKicker, { color: theme.textMuted }]}>
              知识体系板块
            </Text>
          </View>
          <View style={{ gap: 3, marginBottom: 16 }}>
            {studyCollections.map((col) => {
              const active = pathname === `/collection/${col.id}`;
              const hasSynth = !!syntheses[col.id];
              return (
                <Pressable
                  key={col.id}
                  onPress={() =>
                    router.push({
                      pathname: '/collection/[id]',
                      params: { id: col.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.colLinkRow,
                    {
                      backgroundColor: active
                        ? theme.surface
                        : pressed
                        ? theme.surfaceHover
                        : 'transparent',
                    },
                  ]}
                >
                  <View
                    style={[styles.colDot, { backgroundColor: col.accentHex }]}
                  />
                  <Text
                    style={[
                      styles.colLinkName,
                      {
                        color: active ? theme.text : theme.textSecondary,
                        fontWeight: active ? '600' : '500',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {col.name}
                  </Text>
                  <Text style={[styles.colLinkMeta, { color: theme.textMuted }]}>
                    {hasSynth ? '✦' : col.xhsCountHint}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => router.replace('/sources')}
            style={({ pressed }) => [
              styles.sourceSummaryRow,
              {
                borderColor: theme.borderSubtle,
                backgroundColor: pressed ? theme.surfaceHover : theme.bg,
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    connectedCount === 3 ? theme.success : theme.accent,
                },
              ]}
            />
            <Text
              style={[styles.sourceSummaryText, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {connectedCount}/3 来源就绪
              {totalPending > 0 ? ` · ${totalPending} 待重构` : ''}
            </Text>
            <ChevronRight size={13} color={theme.textMuted} />
          </Pressable>
        </ScrollView>

        {/* 底部阅读状态 + Apple/Claude 一体式 Segmented Control 主题快切 */}
        <View style={[styles.sidebarFooter, { borderTopColor: theme.borderSubtle }]}>
          <Text style={[styles.footerStat, { color: theme.textMuted }]}>
            已深度消化 {digestedCount} / {documents.length} 篇
          </Text>
          <View
            style={[
              styles.themeSegmentTrack,
              { backgroundColor: theme.surfaceHover },
            ]}
          >
            {(['paper', 'sepia', 'charcoal'] as ThemeId[]).map((tid) => {
              const t = THEMES[tid];
              const active = prefs.themeId === tid;
              return (
                <Pressable
                  key={tid}
                  onPress={() => setThemeId(tid)}
                  style={[
                    styles.themeSegmentItem,
                    active && {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.themeDot,
                      { backgroundColor: t.swatch, borderColor: theme.border },
                    ]}
                  />
                  <Text
                    style={[
                      styles.themeChipText,
                      {
                        color: active ? theme.text : theme.textSecondary,
                        fontWeight: active ? '600' : '500',
                      },
                    ]}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* 右侧主内容区 */}
      <View style={styles.desktopMain}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  mobileRoot: {
    flex: 1,
  },
  desktopRoot: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 248,
    borderRightWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 22,
    paddingBottom: 16,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    marginBottom: 18,
  },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  brandSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  ingestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 18,
  },
  ingestBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  pendingPill: {
    backgroundColor: 'rgba(255,255,255,0.24)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
  },
  pendingPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  navSection: {
    gap: 4,
    marginBottom: 20,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9.5,
    paddingHorizontal: 11,
    borderRadius: 9,
    borderWidth: 1,
  },
  navLabel: {
    flex: 1,
    fontSize: 14,
  },
  navMeta: {
    fontSize: 12,
  },
  accountsBox: {
    flex: 1,
  },
  accountsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  colLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6.5,
    borderRadius: 8,
  },
  colDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  colLinkName: {
    flex: 1,
    fontSize: 13,
  },
  colLinkMeta: {
    fontSize: 11.5,
  },
  sectionKicker: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  sourceSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  sourceSummaryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  sidebarFooter: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 10,
  },
  footerStat: {
    fontSize: 12,
  },
  themeSegmentTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
    gap: 2,
  },
  themeSegmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4.5,
    paddingVertical: 5.5,
    borderRadius: 7.5,
  },
  themeDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1,
  },
  themeChipText: {
    fontSize: 11.5,
  },
  desktopMain: {
    flex: 1,
  },
});
