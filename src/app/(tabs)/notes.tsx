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
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { triggerTapHaptic } from '@/utils/haptics';
import { FONTS, SOURCE_META } from '@/theme/tokens';

type NoteFilter = 'all' | 'note' | 'ai';

const NOTE_TABS: Array<{ id: NoteFilter; label: string }> = [
  { id: 'all', label: '全部沉淀' },
  { id: 'note', label: '个人批注' },
  { id: 'ai', label: 'Claude 伴读' },
];

export default function NotesScreen() {
  const { notes, deleteNote, theme } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const [filter, setFilter] = useState<NoteFilter>('all');
  const [expandedAi, setExpandedAi] = useState<Record<string, boolean>>({});

  const visibleNotes = useMemo(() => {
    if (filter === 'all') return notes;
    if (filter === 'note') return notes.filter((n) => !!n.note);
    return notes.filter((n) => !!n.aiAnswer);
  }, [notes, filter]);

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
          {/* 统一极简报头 */}
          <View>
            <Text
              style={[
                styles.mastheadTitle,
                { color: theme.text, fontFamily: FONTS.serif },
              ]}
            >
              高亮与笔记
            </Text>
            <Text style={[styles.mastheadMeta, { color: theme.textMuted }]}>
              已沉淀 {notes.length} 条金句、个人批注与伴读回答
            </Text>
          </View>

          {/* X / Substack 风格下划线视角切换 */}
          <View style={[styles.tabBar, { borderBottomColor: theme.borderSubtle }]}>
            {NOTE_TABS.map((t) => {
              const active = filter === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    triggerTapHaptic();
                    setFilter(t.id);
                  }}
                  style={styles.tabItem}
                >
                  <Text
                    style={[
                      styles.tabText,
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
                      styles.tabIndicator,
                      { backgroundColor: active ? theme.accent : 'transparent' },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>

          {visibleNotes.length === 0 ? (
            <View style={[styles.emptyCard, { borderColor: theme.border }]}>
              <Text
                style={[
                  styles.emptyTitle,
                  { color: theme.text, fontFamily: FONTS.serif },
                ]}
              >
                {notes.length === 0 ? '还没有划下第一条高亮' : '该分类下暂无记录'}
              </Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                阅读任意文章时轻点段落，即可暖黄高亮、写批注或向 Claude 伴读追问。
              </Text>
            </View>
          ) : (
            <View style={isDesktop ? styles.list : styles.editorialList}>
              {visibleNotes.map((item) => {
                const sourceMeta = SOURCE_META[item.source];
                const isAiOpen = !!expandedAi[item.id];
                return (
                  <View
                    key={item.id}
                    style={[
                      isDesktop ? styles.noteCard : styles.editorialNoteRow,
                      isDesktop
                        ? {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                          }
                        : {
                            borderBottomColor: theme.borderSubtle,
                          },
                    ]}
                  >
                    {/* 顶部来源溯源行（先看出处，再看摘录与思考） */}
                    <View style={styles.noteHeader}>
                      <Pressable
                        onPress={() => {
                          triggerTapHaptic();
                          router.push({
                            pathname: '/read/[id]',
                            params: { id: item.docId, blockId: item.blockId },
                          });
                        }}
                        style={styles.sourceJump}
                      >
                        <Text
                          style={[styles.sourceText, { color: theme.textMuted }]}
                          numberOfLines={1}
                        >
                          {sourceMeta.short} · {item.docTitle}
                        </Text>
                        <ArrowUpRight size={13} color={theme.accent} />
                      </Pressable>
                      <View style={styles.headerRight}>
                        <Text style={[styles.timeText, { color: theme.textMuted }]}>
                          {item.createdAt}
                        </Text>
                        <Pressable
                          onPress={() => {
                            triggerTapHaptic();
                            deleteNote(item.id);
                          }}
                          hitSlop={8}
                        >
                          <Trash2 size={13.5} color={theme.textMuted} />
                        </Pressable>
                      </View>
                    </View>

                    {/* 原文高亮金句 */}
                    <View
                      style={[
                        styles.excerptWrap,
                        {
                          backgroundColor: theme.highlightBg,
                          borderLeftColor: theme.highlightBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.excerptText,
                          { color: theme.text, fontFamily: FONTS.serif },
                        ]}
                      >
                        “{item.excerpt}”
                      </Text>
                    </View>

                    {/* 个人批注 */}
                    {!!item.note && (
                      <Text style={[styles.commentBody, { color: theme.text }]}>
                        {item.note}
                      </Text>
                    )}

                    {/* Claude 伴读回答：默认 3 行收敛，轻点展开全文 */}
                    {!!item.aiAnswer && (
                      <Pressable
                        onPress={() => {
                          triggerTapHaptic();
                          setExpandedAi((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }));
                        }}
                        style={[
                          styles.aiBox,
                          { backgroundColor: theme.surfaceMuted },
                        ]}
                      >
                        <View style={styles.aiHead}>
                          <View style={styles.aiHeadLeft}>
                            <Sparkles size={12.5} color={theme.accent} />
                            <Text style={[styles.aiTag, { color: theme.accentText }]}>
                              Claude 伴读
                            </Text>
                          </View>
                          {isAiOpen ? (
                            <ChevronUp size={14} color={theme.textMuted} />
                          ) : (
                            <ChevronDown size={14} color={theme.textMuted} />
                          )}
                        </View>
                        <Text
                          style={[styles.aiBody, { color: theme.textSecondary }]}
                          numberOfLines={isAiOpen ? undefined : 3}
                        >
                          {item.aiAnswer}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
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
    gap: 14,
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
  tabBar: {
    flexDirection: 'row',
    gap: 22,
    borderBottomWidth: 1,
  },
  tabItem: {
    paddingTop: 4,
    paddingBottom: 10,
    position: 'relative',
  },
  tabText: {
    fontSize: 14.5,
  },
  tabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 2,
    borderRadius: 99,
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 15,
    padding: 30,
    alignItems: 'center',
    gap: 7,
    marginTop: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  list: {
    gap: 14,
    marginTop: 4,
  },
  editorialList: {
    gap: 0,
  },
  noteCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 15,
    padding: 18,
    gap: 11,
    shadowColor: '#181410',
    shadowOpacity: 0.038,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 1,
  },
  editorialNoteRow: {
    borderBottomWidth: 1,
    paddingVertical: 18,
    paddingHorizontal: 2,
    gap: 10,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sourceJump: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sourceText: {
    fontSize: 12,
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  timeText: {
    fontSize: 11.5,
  },
  excerptWrap: {
    borderLeftWidth: 3,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
  },
  excerptText: {
    fontSize: 15,
    lineHeight: 24,
  },
  commentBody: {
    fontSize: 14,
    lineHeight: 22,
  },
  aiBox: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 5,
  },
  aiHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aiHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  aiTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  aiBody: {
    fontSize: 13.5,
    lineHeight: 21,
  },
});
