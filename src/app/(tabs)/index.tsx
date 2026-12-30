import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Check,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { SourcePlatform } from '@/domain/types';
import { ArticleCard } from '@/components/feed/ArticleCard';
import { SectionHeading, Wordmark } from '@/components/ui/EditorialRules';
import { DraggableSheet } from '@/components/ui/DraggableSheet';
import { RollingNumber } from '@/components/ui/MotionPrimitives';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { animateLayout, SPRING } from '@/theme/motion';
import { triggerTapHaptic } from '@/utils/haptics';
import { FONTS, SOURCE_META } from '@/theme/tokens';

type ViewScope = 'all' | 'unread' | 'digested';
type SourceFilter = 'all' | SourcePlatform;

const SCOPE_TABS: { id: ViewScope; label: string }[] = [
  { id: 'all', label: '精选' },
  { id: 'unread', label: '待读' },
  { id: 'digested', label: '已消化' },
];

const SOURCE_FILTERS: { id: SourceFilter; label: string; hint: string }[] = [
  { id: 'all', label: '全部来源', hint: '混合展示所有已清洗专栏' },
  { id: 'xiaohongshu', label: '小红书收藏', hint: '多图画廊 + 去噪图文笔记' },
  { id: 'x_thread', label: 'X / Twitter 书签', hint: '长推连贯时间线与双语' },
  { id: 'wechat', label: '微信公众号', hint: '防盗链原图代理与洗版长文' },
  { id: 'blog', label: '技术博客', hint: '海外与独立技术博客精排' },
  { id: 'arxiv', label: 'arXiv / PDF 论文', hint: '流体中英双语与公式卡片' },
];

export default function TodayFeedScreen() {
  const { documents, notes, theme, prefs, updatePrefs, ingestServerOnline, openIngest } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const [scope, setScope] = useState<ViewScope>('all');
  const [contentMode, setContentMode] = useState<'readable' | 'video'>('readable');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  // 分段栏弹簧滑移指示线（类 Motion `layoutId`）
  const tabLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const [indicatorX] = useState(() => new Animated.Value(0));
  const [indicatorW] = useState(() => new Animated.Value(0));
  const indicatorReadyRef = useRef(false);

  const moveIndicatorTo = (tabId: ViewScope, immediate = false) => {
    const layout = tabLayoutsRef.current[tabId];
    if (!layout) return;
    if (immediate || !indicatorReadyRef.current) {
      indicatorX.setValue(layout.x);
      indicatorW.setValue(layout.width);
      indicatorReadyRef.current = true;
      return;
    }
    Animated.parallel([
      Animated.spring(indicatorX, {
        toValue: layout.x,
        tension: SPRING.indicator.tension,
        friction: SPRING.indicator.friction,
        useNativeDriver: false,
      }),
      Animated.spring(indicatorW, {
        toValue: layout.width,
        tension: SPRING.indicator.tension,
        friction: SPRING.indicator.friction,
        useNativeDriver: false,
      }),
    ]).start();
  };

  useEffect(() => {
    moveIndicatorTo(scope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  // Web 端支持 Cmd/Ctrl + K 快速唤起全局全文搜索
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen]);

  const hideSeed = Boolean(prefs.hideSeedDocs);
  const feedLayout = prefs.feedLayout ?? 'compact';
  const showHeroCover = prefs.showHeroCover ?? true;
  const hideIncomplete = Boolean(prefs.hideIncompleteCards);

  const notesTextByDoc = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notes) {
      const prev = map.get(n.docId) || '';
      map.set(n.docId, `${prev} ${n.excerpt || ''} ${n.note || ''}`);
    }
    return map;
  }, [notes]);

  const videoCount = useMemo(
    () =>
      documents.filter(
        (d) =>
          (!hideSeed || d.id.startsWith('live-')) &&
          (d.mediaType === 'video' || (d.tags || []).includes('视频笔记'))
      ).length,
    [documents, hideSeed]
  );

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((d) => {
      if (hideSeed && !d.id.startsWith('live-')) return false;
      const isVideo = d.mediaType === 'video' || (d.tags || []).includes('视频笔记');
      // 全局搜索时同时搜可读图文与视频，非搜索态默认隔离无正文视频空壳
      if (!q) {
        if (contentMode === 'readable' && isVideo) return false;
        if (contentMode === 'video' && !isVideo) return false;
      }
      if (hideIncomplete) {
        const isInc =
          !isVideo &&
          ((d.tags || []).includes('仅卡片摘要') ||
            (d.tags || []).includes('抓取异常-截断'));
        if (isInc) return false;
      }
      if (sourceFilter !== 'all' && d.source !== sourceFilter) return false;
      if (scope === 'unread' && d.status === 'digested') return false;
      if (scope === 'digested' && d.status !== 'digested') return false;
      if (q) {
        let hit =
          d.title.toLowerCase().includes(q) ||
          d.subtitle.toLowerCase().includes(q) ||
          d.author.toLowerCase().includes(q) ||
          d.topic.toLowerCase().includes(q) ||
          d.tags.some((t) => t.toLowerCase().includes(q));
        if (!hit) {
          const noteTxt = notesTextByDoc.get(d.id) || '';
          if (noteTxt.toLowerCase().includes(q)) hit = true;
        }
        if (!hit) {
          for (const b of d.blocks || []) {
            if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote' || b.type === 'thread_step') {
              if ((b.text || '').toLowerCase().includes(q)) {
                hit = true;
                break;
              }
            } else if (b.type === 'callout') {
              if ((b.items || []).some((it) => it.toLowerCase().includes(q))) {
                hit = true;
                break;
              }
            } else if (b.type === 'bilingual') {
              if ((b.zh || '').toLowerCase().includes(q) || (b.en || '').toLowerCase().includes(q)) {
                hit = true;
                break;
              }
            }
          }
        }
        if (!hit) return false;
      }
      return true;
    });
  }, [documents, notesTextByDoc, scope, contentMode, sourceFilter, hideSeed, hideIncomplete, query]);

  const liveCount = documents.filter((d) => d.id.startsWith('live-')).length;
  const visibleBaseDocs = hideSeed
    ? documents.filter((d) => d.id.startsWith('live-'))
    : documents;
  const digestedCount = visibleBaseDocs.filter((d) => d.status === 'digested').length;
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
          {/* Noon Underscore 报头：FOLIO▁ 字标 + 紧凑统计 + 墨黑新增按钮 */}
          <View style={styles.mastheadRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Wordmark theme={theme} size="md" />
              <View style={styles.mastheadMetaRow}>
                <RollingNumber
                  value={visibleBaseDocs.length}
                  style={[styles.mastheadMeta, { color: theme.textMuted }]}
                  digitHeight={16}
                />
                <Text style={[styles.mastheadMeta, { color: theme.textMuted }]}>
                  {' 篇已聚合 · '}
                </Text>
                <RollingNumber
                  value={digestedCount}
                  style={[styles.mastheadMeta, { color: theme.textMuted }]}
                  digitHeight={16}
                />
                <Text style={[styles.mastheadMeta, { color: theme.textMuted }]}>
                  {' 篇已消化'}
                </Text>
              </View>
            </View>

            <View style={styles.mastheadActions}>
              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  if (searchOpen && query) {
                    setQuery('');
                  } else {
                    animateLayout(220);
                    setSearchOpen((v) => !v);
                  }
                }}
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor: searchOpen ? theme.accentSoft : 'transparent',
                    borderColor: searchOpen ? theme.accent : theme.borderSubtle,
                  },
                ]}
                hitSlop={6}
              >
                {searchOpen ? (
                  <X size={17} color={theme.accent} />
                ) : (
                  <Search size={17} color={theme.text} strokeWidth={2} />
                )}
              </Pressable>

              {/* L2 来源过滤器收束进抽屉图标 */}
              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  setFilterSheetOpen(true);
                }}
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor:
                      sourceFilter !== 'all' ? theme.accentSoft : 'transparent',
                    borderColor:
                      sourceFilter !== 'all' ? theme.accent : theme.borderSubtle,
                  },
                ]}
                hitSlop={6}
              >
                <SlidersHorizontal
                  size={17}
                  color={sourceFilter !== 'all' ? theme.accent : theme.text}
                  strokeWidth={2}
                />
                {sourceFilter !== 'all' && (
                  <View
                    style={[styles.activeFilterDot, { backgroundColor: theme.accent }]}
                  />
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  router.push('/(tabs)/sources');
                }}
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor: 'transparent',
                    borderColor: theme.borderSubtle,
                  },
                ]}
                hitSlop={6}
                accessibilityLabel="来源管理与本地抓取引擎"
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: ingestServerOnline ? theme.success : theme.textMuted,
                  }}
                />
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  router.push('/settings' as never);
                }}
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor: 'transparent',
                    borderColor: theme.borderSubtle,
                  },
                ]}
                hitSlop={6}
                accessibilityLabel="打开设置与布局选择"
              >
                <Settings size={17} color={theme.text} strokeWidth={2} />
              </Pressable>

              {!isDesktop && (
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    openIngest();
                  }}
                  style={[styles.mobileAddBtn, { backgroundColor: theme.text }]}
                  hitSlop={4}
                >
                  <Plus size={19} color={theme.bg} strokeWidth={2.4} />
                </Pressable>
              )}
            </View>
          </View>

          {/* 按需展开的搜索栏 */}
          {searchOpen && (
            <View
              style={[
                styles.searchBar,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Search size={15} color={theme.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="全文搜标题、正文、PPT OCR 或批注…（⌘K）"
                placeholderTextColor={theme.textMuted}
                style={[styles.searchInput, { color: theme.text }]}
                autoFocus
              />
              {!!query && (
                <Pressable onPress={() => setQuery('')} hitSlop={8}>
                  <X size={15} color={theme.textMuted} />
                </Pressable>
              )}
            </View>
          )}

          {/* X / Substack 风格底部指示线主视角分段（极轻、零框感） */}
          <View style={[styles.scopeBar, { borderBottomColor: theme.borderSubtle }]}>
            <View style={[styles.scopeTabsRow, { position: 'relative' }]}>
              {SCOPE_TABS.map((t) => {
                const active = scope === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onLayout={(e) => {
                      const { x, width: w } = e.nativeEvent.layout;
                      tabLayoutsRef.current[t.id] = { x, width: w };
                      if (scope === t.id) {
                        moveIndicatorTo(t.id, !indicatorReadyRef.current);
                      }
                    }}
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
                  </Pressable>
                );
              })}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.scopeIndicator,
                  {
                    backgroundColor: theme.accent,
                    width: indicatorW,
                    transform: [{ translateX: indicatorX }],
                  },
                ]}
              />
            </View>

            {/* 内容形态切换：默认仅看可读图文，隔离待处理视频占位 */}
            <Pressable
              onPress={() => {
                triggerTapHaptic();
                animateLayout(220);
                setContentMode((m) => (m === 'readable' ? 'video' : 'readable'));
              }}
              style={[
                styles.activeTagPill,
                {
                  backgroundColor:
                    contentMode === 'video' ? theme.accentSoft : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.activeTagText,
                  {
                    color:
                      contentMode === 'video' ? theme.accentText : theme.textMuted,
                  },
                ]}
              >
                {contentMode === 'video'
                  ? `视频 (${videoCount}) · 回图文`
                  : `待处理视频 (${videoCount})`}
              </Text>
            </Pressable>

            {/* 仅在激活特定来源筛选时浮现一条轻盈可一键清除的徽章 */}
            {sourceFilter !== 'all' && (
              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  animateLayout(220);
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

          {/* 仅在既未连本地引擎、也尚无任何云端/真实收录内容时才提示，避免手机端首页常驻噪音 */}
          {ingestServerOnline === false && liveCount === 0 && sourceFilter === 'all' && scope === 'all' && (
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
              <WifiOff size={12.5} color={theme.accent} />
              <Text
                style={[styles.subtleSyncText, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                尚未连接云端或本地抓取引擎
              </Text>
              <Text style={[styles.subtleSyncLink, { color: theme.accentText }]}>
                去同步 →
              </Text>
            </Pressable>
          )}

          {/* Noon Underscore 报刊信息流：头条无框大图 + 电光蓝下划线栏目标题 + 点状分割列表 */}
          {filteredDocs.length === 0 ? (
            <View style={[styles.emptyCard, { borderColor: theme.border }]}>
              <Text
                style={[
                  styles.emptyTitle,
                  { color: theme.text, fontFamily: FONTS.sans },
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
              {filteredDocs.map((doc, idx) => {
                const isHero =
                  feedLayout === 'editorial' &&
                  showHeroCover &&
                  idx === 0 &&
                  scope === 'all' &&
                  sourceFilter === 'all';
                return (
                  <React.Fragment key={doc.id}>
                    <ArticleCard
                      doc={doc}
                      theme={theme}
                      featured={isHero}
                      editorial
                      layoutMode={feedLayout}
                      onPress={() =>
                        router.push({ pathname: '/read/[id]', params: { id: doc.id } })
                      }
                    />
                    {isHero && filteredDocs.length > 1 ? (
                      <SectionHeading
                        title="最新精读"
                        theme={theme}
                        style={styles.feedSectionHeading}
                      />
                    ) : null}
                  </React.Fragment>
                );
              })}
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
                  ? visibleBaseDocs.length
                  : visibleBaseDocs.filter((d) => d.source === item.id).length;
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

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                updatePrefs({ hideSeedDocs: !hideSeed });
              }}
              style={[
                styles.filterOptionRow,
                { borderBottomWidth: 0, marginTop: 4 },
              ]}
            >
              <View style={[styles.filterDot, { backgroundColor: hideSeed ? theme.accent : theme.border }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.filterOptLabel, { color: theme.text, fontWeight: '600' }]}>
                  仅显示我的真实收录（隐藏内置示范）
                </Text>
                <Text style={[styles.filterOptHint, { color: theme.textMuted }]}>
                  当前已有 {liveCount} 篇真实收录
                </Text>
              </View>
              <View
                style={[
                  styles.togglePill,
                  {
                    backgroundColor: hideSeed ? theme.accentSoft : theme.surfaceMuted,
                    borderColor: hideSeed ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: hideSeed ? theme.accentText : theme.textMuted }}>
                  {hideSeed ? '已开启' : '已关闭'}
                </Text>
              </View>
            </Pressable>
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
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 28,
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
    gap: 8,
  },
  mastheadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  mastheadTitle: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 28,
  },
  mastheadMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mastheadMeta: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  mastheadActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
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
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  scopeTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  scopeTab: {
    paddingTop: 4,
    paddingBottom: 9,
    position: 'relative',
  },
  scopeTabText: {
    fontSize: 14.5,
  },
  scopeIndicator: {
    position: 'absolute',
    left: 0,
    bottom: -1,
    height: 2.5,
    borderRadius: 2,
  },
  feedSectionHeading: {
    paddingTop: 18,
    paddingBottom: 4,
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
    gap: 10,
    marginTop: 2,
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8.5,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    padding: 0,
  },
  togglePill: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
