import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Check,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { SourcePlatform } from '@/domain/types';
import { ArticleCard } from '@/components/feed/ArticleCard';
import { DraggableSheet } from '@/components/ui/DraggableSheet';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { triggerTapHaptic } from '@/utils/haptics';
import { FONTS, SOURCE_META } from '@/theme/tokens';

type ViewScope = 'all' | 'unread' | 'digested';
type SourceFilter = 'all' | SourcePlatform;

const SCOPE_TABS: Array<{ id: ViewScope; label: string }> = [
  { id: 'all', label: '精选' },
  { id: 'unread', label: '待读' },
  { id: 'digested', label: '已消化' },
];

const SOURCE_FILTERS: Array<{ id: SourceFilter; label: string; hint: string }> = [
  { id: 'all', label: '全部来源', hint: '混合展示所有已清洗专栏' },
  { id: 'xiaohongshu', label: '小红书收藏', hint: '多图画廊 + 去噪图文笔记' },
  { id: 'x_thread', label: 'X / Twitter 书签', hint: '长推连贯时间线与双语' },
  { id: 'wechat', label: '微信公众号', hint: '防盗链原图代理与洗版长文' },
  { id: 'blog', label: '技术博客', hint: '海外与独立技术博客精排' },
  { id: 'arxiv', label: 'arXiv / PDF 论文', hint: '流体中英双语与公式卡片' },
];

export default function TodayFeedScreen() {
  const { documents, accounts, theme, openIngest } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const [scope, setScope] = useState<ViewScope>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      if (sourceFilter !== 'all' && d.source !== sourceFilter) return false;
      if (scope === 'unread' && d.status === 'digested') return false;
      if (scope === 'digested' && d.status !== 'digested') return false;
      return true;
    });
  }, [documents, scope, sourceFilter]);

  const totalPending = accounts.reduce((sum, a) => sum + a.pendingCount, 0);
  const digestedCount = documents.filter((d) => d.status === 'digested').length;
  const activeSourceLabel =
    SOURCE_FILTERS.find((s) => s.id === sourceFilter)?.label ?? '全部来源';

  return (
    <SafeAreaView
      edges={isDesktop ? [] : ['top']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktop && styles.desktopScrollContent,
        ]}
      >
        <View style={styles.column}>
          {/* L1 极简 Substack 报头：克制留白，第一时间把焦点还给文章 */}
          <View style={styles.mastheadRow}>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.mastheadTitle,
                  { color: theme.text, fontFamily: FONTS.serif },
                ]}
              >
                今日轻读
              </Text>
              <Text style={[styles.mastheadMeta, { color: theme.textMuted }]}>
                已聚合 {documents.length} 篇 · 已消化 {digestedCount} 篇
              </Text>
            </View>

            <View style={styles.mastheadActions}>
              {/* L2 来源过滤器收束进抽屉图标，不在首屏铺满 6 个沉重胶囊 */}
              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  setFilterSheetOpen(true);
                }}
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor:
                      sourceFilter !== 'all' ? theme.accentSoft : theme.surface,
                    borderColor:
                      sourceFilter !== 'all' ? theme.accent : theme.border,
                  },
                ]}
                hitSlop={6}
              >
                <SlidersHorizontal
                  size={16}
                  color={sourceFilter !== 'all' ? theme.accent : theme.textSecondary}
                />
                {sourceFilter !== 'all' && (
                  <View
                    style={[styles.activeFilterDot, { backgroundColor: theme.accent }]}
                  />
                )}
              </Pressable>

              {!isDesktop && (
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    openIngest();
                  }}
                  style={[styles.mobileAddBtn, { backgroundColor: theme.accent }]}
                >
                  <Plus size={18} color="#FFFFFF" strokeWidth={2.3} />
                </Pressable>
              )}
            </View>
          </View>

          {/* X / Substack 风格底部指示线主视角分段（极轻、零框感） */}
          <View style={[styles.scopeBar, { borderBottomColor: theme.borderSubtle }]}>
            <View style={styles.scopeTabsRow}>
              {SCOPE_TABS.map((t) => {
                const active = scope === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      triggerTapHaptic();
                      setScope(t.id);
                    }}
                    style={styles.scopeTab}
                  >
                    <Text
                      style={[
                        styles.scopeTabText,
                        {
                          color: active ? theme.text : theme.textMuted,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {t.label}
                    </Text>
                    <View
                      style={[
                        styles.scopeIndicator,
                        { backgroundColor: active ? theme.accent : 'transparent' },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>

            {/* 仅在激活特定来源筛选时浮现一条轻盈可一键清除的徽章 */}
            {sourceFilter !== 'all' && (
              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  setSourceFilter('all');
                }}
                style={[styles.activeTagPill, { backgroundColor: theme.accentSoft }]}
              >
                <Text style={[styles.activeTagText, { color: theme.accentText }]}>
                  {activeSourceLabel}
                </Text>
                <X size={12} color={theme.accentText} />
              </Pressable>
            )}
          </View>

          {/* 极轻单行待同步提醒（不占大卡片空间，点击直跳独立「来源体系」页） */}
          {totalPending > 0 && sourceFilter === 'all' && scope === 'all' && (
            <Pressable
              onPress={() => {
                triggerTapHaptic();
                router.push('/(tabs)/sources');
              }}
              style={({ pressed }) => [
                styles.subtleSyncRow,
                {
                  backgroundColor: theme.surfaceMuted,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <RefreshCw size={12.5} color={theme.accent} />
              <Text
                style={[styles.subtleSyncText, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                来源体系有 {totalPending} 条收藏待重构
              </Text>
              <Text style={[styles.subtleSyncLink, { color: theme.accentText }]}>
                前往管理 →
              </Text>
            </Pressable>
          )}

          {/* Substack 级无框社论阅读流 */}
          {filteredDocs.length === 0 ? (
            <View style={[styles.emptyCard, { borderColor: theme.border }]}>
              <Text
                style={[
                  styles.emptyTitle,
                  { color: theme.text, fontFamily: FONTS.serif },
                ]}
              >
                当前视图暂时清空了
              </Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                可切换上方视角或清除来源过滤，也可以从「来源体系」导入新的收藏链接。
              </Text>
            </View>
          ) : (
            <View style={styles.editorialFeedList}>
              {filteredDocs.map((doc, idx) => (
                <ArticleCard
                  key={doc.id}
                  doc={doc}
                  theme={theme}
                  featured={idx === 0 && scope === 'all' && sourceFilter === 'all'}
                  editorial
                  onPress={() =>
                    router.push({ pathname: '/read/[id]', params: { id: doc.id } })
                  }
                />
              ))}
            </View>
          )}

          {/* 文末克制收束 */}
          <View style={[styles.endNote, { borderTopColor: theme.borderSubtle }]}>
            <Sparkles size={13.5} color={theme.textMuted} />
            <Text style={[styles.endNoteText, { color: theme.textMuted }]}>
              无红点焦虑 · 每天真正读透 2～3 篇
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* L3 来源筛选跟手抽屉：按平台精细聚焦，不再把 6 个胶囊全铺在首页顶部 */}
      <DraggableSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        theme={theme}
      >
        <View style={styles.sheetWrap}>
          <Text style={[styles.sheetKicker, { color: theme.accent }]}>
            SOURCE FILTER · 按来源聚焦
          </Text>
          <Text
            style={[
              styles.sheetTitle,
              { color: theme.text, fontFamily: FONTS.serif },
            ]}
          >
            选择要在今日轻读中显示的来源
          </Text>

          <View style={{ marginTop: 10 }}>
            {SOURCE_FILTERS.map((item) => {
              const active = sourceFilter === item.id;
              const count =
                item.id === 'all'
                  ? documents.length
                  : documents.filter((d) => d.source === item.id).length;
              const tint =
                item.id === 'all' ? theme.accent : SOURCE_META[item.id].tint;

              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    triggerTapHaptic();
                    setSourceFilter(item.id);
                    setFilterSheetOpen(false);
                  }}
                  style={[
                    styles.filterOptionRow,
                    { borderBottomColor: theme.borderSubtle },
                  ]}
                >
                  <View style={[styles.filterDot, { backgroundColor: tint }]} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.filterOptLabel,
                        {
                          color: active ? theme.accentText : theme.text,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                    <Text style={[styles.filterOptHint, { color: theme.textMuted }]}>
                      {item.hint}
                    </Text>
                  </View>
                  <Text style={[styles.filterCount, { color: theme.textMuted }]}>
                    {count}
                  </Text>
                  {active && <Check size={16} color={theme.accent} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      </DraggableSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 38,
    alignItems: 'center',
  },
  desktopScrollContent: {
    paddingHorizontal: 36,
    paddingTop: 28,
    paddingBottom: 56,
  },
  column: {
    width: '100%',
    maxWidth: 720,
    gap: 12,
  },
  mastheadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  mastheadTitle: {
    fontSize: 27,
    fontWeight: '700',
    lineHeight: 34,
  },
  mastheadMeta: {
    fontSize: 12.5,
    marginTop: 2,
  },
  mastheadActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  activeFilterDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  mobileAddBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    gap: 10,
  },
  scopeTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  scopeTab: {
    paddingTop: 6,
    paddingBottom: 10,
    position: 'relative',
  },
  scopeTabText: {
    fontSize: 14.5,
  },
  scopeIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 2,
    borderRadius: 99,
  },
  activeTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    marginBottom: 4,
  },
  activeTagText: {
    fontSize: 12,
    fontWeight: '600',
  },
  subtleSyncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  subtleSyncText: {
    flex: 1,
    fontSize: 12.5,
  },
  subtleSyncLink: {
    fontSize: 12,
    fontWeight: '600',
  },
  feedList: {
    gap: 14,
    marginTop: 4,
  },
  editorialFeedList: {
    gap: 0,
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 28,
    alignItems: 'center',
    gap: 6,
    marginVertical: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  endNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingTop: 18,
    marginTop: 6,
    borderTopWidth: 1,
  },
  endNoteText: {
    fontSize: 12.5,
  },
  sheetWrap: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 4,
  },
  sheetKicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  filterOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  filterDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  filterOptLabel: {
    fontSize: 14.5,
  },
  filterOptHint: {
    fontSize: 12,
    marginTop: 2,
  },
  filterCount: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
