import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FolderOpen,
  Languages,
  List,
  MoreHorizontal,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { BilingualMode } from '@/domain/types';
import type { KnowledgeDocument } from '@/domain/types';
import { BlockRenderer } from '@/components/blocks/BlockRenderer';
import { Wordmark } from '@/components/ui/EditorialRules';
import { TypographySheet } from '@/components/reader/TypographySheet';
import { AiCompanionPanel } from '@/components/reader/AiCompanionPanel';
import { DraggableSheet } from '@/components/ui/DraggableSheet';
import { GlassSurface, RollingNumber } from '@/components/ui/MotionPrimitives';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { DURATION, EASE } from '@/theme/motion';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';
import { FONTS, SOURCE_META } from '@/theme/tokens';

interface TocItem {
  id: string;
  label: string;
  level: number;
}

// 顶栏/快捷键/Dock 直接打开伴读时，用真实正文段落作上下文，
// 避免把 heading 型 tldr（常常就是标题）当成摘录交给 AI。
function getBlockText(b: KnowledgeDocument['blocks'][number]): string {
  if ('text' in b && typeof b.text === 'string') return b.text;
  if ('zh' in b && typeof b.zh === 'string') return b.zh;
  if ('en' in b && typeof b.en === 'string') return b.en;
  return '';
}

function getFallbackExcerpt(doc?: KnowledgeDocument): string {
  if (!doc) return '';
  const body = doc.blocks.find((b) => {
    return (
      (b.type === 'paragraph' ||
        b.type === 'thread_step' ||
        b.type === 'bilingual' ||
        b.type === 'quote') &&
      getBlockText(b).length >= 30
    );
  });
  const bodyText = body ? getBlockText(body) : '';
  const tldr = (doc.tldr || []).find(
    (line) => line && line !== doc.title && line.length >= 24
  );
  return bodyText || tldr || doc.subtitle || doc.title;
}

export default function ReaderScreen() {
  const { id, blockId: targetBlockParam } = useLocalSearchParams<{
    id?: string | string[];
    blockId?: string | string[];
  }>();
  const resolvedId = Array.isArray(id) ? id[0] : id;
  const targetBlockId = Array.isArray(targetBlockParam)
    ? targetBlockParam[0]
    : targetBlockParam;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const {
    documents,
    collections,
    getDocumentById,
    theme,
    prefs,
    setBilingualMode,
    updateProgress,
    toggleDigested,
    deleteDocument,
    updateDocumentCollection,
    ocrDocumentImages,
    translateDocument,
    toggleHighlight,
    saveAnnotation,
    isBlockHighlighted,
    getNotesForBlock,
  } = useApp();

  const doc = getDocumentById(resolvedId ?? '') ?? documents[0];
  const [scrollPct, setScrollPct] = useState(doc?.progress ?? 0);
  const [pastMasthead, setPastMasthead] = useState(false);
  // 读前 30 秒速览默认折叠，不抢正文第一屏呼吸感
  const [tldrOpen, setTldrOpen] = useState(false);
  const [typoOpen, setTypoOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateStatus, setTranslateStatus] = useState<string | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [aiTarget, setAiTarget] = useState<{
    visible: boolean;
    blockId: string;
    excerpt: string;
  }>({ visible: false, blockId: '', excerpt: '' });

  // 章节目录与笔记回跳精准滚动定位坐标
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const blocksOriginYRef = useRef(0);
  const blockPositionsRef = useRef<Record<string, number>>({});
  const jumpedTargetRef = useRef<string | null>(null);

  const tryScrollToTargetBlock = (bid: string) => {
    const localY = blockPositionsRef.current[bid];
    if (typeof localY !== 'number') return false;
    const targetY = Math.max(0, blocksOriginYRef.current + localY - 32);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    setFocusedBlockId(bid);
    setTimeout(() => {
      setFocusedBlockId((curr) => (curr === bid ? null : curr));
    }, 3200);
    return true;
  };

  useEffect(() => {
    if (!targetBlockId) return;
    jumpedTargetRef.current = null;
    const timer = setTimeout(() => {
      if (jumpedTargetRef.current !== targetBlockId) {
        if (tryScrollToTargetBlock(targetBlockId)) {
          jumpedTargetRef.current = targetBlockId;
        }
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [targetBlockId, doc?.id]);

  // 桌面 Web 专业阅读快捷键（t: 目录 / a: 排版 / c: Claude 伴读 / Esc: 收起浮层）
  useEffect(() => {
    if (Platform.OS !== 'web' || !isDesktop || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        target?.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setTypoOpen(false);
        setTocOpen(false);
        setMoreOpen(false);
        setAiTarget((prev) => ({ ...prev, visible: false }));
      } else if (key === 't' && doc) {
        e.preventDefault();
        setTocOpen((v) => !v);
      } else if (key === 'a') {
        e.preventDefault();
        setTypoOpen((v) => !v);
      } else if (key === 'c' && doc) {
        e.preventDefault();
        setAiTarget((prev) => ({
          visible: !prev.visible,
          blockId: prev.blockId || doc.blocks[0]?.id || 'doc',
          excerpt: prev.excerpt || getFallbackExcerpt(doc),
        }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDesktop, doc]);

  // Substack 沉浸阅读：下滑收起顶栏与底部悬浮 Dock，上滑平滑回弹（液态缓动）
  const lastScrollY = useRef(0);
  const chromeVisibleRef = useRef(true);
  const [chromeAnim] = useState(() => new Animated.Value(1));
  const [progressAnim] = useState(() => new Animated.Value(Math.max(3, doc?.progress ?? 0)));

  useEffect(() => {
    progressAnim.setValue(Math.max(3, doc?.progress ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id]);

  const setChromeVisible = (show: boolean) => {
    if (chromeVisibleRef.current === show) return;
    chromeVisibleRef.current = show;
    Animated.timing(chromeAnim, {
      toValue: show ? 1 : 0,
      duration: DURATION.fast,
      easing: EASE.liquid,
      useNativeDriver: false,
    }).start();
  };

  const tocItems = useMemo<TocItem[]>(() => {
    if (!doc) return [];
    const items: TocItem[] = [];
    doc.blocks.forEach((b) => {
      if (b.type === 'heading') {
        items.push({ id: b.id, label: b.text, level: b.level });
      } else if (b.type === 'thread_step') {
        const snippet = b.text.length > 34 ? `${b.text.slice(0, 34)}…` : b.text;
        items.push({ id: b.id, label: `${b.index}/${b.total} · ${snippet}`, level: 3 });
      }
    });
    return items;
  }, [doc]);

  const nextDoc = useMemo(() => {
    const idx = documents.findIndex((d) => d.id === doc?.id);
    if (idx === -1 || documents.length <= 1) return null;
    return documents[(idx + 1) % documents.length];
  }, [documents, doc?.id]);

  if (!doc) return null;

  const sourceMeta = SOURCE_META[doc.source];
  const bodyFontFamily = prefs.fontStyle === 'serif' ? FONTS.serif : FONTS.sans;
  const useWideReadingColumn =
    isDesktop && doc.hasBilingual && prefs.bilingualMode === 'split';

  const bilingualOptions: { id: BilingualMode; label: string }[] = isDesktop
    ? [
        { id: 'bilingual', label: '逐段对照' },
        { id: 'split', label: '左右分栏' },
        { id: 'zh', label: '仅中文' },
        { id: 'en', label: '仅英文' },
      ]
    : [
        { id: 'bilingual', label: '中英对照' },
        { id: 'zh', label: '仅中文' },
        { id: 'en', label: '仅英文' },
      ];

  const cycleBilingualMode = () => {
    triggerTapHaptic();
    const idx = bilingualOptions.findIndex((o) => o.id === prefs.bilingualMode);
    const next = bilingualOptions[(idx + 1) % bilingualOptions.length];
    if (next) setBilingualMode(next.id);
  };

  const currentBilingualLabel =
    bilingualOptions.find((o) => o.id === prefs.bilingualMode)?.label ?? '双语';

  const jumpToBlock = (blockId: string) => {
    triggerTapHaptic();
    setTocOpen(false);
    const localY = blockPositionsRef.current[blockId];
    if (typeof localY === 'number') {
      const targetY = Math.max(0, blocksOriginYRef.current + localY - 18);
      scrollRef.current?.scrollTo({ y: targetY, animated: true });
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const y = contentOffset.y;
    const dy = y - lastScrollY.current;
    lastScrollY.current = y;

    const shouldShowHeaderTitle = y > 110;
    if (shouldShowHeaderTitle !== pastMasthead) {
      setPastMasthead(shouldShowHeaderTitle);
    }

    if (!isDesktop) {
      if (y < 40) {
        setChromeVisible(true);
      } else if (dy > 14 && y > 72) {
        setChromeVisible(false);
      } else if (dy < -12) {
        setChromeVisible(true);
      }
    }

    const scrollable = Math.max(1, contentSize.height - layoutMeasurement.height);
    const pct = Math.max(0, Math.min(100, (y / scrollable) * 100));
    setScrollPct(pct);
    Animated.timing(progressAnim, {
      toValue: Math.max(3, pct),
      duration: 110,
      easing: EASE.snappy,
      useNativeDriver: false,
    }).start();
    if (pct > doc.progress + 6 || pct >= 94) {
      updateProgress(doc.id, pct);
    }
  };

  return (
    <SafeAreaView
      edges={isDesktop ? [] : ['top']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      {/* 顶层工作区：PC 端左侧为中央文章栏（含专属进度条+顶栏），右侧为贯通的 Claude 伴读栏 */}
      <View style={styles.workspaceRow}>
        <View style={styles.articlePane}>
          {/* 顶部极细阅读进度丝线（仅归属文章阅读区，不跨越右侧伴读面板） */}
          <View style={[styles.progressTrack, { backgroundColor: theme.borderSubtle }]}>
            <Animated.View
              style={[
                styles.progressBar,
                {
                  backgroundColor: theme.accent,
                  width: progressAnim.interpolate({
                    inputRange: [0, 100],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>

          {/* L1 极净顶栏：仅留返回 + 滚过抬头后淡入短标题 + Aa / 更多 */}
          <Animated.View
            style={[
              styles.topBar,
              {
                backgroundColor: theme.bg,
                borderBottomColor: pastMasthead ? theme.borderSubtle : 'transparent',
                height: isDesktop
                  ? 50
                  : chromeAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, 48],
                    }),
                opacity: isDesktop ? 1 : chromeAnim,
                overflow: 'hidden',
              },
            ]}
          >
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={styles.backBtn}
              hitSlop={8}
            >
              <ArrowLeft size={19} color={theme.text} />
              {isDesktop && !pastMasthead && (
                <Text style={[styles.backText, { color: theme.textSecondary }]}>返回</Text>
              )}
            </Pressable>

            {/* Noon Underscore 顶栏：滚过主标题前展示 FOLIO▁ 字标，滚过后淡入标题 */}
            <View style={styles.topCenter}>
              {pastMasthead ? (
                <Text
                  style={[
                    styles.topScrollTitle,
                    { color: theme.text, fontFamily: FONTS.sans },
                  ]}
                  numberOfLines={1}
                >
                  {doc.title}
                </Text>
              ) : (
                <Wordmark theme={theme} size="sm" />
              )}
            </View>

            <View style={styles.topActions}>
              {isDesktop && doc.hasBilingual && (
                <Pressable
                  onPress={cycleBilingualMode}
                  style={[styles.minimalIconBtn, { backgroundColor: theme.surfaceMuted }]}
                >
                  <Languages size={14} color={theme.accent} />
                  <Text style={[styles.minimalBtnText, { color: theme.textSecondary }]}>
                    {currentBilingualLabel}
                  </Text>
                </Pressable>
              )}

              {isDesktop && tocItems.length > 0 && (
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setTocOpen(true);
                  }}
                  style={styles.bareIconBtn}
                  hitSlop={8}
                >
                  <List size={17} color={theme.text} />
                </Pressable>
              )}

              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  setTypoOpen(true);
                }}
                style={styles.bareIconBtn}
                hitSlop={8}
              >
                <Type size={17} color={theme.text} />
              </Pressable>

              {isDesktop && (
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setAiTarget((prev) => ({
                      visible: !prev.visible,
                      blockId: prev.blockId || doc.blocks[0]?.id || 'doc',
                      excerpt: prev.excerpt || getFallbackExcerpt(doc),
                    }));
                  }}
                  style={[
                    styles.minimalIconBtn,
                    {
                      backgroundColor: aiTarget.visible ? theme.accent : theme.accentSoft,
                    },
                  ]}
                >
                  <Sparkles
                    size={13.5}
                    color={aiTarget.visible ? '#FFFFFF' : theme.accent}
                  />
                  <Text
                    style={[
                      styles.minimalBtnText,
                      {
                        color: aiTarget.visible ? '#FFFFFF' : theme.accentText,
                        fontWeight: '600',
                      },
                    ]}
                  >
                    伴读
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  setMoreOpen(true);
                }}
                style={styles.bareIconBtn}
                hitSlop={8}
              >
                <MoreHorizontal size={19} color={theme.text} />
              </Pressable>
            </View>
          </Animated.View>

          <ScrollView
            ref={scrollRef}
            style={styles.articleScroll}
            showsVerticalScrollIndicator={false}
            onScroll={handleScroll}
            scrollEventThrottle={100}
            contentContainerStyle={[
              styles.articleContent,
              isDesktop && styles.desktopArticleContent,
            ]}
          >
            <View
              style={[
                styles.articleColumn,
                useWideReadingColumn && { maxWidth: 920 },
              ]}
            >
              {/* Substack 杂志级报头 */}
              <View style={styles.masthead}>
                <View style={styles.sourceRow}>
                  <View
                    style={[styles.sourceDot, { backgroundColor: sourceMeta.tint }]}
                  />
                  <Text
                    style={[
                      styles.sourceBadgeText,
                      { color: theme.isDark ? theme.textSecondary : sourceMeta.tint },
                    ]}
                  >
                    {doc.sourceAccountLabel}
                  </Text>
                  {!doc.sourceAccountLabel.includes(doc.topic) && (
                    <Text style={[styles.topicPill, { color: theme.textMuted }]}>
                      · {doc.topic}
                    </Text>
                  )}
                </View>

              <Text
                style={[
                  styles.title,
                  { color: theme.text, fontFamily: FONTS.serif },
                ]}
              >
                {doc.title}
              </Text>

              {!!doc.subtitle && (
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  {doc.subtitle}
                </Text>
              )}

              <View
                style={[
                  styles.bylineRow,
                  {
                    borderTopColor: theme.borderSubtle,
                    borderBottomColor: theme.borderSubtle,
                  },
                ]}
              >
                <View style={styles.bylineLeft}>
                  <Text style={[styles.authorName, { color: theme.text }]}>
                    {doc.author}
                  </Text>
                  <Text style={[styles.bylineMeta, { color: theme.textMuted }]}>
                    {doc.authorHandle} · {doc.savedAt}
                  </Text>
                </View>
                <View style={styles.readTimeBadge}>
                  <Clock size={12.5} color={theme.textMuted} />
                  <Text style={[styles.bylineMeta, { color: theme.textMuted }]}>
                    {doc.readingMinutes} 分钟
                  </Text>
                </View>
              </View>
            </View>

            {/* Noon Underscore 招牌 GIST 盒：骨色直角底 + 左侧 4px 电光蓝竖条 + 方形墨黑圆点 */}
            {doc.tldr.length > 0 && (
              <View
                style={[
                  styles.tldrDisclosure,
                  {
                    backgroundColor: theme.surfaceMuted,
                    borderLeftColor: theme.accent,
                  },
                ]}
              >
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setTldrOpen((v) => !v);
                  }}
                  style={styles.tldrHeader}
                >
                  <View style={styles.tldrHeadLeft}>
                    <Text style={[styles.tldrKicker, { color: theme.accentText }]}>
                      核心速览
                    </Text>
                    <Text style={[styles.tldrTitle, { color: theme.text }]}>
                      {tldrOpen
                        ? `${doc.tldr.length} 条要点`
                        : `展开 ${doc.tldr.length} 条要点`}
                    </Text>
                  </View>
                  {tldrOpen ? (
                    <ChevronUp size={15} color={theme.text} />
                  ) : (
                    <ChevronDown size={15} color={theme.text} />
                  )}
                </Pressable>

                {tldrOpen && (
                  <View style={styles.tldrBody}>
                    {doc.tldr.map((point, idx) => (
                      <View key={idx} style={styles.tldrItem}>
                        <View
                          style={[styles.tldrSquare, { backgroundColor: theme.text }]}
                        />
                        <Text style={[styles.tldrText, { color: theme.textSecondary }]}>
                          {point}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* 正文核心块容器（记录相对偏移以支持 TOC 精准平滑跳转） */}
            <View
              onLayout={(e) => {
                blocksOriginYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <BlockRenderer
                docId={doc.id}
                blocks={doc.blocks}
                theme={theme}
                fontFamily={bodyFontFamily}
                fontSize={prefs.fontSize}
                lineHeightScale={prefs.lineHeightScale}
                bilingualMode={prefs.bilingualMode}
                isWide={isDesktop}
                isBlockHighlighted={isBlockHighlighted}
                getNotesForBlock={getNotesForBlock}
                focusedBlockId={focusedBlockId}
                onBlockLayout={(blockId, y) => {
                  blockPositionsRef.current[blockId] = y;
                  if (
                    targetBlockId &&
                    blockId === targetBlockId &&
                    jumpedTargetRef.current !== targetBlockId
                  ) {
                    jumpedTargetRef.current = targetBlockId;
                    setTimeout(() => tryScrollToTargetBlock(targetBlockId), 60);
                  }
                }}
                onToggleHighlight={(blockId, excerpt) =>
                  toggleHighlight({ docId: doc.id, blockId, excerpt })
                }
                onSaveNote={(blockId, excerpt, note) =>
                  saveAnnotation({ docId: doc.id, blockId, excerpt, note })
                }
                onAskAi={(blockId, excerpt) =>
                  setAiTarget({ visible: true, blockId, excerpt })
                }
              />
            </View>

            {/* 文末收束仪式卡片 */}
            <View
              style={[
                styles.endCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Pressable
                onPress={() => {
                  triggerSuccessHaptic();
                  toggleDigested(doc.id);
                }}
                style={[
                  styles.digestBtn,
                  {
                    backgroundColor:
                      doc.status === 'digested' ? theme.successSoft : theme.accent,
                  },
                ]}
              >
                <CheckCircle2
                  size={17}
                  color={doc.status === 'digested' ? theme.success : '#FFFFFF'}
                />
                <Text
                  style={{
                    fontSize: 14.5,
                    fontWeight: '600',
                    color: doc.status === 'digested' ? theme.success : '#FFFFFF',
                  }}
                >
                  {doc.status === 'digested'
                    ? '已深度消化这篇知识（点击取消）'
                    : '读完了，标记为「已消化」'}
                </Text>
              </Pressable>

              {nextDoc && (
                <Pressable
                  onPress={() => {
                    triggerSuccessHaptic();
                    if (doc.status !== 'digested') {
                      toggleDigested(doc.id);
                    }
                    router.replace({
                      pathname: '/read/[id]',
                      params: { id: nextDoc.id },
                    });
                  }}
                  style={[
                    styles.nextDocRow,
                    { borderTopColor: theme.borderSubtle },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.nextKicker, { color: theme.accentText, fontWeight: '700' }]}>
                      {doc.status === 'digested'
                        ? `继续下一篇 · ${nextDoc.readingMinutes} 分钟`
                        : `标为已消化并读下一篇 · ${nextDoc.readingMinutes} 分钟`}
                    </Text>
                    <Text
                      style={[
                        styles.nextTitle,
                        { color: theme.text, fontFamily: FONTS.sans, fontWeight: '700' },
                      ]}
                      numberOfLines={1}
                    >
                      {nextDoc.title}
                    </Text>
                  </View>
                  <ArrowRight size={17} color={theme.accent} />
                </Pressable>
              )}
            </View>
            </View>
          </ScrollView>
        </View>

        {/* PC 端右侧伴读栏 / 移动端底部跟手伴读抽屉 */}
        <AiCompanionPanel
          visible={aiTarget.visible}
          isDesktop={isDesktop}
          docId={doc.id}
          docTitle={doc.title}
          blockId={aiTarget.blockId}
          excerpt={aiTarget.excerpt}
          onClose={() => setAiTarget((prev) => ({ ...prev, visible: false }))}
        />
      </View>

      {/* Substack × Claude 悬浮底部 Reading Dock（移动端单手拇指高频操作，下滑淡隐） */}
      {!isDesktop && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.dockWrap,
            {
              opacity: chromeAnim,
              transform: [
                {
                  translateY: chromeAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [28, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <GlassSurface
            isDark={theme.isDark}
            surfaceColor={theme.surface}
            borderColor={theme.border}
            style={styles.dockPill}
          >
            {tocItems.length > 0 && (
              <Pressable
                onPress={() => {
                  triggerTapHaptic();
                  setTocOpen(true);
                }}
                style={styles.dockItem}
              >
                <List size={16} color={theme.textSecondary} />
                <Text style={[styles.dockLabel, { color: theme.textSecondary }]}>
                  目录
                </Text>
              </Pressable>
            )}

            {doc.hasBilingual && (
              <Pressable onPress={cycleBilingualMode} style={styles.dockItem}>
                <Languages size={16} color={theme.accent} />
                <Text style={[styles.dockLabel, { color: theme.accentText }]}>
                  {currentBilingualLabel}
                </Text>
              </Pressable>
            )}

            <View
              style={[styles.dockDivider, { backgroundColor: theme.borderSubtle }]}
            />

            <RollingNumber
              value={Math.round(scrollPct)}
              suffix="%"
              style={[styles.dockPct, { color: theme.textMuted }]}
              digitHeight={17}
            />

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                setAiTarget((prev) => ({
                  visible: true,
                  blockId: prev.blockId || doc.blocks[0]?.id || 'doc',
                  excerpt: prev.excerpt || getFallbackExcerpt(doc),
                }));
              }}
              style={[styles.dockAiBtn, { backgroundColor: theme.accent }]}
            >
              <Sparkles size={14} color="#FFFFFF" />
              <Text style={styles.dockAiText}>问 Claude</Text>
            </Pressable>
          </GlassSurface>
        </Animated.View>
      )}

      {/* L3 章节目录抽屉（TOC） */}
      <DraggableSheet
        visible={tocOpen}
        onClose={() => setTocOpen(false)}
        theme={theme}
        heightRatio={0.62}
      >
        <View style={styles.sheetWrap}>
          <Text style={[styles.sheetKicker, { color: theme.accent }]}>
            OUTLINE · 章节目录
          </Text>
          <Text
            style={[styles.sheetTitle, { color: theme.text, fontFamily: FONTS.serif }]}
            numberOfLines={2}
          >
            {doc.title}
          </Text>
          <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 12 }}>
            {tocItems.length === 0 ? (
              <Text style={[styles.emptyToc, { color: theme.textMuted }]}>
                本文为短篇连贯随笔，暂无分节标题。
              </Text>
            ) : (
              tocItems.map((item, i) => (
                <Pressable
                  key={item.id}
                  onPress={() => jumpToBlock(item.id)}
                  style={({ pressed }) => [
                    styles.tocRow,
                    {
                      borderBottomColor: theme.borderSubtle,
                      paddingLeft: item.level === 3 ? 16 : 4,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.tocNum, { color: theme.textMuted }]}>
                    {String(i + 1).padStart(2, '0')}
                  </Text>
                  <Text
                    style={[
                      styles.tocText,
                      {
                        color: theme.text,
                        fontWeight: item.level === 2 ? '600' : '400',
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </DraggableSheet>

      {/* L3 更多阅读动作抽屉（收束低频选项，彻底清空顶栏） */}
      <DraggableSheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        theme={theme}
      >
        <View style={styles.sheetWrap}>
          <Text style={[styles.sheetKicker, { color: theme.accent }]}>
            READING ACTIONS · 阅读选项
          </Text>

          {doc.hasBilingual && (
            <View style={{ gap: 8, marginTop: 8 }}>
              <Text style={[styles.moreSectionLabel, { color: theme.textSecondary }]}>
                双语呈现模式
              </Text>
              <View style={styles.bilingualGrid}>
                {bilingualOptions.map((opt) => {
                  const active = prefs.bilingualMode === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        triggerTapHaptic();
                        setBilingualMode(opt.id);
                      }}
                      style={[
                        styles.bilingualChip,
                        {
                          backgroundColor: active
                            ? theme.accentSoft
                            : theme.surfaceMuted,
                          borderColor: active ? theme.accent : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: active ? '600' : '500',
                          color: active ? theme.accentText : theme.textSecondary,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <View style={{ marginTop: 12 }}>
            {tocItems.length > 0 && (
              <Pressable
                onPress={() => {
                  setMoreOpen(false);
                  setTimeout(() => setTocOpen(true), 120);
                }}
                style={[styles.moreRow, { borderBottomColor: theme.borderSubtle }]}
              >
                <List size={17} color={theme.textSecondary} />
                <Text style={[styles.moreRowText, { color: theme.text }]}>
                  查看章节目录（{tocItems.length} 节）
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                triggerSuccessHaptic();
                toggleDigested(doc.id);
                setMoreOpen(false);
              }}
              style={[styles.moreRow, { borderBottomColor: theme.borderSubtle }]}
            >
              <CheckCircle2
                size={17}
                color={doc.status === 'digested' ? theme.success : theme.textSecondary}
              />
              <Text style={[styles.moreRowText, { color: theme.text }]}>
                {doc.status === 'digested' ? '取消「已消化」标记' : '标记为「已消化」'}
              </Text>
            </Pressable>

            {!doc.hasBilingual && (
              <Pressable
                disabled={translating}
                onPress={async () => {
                  triggerTapHaptic();
                  setTranslating(true);
                  setTranslateStatus(null);
                  try {
                    await translateDocument(doc.id);
                    triggerSuccessHaptic();
                    setTranslateStatus('已生成中英双语对照（可切换左右分栏）');
                    setMoreOpen(false);
                  } catch (err) {
                    setTranslateStatus(err instanceof Error ? err.message : '翻译失败');
                  } finally {
                    setTranslating(false);
                  }
                }}
                style={[styles.moreRow, { borderBottomColor: theme.borderSubtle }]}
              >
                <Languages size={17} color={theme.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.moreRowText, { color: theme.text }]}>
                    {translating ? '正在生成中英双语对照…' : 'AI 生成中英双语对照'}
                  </Text>
                  {!!translateStatus && (
                    <Text style={[styles.moreRowSub, { color: theme.accentText }]}>
                      {translateStatus}
                    </Text>
                  )}
                </View>
              </Pressable>
            )}

            {doc.blocks.some((b) => b.type === 'hero_gallery' || b.type === 'figure') && (
              <Pressable
                disabled={ocrLoading}
                onPress={async () => {
                  triggerTapHaptic();
                  setOcrLoading(true);
                  setOcrStatus(null);
                  try {
                    await ocrDocumentImages(doc.id);
                    triggerSuccessHaptic();
                    setOcrStatus('已识别图片文字并追加到正文末尾');
                    setMoreOpen(false);
                  } catch (err) {
                    setOcrStatus(err instanceof Error ? err.message : '识图失败');
                  } finally {
                    setOcrLoading(false);
                  }
                }}
                style={[styles.moreRow, { borderBottomColor: theme.borderSubtle }]}
              >
                <Sparkles size={17} color={theme.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.moreRowText, { color: theme.text }]}>
                    {ocrLoading ? '正在识别图片中的文字…' : 'AI 识别图片中的文字（转录为可读段落）'}
                  </Text>
                  {!!ocrStatus && (
                    <Text style={[styles.moreRowSub, { color: theme.accentText }]}>
                      {ocrStatus}
                    </Text>
                  )}
                </View>
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                setColPickerOpen((v) => !v);
              }}
              style={[styles.moreRow, { borderBottomColor: theme.borderSubtle }]}
            >
              <FolderOpen size={17} color={theme.textSecondary} />
              <Text style={[styles.moreRowText, { color: theme.text, flex: 1 }]}>
                更换所属专辑
              </Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>{doc.topic}</Text>
            </Pressable>

            {colPickerOpen && (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 6,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: theme.borderSubtle,
                }}
              >
                {collections.map((c) => {
                  const active = c.id === doc.collectionId;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={async () => {
                        triggerSuccessHaptic();
                        await updateDocumentCollection(doc.id, c.id).catch(() => {});
                        setColPickerOpen(false);
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 99,
                        borderWidth: 1,
                        backgroundColor: active ? theme.accentSoft : theme.surfaceMuted,
                        borderColor: active ? theme.accent : theme.border,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: active ? '700' : '500',
                          color: active ? theme.accentText : theme.textSecondary,
                        }}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Pressable
              onPress={() => {
                setMoreOpen(false);
                Linking.openURL(doc.originalUrl).catch(() => {});
              }}
              style={[styles.moreRow, { borderBottomColor: theme.borderSubtle }]}
            >
              <ExternalLink size={17} color={theme.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.moreRowText, { color: theme.text }]}>
                  在浏览器打开原始链接
                </Text>
                <Text
                  style={[styles.moreRowSub, { color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  {doc.originalUrl}
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={async () => {
                if (!confirmDelete) {
                  triggerTapHaptic();
                  setConfirmDelete(true);
                  return;
                }
                triggerSuccessHaptic();
                setMoreOpen(false);
                setConfirmDelete(false);
                await deleteDocument(doc.id).catch(() => {});
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/');
                }
              }}
              style={[styles.moreRow, { borderBottomColor: 'transparent' }]}
            >
              <Trash2 size={17} color={confirmDelete ? theme.accent : theme.textMuted} />
              <Text
                style={[
                  styles.moreRowText,
                  {
                    color: confirmDelete ? theme.accent : theme.textSecondary,
                    fontWeight: confirmDelete ? '700' : '500',
                  },
                ]}
              >
                {confirmDelete ? '再次点击确认删除这篇文章' : '删除这篇文章'}
              </Text>
            </Pressable>
          </View>
        </View>
      </DraggableSheet>

      <TypographySheet visible={typoOpen} onClose={() => setTypoOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  progressBar: {
    height: '100%',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingRight: 8,
  },
  backText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  topCenter: {
    flex: 1,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  topScrollTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bareIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minimalIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  minimalBtnText: {
    fontSize: 12.5,
  },
  workspaceRow: {
    flex: 1,
    flexDirection: 'row',
  },
  articlePane: {
    flex: 1,
    minWidth: 0,
  },
  articleScroll: {
    flex: 1,
  },
  articleContent: {
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 92,
    alignItems: 'center',
  },
  desktopArticleContent: {
    paddingHorizontal: 28,
    paddingTop: 20,
    paddingBottom: 72,
  },
  articleColumn: {
    width: '100%',
    maxWidth: 660,
    gap: 8,
  },
  masthead: {
    gap: 7,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sourceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  sourceDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  sourceBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  topicPill: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 31,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  bylineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
    gap: 10,
  },
  bylineLeft: {
    gap: 2,
    flex: 1,
  },
  authorName: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  bylineMeta: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  readTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tldrDisclosure: {
    borderLeftWidth: 2.5,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 7,
  },
  tldrHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tldrHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tldrKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  tldrTitle: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  tldrBody: {
    gap: 8,
    paddingTop: 2,
  },
  tldrItem: {
    flexDirection: 'row',
    gap: 9,
    alignItems: 'flex-start',
  },
  tldrSquare: {
    width: 5,
    height: 5,
    borderRadius: 0,
    marginTop: 8,
    flexShrink: 0,
  },
  tldrText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
  },
  endCard: {
    marginTop: 22,
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 14,
  },
  digestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  nextDocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    paddingTop: 14,
  },
  nextKicker: {
    fontSize: 11.5,
    marginBottom: 3,
  },
  nextTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  dockWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 18,
    alignItems: 'center',
  },
  dockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 99,
    paddingVertical: 7,
    paddingLeft: 14,
    paddingRight: 7,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  dockItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  dockLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  dockDivider: {
    width: 1,
    height: 16,
  },
  dockPct: {
    fontSize: 12,
    fontWeight: '600',
    minWidth: 32,
    textAlign: 'center',
  },
  dockAiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 99,
  },
  dockAiText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  sheetWrap: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 6,
  },
  sheetKicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 26,
  },
  emptyToc: {
    fontSize: 13.5,
    paddingVertical: 16,
  },
  tocRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  tocNum: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  tocText: {
    flex: 1,
    fontSize: 14.5,
    lineHeight: 21,
  },
  moreSectionLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  bilingualGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  bilingualChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  moreRowText: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  moreRowSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
});
