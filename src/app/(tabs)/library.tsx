import React, { useMemo, useState } from 'react';
import {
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
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Lock,
  Search,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { ArticleCard } from '@/components/feed/ArticleCard';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { triggerTapHaptic } from '@/utils/haptics';
import { FONTS } from '@/theme/tokens';

export default function LibraryScreen() {
  const { documents, collections, syntheses, theme } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const twoColGrid = width >= 620;

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [lifeExpanded, setLifeExpanded] = useState(false);

  const studyCollections = useMemo(
    () => collections.filter((c) => c.group === 'study'),
    [collections]
  );
  const lifeCollections = useMemo(
    () => collections.filter((c) => c.group === 'life'),
    [collections]
  );

  const synthCount = useMemo(
    () => studyCollections.filter((c) => !!syntheses[c.id]).length,
    [studyCollections, syntheses]
  );

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.subtitle.toLowerCase().includes(q) ||
        d.topic.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [documents, query]);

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
          {/* L1 极简报头（与今日轻读保持一致的 Substack 克制秩序） */}
          <View style={styles.mastheadRow}>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.mastheadTitle,
                  { color: theme.text, fontFamily: FONTS.serif },
                ]}
              >
                知识体系
              </Text>
              <Text style={[styles.mastheadMeta, { color: theme.textMuted }]}>
                {studyCollections.length} 个学习板块 · {synthCount} 个已沉淀演进脉络
              </Text>
            </View>

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                if (searchOpen && !query) {
                  setSearchOpen(false);
                } else if (searchOpen) {
                  setQuery('');
                  setSearchOpen(false);
                } else {
                  setSearchOpen(true);
                }
              }}
              style={[
                styles.iconCircleBtn,
                {
                  backgroundColor: searchOpen ? theme.accentSoft : theme.surface,
                  borderColor: searchOpen ? theme.accent : theme.border,
                },
              ]}
              hitSlop={6}
            >
              {searchOpen ? (
                <X size={16} color={theme.accent} />
              ) : (
                <Search size={16} color={theme.textSecondary} />
              )}
            </Pressable>
          </View>

          {/* L2 按需展开的搜索栏：默认隐匿不抢首屏空间 */}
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
                placeholder="搜概念、方法脉络或收藏（Flow-GRPO、OPD、MCP…）"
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

          {query.trim() ? (
            <View style={styles.searchList}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                匹配文章 · {searchResults.length}
              </Text>
              {searchResults.length === 0 ? (
                <View style={[styles.emptyBox, { borderColor: theme.border }]}>
                  <Text style={{ color: theme.textSecondary, fontSize: 13.5 }}>
                    未找到匹配「{query}」的收录文章
                  </Text>
                </View>
              ) : (
                searchResults.map((doc) => (
                  <ArticleCard
                    key={doc.id}
                    doc={doc}
                    theme={theme}
                    editorial
                    onPress={() =>
                      router.push({ pathname: '/read/[id]', params: { id: doc.id } })
                    }
                  />
                ))
              )}
            </View>
          ) : (
            <>
              {/* 精装书脊式专辑矩阵：去掉内部多层灰框嵌套，只留核心层级 */}
              <View
                style={[
                  styles.albumGrid,
                  twoColGrid && styles.albumGridTwoCol,
                ]}
              >
                {studyCollections.map((col) => {
                  const colDocs = documents.filter((d) => d.collectionId === col.id);
                  const synth = syntheses[col.id];
                  return (
                    <View
                      key={col.id}
                      style={twoColGrid ? styles.albumCellHalf : styles.albumCellFull}
                    >
                      <SpringPressable
                        haptic
                        scaleTo={0.986}
                        onPress={() =>
                          router.push({
                            pathname: '/collection/[id]',
                            params: { id: col.id },
                          })
                        }
                        style={[
                          styles.albumCard,
                          {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        {/* 左侧主题色精装书脊条 */}
                        <View
                          style={[
                            styles.spineBar,
                            { backgroundColor: col.accentHex },
                          ]}
                        />

                        <View style={styles.albumBody}>
                          <View style={styles.albumTop}>
                            <View style={styles.albumTitleRow}>
                              <Text
                                style={[
                                  styles.albumTitle,
                                  { color: theme.text, fontFamily: FONTS.serif },
                                ]}
                                numberOfLines={1}
                              >
                                {col.name}
                              </Text>
                              {col.locked && (
                                <Lock size={12} color={theme.textMuted} />
                              )}
                            </View>

                            {synth ? (
                              <View
                                style={[
                                  styles.synthDotPill,
                                  { backgroundColor: theme.accentSoft },
                                ]}
                              >
                                <Sparkles size={10.5} color={theme.accent} />
                                <Text
                                  style={[
                                    styles.synthDotText,
                                    { color: theme.accentText },
                                  ]}
                                >
                                  {synth.version}
                                </Text>
                              </View>
                            ) : (
                              <ArrowRight size={14} color={theme.textMuted} />
                            )}
                          </View>

                          <Text
                            style={[styles.albumDesc, { color: theme.textSecondary }]}
                            numberOfLines={2}
                          >
                            {col.description}
                          </Text>

                          <Text style={[styles.albumFoot, { color: theme.textMuted }]}>
                            存量 {col.xhsCountHint} · 已精排 {colDocs.length} 篇
                            {synth?.architectureFigureKey ? ' · 含架构图' : ''}
                          </Text>
                        </View>
                      </SpringPressable>
                    </View>
                  );
                })}
              </View>

              {/* 生活与灵感专辑：默认折叠收敛为一行轻条 */}
              <View
                style={[
                  styles.lifeBox,
                  { borderTopColor: theme.borderSubtle },
                ]}
              >
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setLifeExpanded((v) => !v);
                  }}
                  style={styles.lifeHeader}
                >
                  <Text style={[styles.lifeTitle, { color: theme.textMuted }]}>
                    生活轻灵感专辑（eat · 美好地）
                  </Text>
                  {lifeExpanded ? (
                    <ChevronUp size={16} color={theme.textMuted} />
                  ) : (
                    <ChevronDown size={16} color={theme.textMuted} />
                  )}
                </Pressable>

                {lifeExpanded && (
                  <View style={styles.lifeList}>
                    {lifeCollections.map((col) => (
                      <Pressable
                        key={col.id}
                        onPress={() => {
                          triggerTapHaptic();
                          router.push({
                            pathname: '/collection/[id]',
                            params: { id: col.id },
                          });
                        }}
                        style={[
                          styles.lifeItem,
                          {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={styles.albumTitleRow}>
                            <Text
                              style={[
                                styles.lifeItemName,
                                { color: theme.text, fontFamily: FONTS.serif },
                              ]}
                            >
                              {col.name}
                            </Text>
                            {col.locked && (
                              <Lock size={11.5} color={theme.textMuted} />
                            )}
                            <Text style={{ fontSize: 12, color: theme.textMuted }}>
                              · {col.xhsCountHint} 篇
                            </Text>
                          </View>
                          <Text
                            style={{ fontSize: 12.5, color: theme.textSecondary }}
                            numberOfLines={1}
                          >
                            {col.description}
                          </Text>
                        </View>
                        <ArrowRight size={14} color={theme.textMuted} />
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </View>
      </ScrollView>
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
    paddingBottom: 40,
    alignItems: 'center',
  },
  desktopScrollContent: {
    paddingHorizontal: 36,
    paddingTop: 28,
    paddingBottom: 64,
  },
  column: {
    width: '100%',
    maxWidth: 780,
    gap: 14,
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
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  albumGrid: {
    gap: 12,
  },
  albumGridTwoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  albumCellFull: {
    width: '100%',
  },
  albumCellHalf: {
    width: '48.8%',
  },
  albumCard: {
    width: '100%',
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 15,
    overflow: 'hidden',
    shadowColor: '#181410',
    shadowOpacity: 0.04,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 1,
  },
  spineBar: {
    width: 3.5,
  },
  albumBody: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 8,
  },
  albumTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  albumTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  albumTitle: {
    fontSize: 17.5,
    fontWeight: '700',
  },
  synthDotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 99,
  },
  synthDotText: {
    fontSize: 11,
    fontWeight: '600',
  },
  albumDesc: {
    fontSize: 13,
    lineHeight: 19,
  },
  albumFoot: {
    fontSize: 11.5,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  lifeBox: {
    borderTopWidth: 1,
    paddingTop: 14,
    marginTop: 6,
    gap: 10,
  },
  lifeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  lifeTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  lifeList: {
    gap: 8,
  },
  lifeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  lifeItemName: {
    fontSize: 15,
    fontWeight: '700',
  },
  searchList: {
    gap: 10,
  },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 26,
    alignItems: 'center',
  },
});
