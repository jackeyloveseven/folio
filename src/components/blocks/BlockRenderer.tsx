import React, { useRef, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Highlighter,
  Maximize2,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react-native';
import {
  BilingualMode,
  ContentBlock,
  FigureKey,
  HighlightNote,
} from '@/domain/types';
import { PaperFigure } from '@/components/illustrations/PaperFigures';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';
import { FONTS, ThemePalette } from '@/theme/tokens';

interface BlockRendererProps {
  docId: string;
  blocks: ContentBlock[];
  theme: ThemePalette;
  fontFamily: string | undefined;
  fontSize: number;
  lineHeightScale: number;
  bilingualMode: BilingualMode;
  isWide: boolean;
  isBlockHighlighted: (docId: string, blockId: string) => boolean;
  getNotesForBlock: (docId: string, blockId: string) => HighlightNote[];
  onToggleHighlight: (blockId: string, excerpt: string) => void;
  onSaveNote: (blockId: string, excerpt: string, note: string) => void;
  onAskAi: (blockId: string, excerpt: string) => void;
  onBlockLayout?: (blockId: string, y: number) => void;
  focusedBlockId?: string | null;
}

interface LightboxSlide {
  figureKey?: FigureKey;
  imageUrl?: string;
  caption: string;
}

export const BlockRenderer: React.FC<BlockRendererProps> = ({
  docId,
  blocks,
  theme,
  fontFamily,
  fontSize,
  lineHeightScale,
  bilingualMode,
  isWide,
  isBlockHighlighted,
  getNotesForBlock,
  onToggleHighlight,
  onSaveNote,
  onAskAi,
  onBlockLayout,
  focusedBlockId,
}) => {
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [annotatingBlockId, setAnnotatingBlockId] = useState<string | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [expandedCallouts, setExpandedCallouts] = useState<Record<string, boolean>>({});
  const [noteDraft, setNoteDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [galleryIndex, setGalleryIndex] = useState<Record<string, number>>({});
  const [galleryWidths, setGalleryWidths] = useState<Record<string, number>>({});
  const galleryRefs = useRef<
    Record<string, React.ComponentRef<typeof ScrollView> | null>
  >({});
  const [lightbox, setLightbox] = useState<{
    slides: LightboxSlide[];
    index: number;
  } | null>(null);

  const { width } = useWindowDimensions();
  const bodyLineHeight = Math.round(fontSize * lineHeightScale);

  const handleCopyCode = (blockId: string, code: string) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    triggerTapHaptic();
    setCopiedId(blockId);
    setTimeout(() => setCopiedId((curr) => (curr === blockId ? null : curr)), 1600);
  };

  const toggleBlockNotes = (blockId: string) => {
    triggerTapHaptic();
    setExpandedNotes((prev) => ({ ...prev, [blockId]: !prev[blockId] }));
  };

  const renderBlockActionBar = (blockId: string, excerpt: string) => {
    const isSelected = selectedBlockId === blockId;
    const isAnnotating = annotatingBlockId === blockId;
    const highlighted = isBlockHighlighted(docId, blockId);
    const blockNotes = getNotesForBlock(docId, blockId).filter(
      (n) => n.note || n.aiAnswer
    );
    const notesOpen = !!expandedNotes[blockId] || focusedBlockId === blockId;
    const hasAiNote = blockNotes.some((n) => !!n.aiAnswer);

    return (
      <>
        {/* L2 上下文浮层：仅在轻触段落时浮现，平时不干扰正文呼吸 */}
        {isSelected && (
          <View
            style={[
              styles.actionBar,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                triggerTapHaptic();
                onToggleHighlight(blockId, excerpt);
                setSelectedBlockId(null);
              }}
              style={[
                styles.actionChip,
                {
                  backgroundColor: highlighted ? theme.highlightBg : theme.surfaceMuted,
                },
              ]}
            >
              <Highlighter size={13.5} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>
                {highlighted ? '取消高亮' : '高亮'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                setAnnotatingBlockId(blockId);
                setNoteDraft('');
              }}
              style={[styles.actionChip, { backgroundColor: theme.surfaceMuted }]}
            >
              <MessageSquarePlus size={13.5} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>批注</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                onAskAi(blockId, excerpt);
                setSelectedBlockId(null);
              }}
              style={[styles.actionChip, { backgroundColor: theme.accentSoft }]}
            >
              <Sparkles size={13.5} color={theme.accent} />
              <Text style={[styles.actionText, { color: theme.accentText, fontWeight: '600' }]}>
                问 Claude
              </Text>
            </Pressable>
          </View>
        )}

        {isAnnotating && (
          <View
            style={[
              styles.noteEditor,
              {
                backgroundColor: theme.surface,
                borderColor: theme.accent,
              },
            ]}
          >
            <TextInput
              value={noteDraft}
              onChangeText={setNoteDraft}
              placeholder="写下读到这一段的思考、反例或待办..."
              placeholderTextColor={theme.textMuted}
              multiline
              style={[styles.noteInput, { color: theme.text }]}
              autoFocus
            />
            <View style={styles.noteEditorFooter}>
              <Pressable
                onPress={() => setAnnotatingBlockId(null)}
                style={styles.cancelBtn}
              >
                <Text style={{ color: theme.textMuted, fontSize: 13 }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (noteDraft.trim()) {
                    triggerSuccessHaptic();
                    onSaveNote(blockId, excerpt, noteDraft.trim());
                    setExpandedNotes((prev) => ({ ...prev, [blockId]: true }));
                  }
                  setAnnotatingBlockId(null);
                  setSelectedBlockId(null);
                }}
                style={[styles.saveNoteBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>
                  保存批注
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* 批注收敛层序：默认只显示 1 行精致微标，轻点平滑展开，不撕裂正文节奏 */}
        {blockNotes.length > 0 && (
          <View style={styles.inlineNotesWrap}>
            <Pressable
              onPress={() => toggleBlockNotes(blockId)}
              style={[
                styles.noteCollapsePill,
                {
                  backgroundColor: hasAiNote ? theme.accentSoft : theme.surfaceMuted,
                  borderColor: theme.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  styles.noteCollapseText,
                  { color: hasAiNote ? theme.accentText : theme.textSecondary },
                ]}
              >
                {hasAiNote ? '✦' : '✎'} {blockNotes.length} 条{hasAiNote ? '伴读/批注' : '批注'}
              </Text>
              {notesOpen ? (
                <ChevronUp size={13} color={theme.textMuted} />
              ) : (
                <ChevronDown size={13} color={theme.textMuted} />
              )}
            </Pressable>

            {notesOpen &&
              blockNotes.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.inlineNoteCard,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderLeftColor: item.aiAnswer ? theme.accent : theme.highlightBorder,
                    },
                  ]}
                >
                  <Text style={[styles.inlineNoteLabel, { color: theme.accentText }]}>
                    {item.aiAnswer ? '✦ Claude 伴读沉淀' : '✎ 我的批注'}
                  </Text>
                  <Text style={[styles.inlineNoteBody, { color: theme.textSecondary }]}>
                    {item.note || item.aiAnswer}
                  </Text>
                </View>
              ))}
          </View>
        )}
      </>
    );
  };

  const activeLightboxSlide = lightbox ? lightbox.slides[lightbox.index] : null;

  return (
    <View style={styles.container}>
      {blocks.map((block, blockIdx) => {
        const handleLayout = undefined;
        const isFocused = focusedBlockId === block.id;

        const renderBlockNode = () => {
          switch (block.type) {
          case 'hero_gallery': {
            const idx = galleryIndex[block.id] ?? 0;
            const currentSlide = block.slides[idx] ?? block.slides[0];
            const cardW = galleryWidths[block.id] || Math.min(width - 36, 680);

            const scrollToSlide = (targetIdx: number) => {
              const clamped = Math.max(0, Math.min(block.slides.length - 1, targetIdx));
              triggerTapHaptic();
              setGalleryIndex((p) => ({ ...p, [block.id]: clamped }));
              galleryRefs.current[block.id]?.scrollTo({
                x: clamped * cardW,
                animated: true,
              });
            };

            return (
              <View
                key={block.id}
                style={styles.galleryContainer}
                onLayout={(e) => {
                  const w = e.nativeEvent.layout.width;
                  if (w > 0 && Math.abs((galleryWidths[block.id] ?? 0) - w) > 2) {
                    setGalleryWidths((p) => ({ ...p, [block.id]: w }));
                  }
                }}
              >
                <View style={styles.galleryPagerWrap}>
                  <ScrollView
                    ref={(ref) => {
                      galleryRefs.current[block.id] = ref;
                    }}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    decelerationRate="fast"
                    onMomentumScrollEnd={(e) => {
                      const nextIdx = Math.round(e.nativeEvent.contentOffset.x / cardW);
                      if (nextIdx !== idx) {
                        setGalleryIndex((p) => ({ ...p, [block.id]: nextIdx }));
                      }
                    }}
                  >
                    {block.slides.map((slide, sIdx) => (
                      <Pressable
                        key={slide.id}
                        style={{ width: cardW }}
                        onPress={() => {
                          triggerTapHaptic();
                          setLightbox({
                            slides: block.slides.map((s) => ({
                              figureKey: s.figureKey,
                              imageUrl: s.imageUrl,
                              caption: s.caption || s.title,
                            })),
                            index: sIdx,
                          });
                        }}
                      >
                        {slide.imageUrl ? (
                          <Image
                            source={{ uri: slide.imageUrl }}
                            style={[
                              styles.realPhoto,
                              {
                                borderColor: theme.border,
                                backgroundColor: theme.surfaceMuted,
                              },
                            ]}
                            resizeMode="cover"
                          />
                        ) : (
                          <PaperFigure
                            figureKey={slide.figureKey ?? 'xhs_context_cover'}
                            theme={theme}
                            aspectRatio={16 / 10}
                            borderRadius={14}
                          />
                        )}
                      </Pressable>
                    ))}
                  </ScrollView>

                  <View
                    style={[
                      styles.expandBadge,
                      { backgroundColor: 'rgba(26,24,22,0.68)' },
                    ]}
                    pointerEvents="none"
                  >
                    <Maximize2 size={11.5} color="#FFFFFF" />
                    <Text style={styles.expandBadgeText}>
                      {idx + 1}/{block.slides.length}
                    </Text>
                  </View>
                </View>

                <View style={styles.galleryControls}>
                  <View style={styles.galleryMeta}>
                    <View style={styles.dotRow}>
                      {block.slides.map((s, sIdx) => (
                        <Pressable
                          key={s.id}
                          onPress={() => scrollToSlide(sIdx)}
                          hitSlop={6}
                          style={[
                            styles.pagerDot,
                            {
                              backgroundColor:
                                sIdx === idx ? theme.accent : theme.border,
                              width: sIdx === idx ? 18 : 6,
                            },
                          ]}
                        />
                      ))}
                      <Text style={[styles.galleryCount, { color: theme.accent }]}>
                        {currentSlide.title}
                      </Text>
                    </View>
                    <Text style={[styles.galleryCaption, { color: theme.textSecondary }]}>
                      {currentSlide.caption}
                    </Text>
                  </View>

                  {isWide && (
                    <View style={styles.galleryArrows}>
                      <Pressable
                        disabled={idx === 0}
                        onPress={() => scrollToSlide(idx - 1)}
                        style={[
                          styles.arrowBtn,
                          {
                            borderColor: theme.border,
                            backgroundColor: theme.surface,
                            opacity: idx === 0 ? 0.35 : 1,
                          },
                        ]}
                      >
                        <ChevronLeft size={16} color={theme.text} />
                      </Pressable>
                      <Pressable
                        disabled={idx === block.slides.length - 1}
                        onPress={() => scrollToSlide(idx + 1)}
                        style={[
                          styles.arrowBtn,
                          {
                            borderColor: theme.border,
                            backgroundColor: theme.surface,
                            opacity: idx === block.slides.length - 1 ? 0.35 : 1,
                          },
                        ]}
                      >
                        <ChevronRight size={16} color={theme.text} />
                      </Pressable>
                    </View>
                  )}
                </View>
              </View>
            );
          }

          case 'heading':
            return (
              <View key={block.id} style={styles.headingWrap} onLayout={handleLayout}>
                <Text
                  style={[
                    block.level === 2 ? styles.h2 : styles.h3,
                    { color: theme.text, fontFamily: FONTS.serif },
                  ]}
                >
                  {block.text}
                </Text>
                {block.enText && bilingualMode !== 'zh' && (
                  <Text style={[styles.h2En, { color: theme.textMuted }]}>
                    {block.enText}
                  </Text>
                )}
              </View>
            );

          case 'paragraph': {
            const highlighted = isBlockHighlighted(docId, block.id);
            const selected = selectedBlockId === block.id;
            return (
              <View key={block.id} style={styles.blockGap}>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setSelectedBlockId((curr) => (curr === block.id ? null : block.id));
                  }}
                  style={[
                    styles.selectableTextBox,
                    highlighted && {
                      backgroundColor: theme.highlightBg,
                      borderLeftWidth: 3,
                      borderLeftColor: theme.highlightBorder,
                    },
                    selected && !highlighted && {
                      backgroundColor: theme.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.text,
                      fontFamily,
                      fontSize,
                      lineHeight: bodyLineHeight,
                    }}
                  >
                    {block.text}
                  </Text>
                </Pressable>
                {renderBlockActionBar(block.id, block.text)}
              </View>
            );
          }

          case 'bilingual': {
            const highlighted = isBlockHighlighted(docId, block.id);
            const selected = selectedBlockId === block.id;
            const useSplit = bilingualMode === 'split' && isWide;
            const excerpt = block.zh;

            return (
              <View key={block.id} style={styles.blockGap}>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setSelectedBlockId((curr) => (curr === block.id ? null : block.id));
                  }}
                  style={[
                    styles.bilingualBox,
                    highlighted && {
                      backgroundColor: theme.highlightBg,
                      borderLeftWidth: 3,
                      borderLeftColor: theme.highlightBorder,
                    },
                    selected && !highlighted && {
                      backgroundColor: theme.surfaceMuted,
                    },
                  ]}
                >
                  {useSplit ? (
                    <View style={styles.splitRow}>
                      <View style={styles.splitCol}>
                        <Text style={[styles.splitLangTag, { color: theme.textMuted }]}>
                          EN
                        </Text>
                        <Text
                          style={{
                            color: theme.textSecondary,
                            fontFamily: FONTS.serif,
                            fontSize: fontSize - 1,
                            lineHeight: bodyLineHeight - 2,
                          }}
                        >
                          {block.en}
                        </Text>
                      </View>
                      <View
                        style={[styles.splitDivider, { backgroundColor: theme.border }]}
                      />
                      <View style={styles.splitCol}>
                        <Text style={[styles.splitLangTag, { color: theme.accent }]}>
                          中文精译
                        </Text>
                        <Text
                          style={{
                            color: theme.text,
                            fontFamily,
                            fontSize,
                            lineHeight: bodyLineHeight,
                          }}
                        >
                          {block.zh}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={{ gap: 4 }}>
                      {bilingualMode !== 'zh' && (
                        <Text
                          style={{
                            color:
                              bilingualMode === 'en' ? theme.text : theme.textMuted,
                            fontFamily: FONTS.serif,
                            fontSize: bilingualMode === 'en' ? fontSize : Math.max(12.5, fontSize - 1),
                            lineHeight:
                              bilingualMode === 'en' ? bodyLineHeight : bodyLineHeight - 2,
                          }}
                        >
                          {block.en}
                        </Text>
                      )}
                      {bilingualMode !== 'en' && (
                        <Text
                          style={{
                            color: theme.text,
                            fontFamily,
                            fontSize,
                            lineHeight: bodyLineHeight,
                          }}
                        >
                          {block.zh}
                        </Text>
                      )}
                    </View>
                  )}

                  {block.note && (
                    <Text style={[styles.bilingualFootnote, { color: theme.accentText }]}>
                      注：{block.note}
                    </Text>
                  )}
                </Pressable>
                {renderBlockActionBar(block.id, excerpt)}
              </View>
            );
          }

          case 'thread_step': {
            const highlighted = isBlockHighlighted(docId, block.id);
            const selected = selectedBlockId === block.id;
            const nextBlock = blocks[blockIdx + 1];
            const connectsNext = nextBlock?.type === 'thread_step';

            return (
              <View key={block.id} style={styles.blockGap} onLayout={handleLayout}>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setSelectedBlockId((curr) => (curr === block.id ? null : block.id));
                  }}
                  style={[
                    styles.threadTimelineWrap,
                    highlighted && { backgroundColor: theme.highlightBg },
                    selected && !highlighted && { backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  {/* X 风格连贯时间线竖轨 + 微圆点序号，轻盈不抢正文 */}
                  <View style={styles.threadRailCol}>
                    <View
                      style={[
                        styles.threadIndexDot,
                        {
                          backgroundColor:
                            selected || highlighted ? theme.accent : theme.surfaceMuted,
                          borderColor:
                            selected || highlighted ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.threadIndexText,
                          {
                            color:
                              selected || highlighted ? '#FFFFFF' : theme.textMuted,
                          },
                        ]}
                      >
                        {block.index}
                      </Text>
                    </View>
                    {connectsNext && (
                      <View
                        style={[
                          styles.threadConnector,
                          { backgroundColor: theme.borderSubtle },
                        ]}
                      />
                    )}
                  </View>

                  <View style={styles.threadBodyCol}>
                    {bilingualMode !== 'en' && (
                      <Text
                        style={{
                          color: theme.text,
                          fontFamily,
                          fontSize,
                          lineHeight: bodyLineHeight,
                        }}
                      >
                        {block.text}
                      </Text>
                    )}

                    {block.enText && bilingualMode !== 'zh' && (
                      <Text
                        style={{
                          color:
                            bilingualMode === 'en' ? theme.text : theme.textSecondary,
                          fontFamily: FONTS.serif,
                          fontSize: bilingualMode === 'en' ? fontSize : fontSize - 1.5,
                          lineHeight: bodyLineHeight - 2,
                          marginTop: bilingualMode === 'en' ? 0 : 8,
                        }}
                      >
                        {block.enText}
                      </Text>
                    )}

                    {/* 仅在选中节点时披露原推序号与时间戳元数据 */}
                    {selected && (
                      <Text style={[styles.threadMetaInline, { color: theme.textMuted }]}>
                        原推第 {block.index} / {block.total} 节 · {block.timestamp}
                      </Text>
                    )}
                  </View>
                </Pressable>
                {renderBlockActionBar(block.id, block.text)}
              </View>
            );
          }

          case 'quote': {
            const highlighted = isBlockHighlighted(docId, block.id);
            return (
              <View key={block.id} style={styles.blockGap}>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setSelectedBlockId((curr) => (curr === block.id ? null : block.id));
                  }}
                  style={[
                    styles.quoteBox,
                    {
                      borderLeftColor: theme.accent,
                      backgroundColor: highlighted ? theme.highlightBg : theme.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.text,
                      fontFamily: FONTS.serif,
                      fontSize: fontSize + 0.5,
                      lineHeight: bodyLineHeight,
                      fontStyle: 'italic',
                    }}
                  >
                    “{block.text}”
                  </Text>
                  {block.attribution && (
                    <Text style={[styles.quoteAttr, { color: theme.textMuted }]}>
                      — {block.attribution}
                    </Text>
                  )}
                </Pressable>
                {renderBlockActionBar(block.id, block.text)}
              </View>
            );
          }

          case 'callout': {
            const isCollapsible =
              block.title.includes('画面文字要点') || block.items.length > 4;
            const isExpanded = !isCollapsible || !!expandedCallouts[block.id];
            const previewItem = block.items[0] || '';
            return (
              <View
                key={block.id}
                style={[
                  styles.calloutBox,
                  {
                    backgroundColor: theme.surfaceMuted,
                    borderColor: theme.borderSubtle,
                  },
                ]}
              >
                <Pressable
                  onPress={
                    isCollapsible
                      ? () => {
                          triggerTapHaptic();
                          setExpandedCallouts((prev) => ({
                            ...prev,
                            [block.id]: !prev[block.id],
                          }));
                        }
                      : undefined
                  }
                  style={styles.calloutHeadRow}
                >
                  <Text
                    style={[styles.calloutTitle, { color: theme.accentText }]}
                    numberOfLines={1}
                  >
                    {block.title}
                  </Text>
                  {isCollapsible ? (
                    <View style={styles.calloutToggleRow}>
                      <Text style={[styles.calloutToggleText, { color: theme.textMuted }]}>
                        {isExpanded ? '收起' : `展开 ${block.items.length} 条`}
                      </Text>
                      {isExpanded ? (
                        <ChevronUp size={14} color={theme.textMuted} strokeWidth={2} />
                      ) : (
                        <ChevronDown size={14} color={theme.textMuted} strokeWidth={2} />
                      )}
                    </View>
                  ) : null}
                </Pressable>
                {isExpanded ? (
                  block.items.map((item, i) => (
                    <View key={i} style={styles.calloutItemRow}>
                      <Text style={{ color: theme.accent, fontWeight: '700' }}>·</Text>
                      <Text
                        style={{
                          flex: 1,
                          color: theme.text,
                          fontFamily,
                          fontSize: Math.max(13, fontSize - 1),
                          lineHeight: Math.round((fontSize - 1) * 1.48),
                        }}
                      >
                        {item}
                      </Text>
                    </View>
                  ))
                ) : previewItem ? (
                  <Text
                    style={{
                      color: theme.textSecondary,
                      fontFamily,
                      fontSize: Math.max(13, fontSize - 1),
                      lineHeight: Math.round((fontSize - 1) * 1.45),
                      fontWeight: '600',
                    }}
                    numberOfLines={2}
                  >
                    {previewItem}
                  </Text>
                ) : null}
              </View>
            );
          }

          case 'figure':
            return (
              <View key={block.id} style={styles.figureBlock}>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    setLightbox({
                      slides: [
                        {
                          figureKey: block.figureKey,
                          imageUrl: block.imageUrl,
                          caption: block.caption,
                        },
                      ],
                      index: 0,
                    });
                  }}
                >
                  {block.imageUrl ? (
                    <Image
                      source={{ uri: block.imageUrl }}
                      style={[
                        styles.realPhoto,
                        {
                          aspectRatio: block.aspectRatio ?? 16 / 10,
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceMuted,
                        },
                      ]}
                      resizeMode="contain"
                    />
                  ) : (
                    <PaperFigure
                      figureKey={block.figureKey ?? 'sync_xhs_mcp'}
                      theme={theme}
                      aspectRatio={block.aspectRatio ?? 16 / 9.5}
                      borderRadius={12}
                    />
                  )}
                  <View
                    style={[
                      styles.expandBadge,
                      { backgroundColor: 'rgba(26,24,22,0.65)' },
                    ]}
                  >
                    <Maximize2 size={11.5} color="#FFFFFF" />
                    <Text style={styles.expandBadgeText}>放大</Text>
                  </View>
                </Pressable>
                {!!block.caption && (
                  <Text style={[styles.figureCaption, { color: theme.textMuted }]}>
                    {block.caption}
                  </Text>
                )}
              </View>
            );

          case 'code': {
            const isCopied = copiedId === block.id;
            return (
              <View
                key={block.id}
                style={[
                  styles.codeCard,
                  {
                    backgroundColor: theme.codeBg,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.codeHeader,
                    { borderBottomColor: theme.borderSubtle },
                  ]}
                >
                  <Text
                    style={[
                      styles.codeFilename,
                      { color: theme.textSecondary, fontFamily: FONTS.mono },
                    ]}
                  >
                    {block.filename || block.language}
                  </Text>
                  <Pressable
                    onPress={() => handleCopyCode(block.id, block.code)}
                    style={styles.copyBtn}
                  >
                    {isCopied ? (
                      <Check size={13} color={theme.success} />
                    ) : (
                      <Copy size={13} color={theme.textMuted} />
                    )}
                    <Text
                      style={{
                        fontSize: 12,
                        color: isCopied ? theme.success : theme.textMuted,
                      }}
                    >
                      {isCopied ? '已复制' : '复制'}
                    </Text>
                  </Pressable>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Text
                    style={[
                      styles.codeText,
                      { color: theme.codeText, fontFamily: FONTS.mono },
                    ]}
                  >
                    {block.code}
                  </Text>
                </ScrollView>
              </View>
            );
          }

          case 'formula':
            return (
              <View
                key={block.id}
                style={[
                  styles.formulaCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.formulaTag, { color: theme.accent }]}>
                  KEY EQUATION
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Text
                    style={[
                      styles.formulaText,
                      { color: theme.text, fontFamily: FONTS.mono },
                    ]}
                  >
                    {block.latex}
                  </Text>
                </ScrollView>
                <Text style={[styles.formulaExplain, { color: theme.textSecondary }]}>
                  {block.explanation}
                </Text>
              </View>
            );

          case 'key_table':
            return (
              <ScrollView
                key={block.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.tableScroll}
              >
                <View
                  style={[
                    styles.tableBox,
                    {
                      borderColor: theme.border,
                      backgroundColor: theme.surface,
                      minWidth: Math.min(width - 40, 620),
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.tableRow,
                      {
                        backgroundColor: theme.surfaceMuted,
                        borderBottomColor: theme.border,
                      },
                    ]}
                  >
                    {block.headers.map((h, i) => (
                      <Text
                        key={i}
                        style={[
                          styles.tableCell,
                          styles.tableHeaderText,
                          { color: theme.text },
                        ]}
                      >
                        {h}
                      </Text>
                    ))}
                  </View>
                  {block.rows.map((row, rIdx) => (
                    <View
                      key={rIdx}
                      style={[
                        styles.tableRow,
                        {
                          borderBottomColor:
                            rIdx === block.rows.length - 1
                              ? 'transparent'
                              : theme.borderSubtle,
                        },
                      ]}
                    >
                      {row.map((cell, cIdx) => (
                        <Text
                          key={cIdx}
                          style={[
                            styles.tableCell,
                            {
                              color: cIdx === 0 ? theme.text : theme.textSecondary,
                              fontWeight: cIdx === 0 ? '600' : '400',
                            },
                          ]}
                        >
                          {cell}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            );

          default:
            return null;
          }
        };

        const node = renderBlockNode();
        if (!node) return null;

        return (
          <View
            key={block.id}
            onLayout={
              onBlockLayout
                ? (e) => onBlockLayout(block.id, e.nativeEvent.layout.y)
                : undefined
            }
            style={
              isFocused
                ? [
                    styles.focusedBlockWrap,
                    {
                      backgroundColor: theme.accentSoft,
                      borderLeftColor: theme.accent,
                    },
                  ]
                : undefined
            }
          >
            {node}
          </View>
        );
      })}

      {/* X 级沉浸多图 Lightbox：点击背板即关闭 + 支持多图左右切换 */}
      <Modal
        visible={!!lightbox}
        transparent
        animationType="fade"
        onRequestClose={() => setLightbox(null)}
      >
        <Pressable
          style={styles.lightboxBackdrop}
          onPress={() => setLightbox(null)}
        >
          <View style={styles.lightboxTopBar}>
            <Text style={styles.lightboxCounter}>
              {lightbox && lightbox.slides.length > 1
                ? `${lightbox.index + 1} / ${lightbox.slides.length}`
                : '轻触空白处关闭'}
            </Text>
            <Pressable
              onPress={() => setLightbox(null)}
              style={styles.lightboxClose}
            >
              <X size={19} color="#FFFFFF" />
            </Pressable>
          </View>

          {lightbox && activeLightboxSlide && (
            <Pressable
              style={styles.lightboxInner}
              onPress={(e) => e.stopPropagation()}
            >
              {activeLightboxSlide.imageUrl ? (
                <Image
                  source={{ uri: activeLightboxSlide.imageUrl }}
                  style={styles.lightboxRealImage}
                  resizeMode="contain"
                />
              ) : (
                <PaperFigure
                  figureKey={activeLightboxSlide.figureKey ?? 'xhs_context_cover'}
                  theme={theme}
                  aspectRatio={16 / 10}
                  borderRadius={16}
                />
              )}

              {!!activeLightboxSlide.caption && (
                <Text style={styles.lightboxCaption}>
                  {activeLightboxSlide.caption}
                </Text>
              )}

              {lightbox.slides.length > 1 && (
                <View style={styles.lightboxNavRow}>
                  <Pressable
                    disabled={lightbox.index === 0}
                    onPress={() => {
                      triggerTapHaptic();
                      setLightbox((prev) =>
                        prev ? { ...prev, index: Math.max(0, prev.index - 1) } : null
                      );
                    }}
                    style={[
                      styles.lightboxNavBtn,
                      { opacity: lightbox.index === 0 ? 0.35 : 1 },
                    ]}
                  >
                    <ChevronLeft size={18} color="#FFFFFF" />
                    <Text style={styles.lightboxNavText}>上一张</Text>
                  </Pressable>
                  <Pressable
                    disabled={lightbox.index === lightbox.slides.length - 1}
                    onPress={() => {
                      triggerTapHaptic();
                      setLightbox((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: Math.min(prev.slides.length - 1, prev.index + 1),
                            }
                          : null
                      );
                    }}
                    style={[
                      styles.lightboxNavBtn,
                      {
                        opacity:
                          lightbox.index === lightbox.slides.length - 1 ? 0.35 : 1,
                      },
                    ]}
                  >
                    <Text style={styles.lightboxNavText}>下一张</Text>
                    <ChevronRight size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              )}
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  focusedBlockWrap: {
    borderLeftWidth: 3,
    borderRadius: 10,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 8,
    marginHorizontal: -12,
  },
  blockGap: {
    gap: 5,
  },
  selectableTextBox: {
    paddingVertical: 3,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: 8,
  },
  bilingualBox: {
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginHorizontal: -8,
    borderRadius: 10,
  },
  splitRow: {
    flexDirection: 'row',
    gap: 18,
  },
  splitCol: {
    flex: 1,
    gap: 6,
  },
  splitDivider: {
    width: 1,
  },
  splitLangTag: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  bilingualFootnote: {
    marginTop: 8,
    fontSize: 12.5,
  },
  headingWrap: {
    marginTop: 12,
    marginBottom: 0,
    gap: 3,
  },
  h2: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 26,
  },
  h3: {
    fontSize: 16.5,
    fontWeight: '700',
    lineHeight: 23,
  },
  h2En: {
    fontSize: 13.5,
    fontStyle: 'italic',
  },
  galleryContainer: {
    gap: 10,
    marginVertical: 4,
  },
  galleryPagerWrap: {
    position: 'relative',
    borderRadius: 14,
    overflow: 'hidden',
  },
  realPhoto: {
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  pagerDot: {
    height: 6,
    borderRadius: 99,
  },
  lightboxRealImage: {
    width: '100%',
    height: 460,
    borderRadius: 14,
  },
  expandBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 99,
  },
  expandBadgeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
  },
  galleryControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  galleryMeta: {
    flex: 1,
    gap: 2,
  },
  galleryCount: {
    fontSize: 12,
    fontWeight: '700',
  },
  galleryCaption: {
    fontSize: 12.5,
  },
  galleryArrows: {
    flexDirection: 'row',
    gap: 8,
  },
  arrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadTimelineWrap: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: 10,
  },
  threadRailCol: {
    width: 22,
    alignItems: 'center',
    paddingTop: 4,
  },
  threadIndexDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadIndexText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  threadConnector: {
    width: 1.5,
    flex: 1,
    marginTop: 6,
    minHeight: 16,
  },
  threadBodyCol: {
    flex: 1,
  },
  threadMetaInline: {
    fontSize: 11.5,
    marginTop: 8,
  },
  quoteBox: {
    borderLeftWidth: 3,
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    gap: 6,
  },
  quoteAttr: {
    fontSize: 12.5,
  },
  calloutBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 6,
  },
  calloutHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  calloutToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  calloutToggleText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  calloutTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    flex: 1,
  },
  calloutItemRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  figureBlock: {
    gap: 8,
    marginVertical: 4,
  },
  figureCaption: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  codeCard: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  codeFilename: {
    fontSize: 12,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  codeText: {
    padding: 14,
    fontSize: 13,
    lineHeight: 21,
  },
  formulaCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  formulaTag: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  formulaText: {
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 4,
  },
  formulaExplain: {
    fontSize: 13.5,
    lineHeight: 21,
  },
  tableScroll: {
    marginVertical: 4,
  },
  tableBox: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tableCell: {
    width: 150,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 19,
  },
  tableHeaderText: {
    fontWeight: '700',
  },
  actionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 6,
    borderRadius: 99,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
  },
  actionText: {
    fontSize: 12.5,
  },
  noteEditor: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  noteInput: {
    fontSize: 14,
    minHeight: 56,
    textAlignVertical: 'top',
  },
  noteEditorFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
  },
  cancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  saveNoteBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  inlineNotesWrap: {
    gap: 6,
    marginTop: 2,
    alignItems: 'flex-start',
  },
  noteCollapsePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
  },
  noteCollapseText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  inlineNoteCard: {
    width: '100%',
    borderLeftWidth: 3,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    gap: 3,
  },
  inlineNoteLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  inlineNoteBody: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 14, 12, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  lightboxTopBar: {
    position: 'absolute',
    top: 28,
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  lightboxCounter: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    fontWeight: '600',
  },
  lightboxClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxInner: {
    width: '100%',
    maxWidth: 880,
    gap: 14,
  },
  lightboxCaption: {
    color: '#E6E0D6',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
  lightboxNavRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginTop: 4,
  },
  lightboxNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  lightboxNavText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});
