import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { ArrowUpRight, Check } from 'lucide-react-native';
import { FeedLayoutMode, KnowledgeDocument } from '@/domain/types';
import { EditorialArtwork } from '@/components/illustrations/EditorialArtwork';
import { DottedRule } from '@/components/ui/EditorialRules';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { FONTS, SOURCE_META, ThemePalette } from '@/theme/tokens';

interface ArticleCardProps {
  doc: KnowledgeDocument;
  theme: ThemePalette;
  /** 头条故事（无框直角封面 + 切角底色 eyebrow） */
  featured?: boolean;
  /** 报纸级点状分割信息流（默认 true） */
  editorial?: boolean;
  /** 信息流布局模式：报纸精编 / X 紧凑流 / 纯文速览 */
  layoutMode?: FeedLayoutMode;
  onPress: () => void;
}

function formatVideoDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '视频';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `视频 ${m}:${String(s).padStart(2, '0')}`;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  doc,
  theme,
  featured = false,
  editorial = true,
  layoutMode = 'editorial',
  onPress,
}) => {
  const isCompact = layoutMode === 'compact';
  const isMinimal = layoutMode === 'minimal';
  const sourceMeta = SOURCE_META[doc.source];
  const isVideo =
    doc.mediaType === 'video' || (doc.tags || []).includes('视频笔记');
  const videoLabel = formatVideoDuration(doc.videoMeta?.durationSeconds);
  const isIncomplete =
    !isVideo &&
    ((doc.tags || []).includes('仅卡片摘要') ||
      (doc.tags || []).includes('抓取异常-截断'));

  // Noon Underscore 头条：纯纸面无阴影、直角大图、左下切角白底 eyebrow（零文字压图）
  if (featured) {
    return (
      <SpringPressable
        onPress={onPress}
        haptic
        scaleTo={0.992}
        style={[
          styles.featuredWrap,
          {
            backgroundColor: theme.bg,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <View style={styles.featuredArtWrap}>
          {doc.coverImageUrl ? (
            <Image
              source={{ uri: doc.coverImageUrl }}
              style={[
                styles.featuredImage,
                { backgroundColor: theme.surfaceMuted },
              ]}
              resizeMode="cover"
            />
          ) : (
            <EditorialArtwork
              figureKey={doc.coverFigureKey}
              theme={theme}
              aspectRatio={16 / 9.5}
              borderRadius={0}
            />
          )}

          {/* 切角底色标签块：让 eyebrow 落在纸面上而非压在图片上 */}
          <View
            style={[
              styles.heroCutTab,
              { backgroundColor: theme.bg },
            ]}
          >
            <View
              style={[styles.sourceDot, { backgroundColor: sourceMeta.tint }]}
            />
            <Text
              style={[styles.heroEyebrowTopic, { color: theme.accentText }]}
              numberOfLines={1}
            >
              {doc.topic}
            </Text>
            <Text style={[styles.heroEyebrowMeta, { color: theme.textMuted }]}>
              {doc.readingMinutes} 分钟 · {sourceMeta.short}
            </Text>
          </View>
        </View>

        <View style={styles.featuredBody}>
          <Text
            style={[
              styles.featuredTitle,
              { color: theme.text, fontFamily: FONTS.sans },
            ]}
            numberOfLines={3}
          >
            {doc.title}
          </Text>

          {!!doc.subtitle && (
            <Text
              style={[styles.featuredSubtitle, { color: theme.textSecondary }]}
              numberOfLines={2}
            >
              {doc.subtitle}
            </Text>
          )}

          <View style={styles.featuredFooter}>
            <Text
              style={[
                styles.footerLine,
                { color: isIncomplete ? theme.accentText : theme.textMuted },
              ]}
              numberOfLines={1}
            >
              {doc.author} · {doc.savedAt}
              {isVideo
                ? ` · ${videoLabel}`
                : isIncomplete
                  ? ' · 仅封面'
                  : doc.hasBilingual
                    ? ' · 双语'
                    : ''}
            </Text>

            {doc.status === 'digested' ? (
              <View style={[styles.digestedMark, { backgroundColor: theme.successSoft }]}>
                <Check size={11} color={theme.success} strokeWidth={2.6} />
                <Text style={[styles.digestedText, { color: theme.success }]}>
                  已消化
                </Text>
              </View>
            ) : doc.progress > 0 ? (
              <View style={styles.progressWrap}>
                <View
                  style={[
                    styles.progressTrackWide,
                    { backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      { backgroundColor: theme.accent, width: `${doc.progress}%` },
                    ]}
                  />
                </View>
                <Text style={[styles.progressLabel, { color: theme.textMuted }]}>
                  {doc.progress}%
                </Text>
              </View>
            ) : (
              <View style={styles.readAction}>
                <Text style={[styles.readActionText, { color: theme.text }]}>
                  精读
                </Text>
                <ArrowUpRight size={13.5} color={theme.accent} strokeWidth={2.4} />
              </View>
            )}
          </View>
        </View>
      </SpringPressable>
    );
  }

  // Noon Underscore 次条：粗黑标题 + 直角右侧缩略图 + 点状分割线
  return (
    <SpringPressable
      onPress={onPress}
      haptic
      scaleTo={0.992}
      style={
        editorial
          ? styles.editorialWrap
          : [
              styles.compactCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderSubtle,
              },
            ]
      }
    >
      <View style={[styles.editorialRow, isCompact && styles.compactRow, isMinimal && styles.minimalRow]}>
        <View style={[styles.bodyRow, isCompact && { gap: 10 }]}>
          <View style={[styles.textCol, (isCompact || isMinimal) && { gap: 3 }]}>
            {/* 极克制 eyebrow 行 */}
            <View style={styles.metaRow}>
              <View
                style={[styles.sourceDot, { backgroundColor: sourceMeta.tint }]}
              />
              <Text
                style={[styles.eyebrowText, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                {doc.topic} · {sourceMeta.short}
              </Text>
              {isVideo ? (
                <Text style={[styles.eyebrowTag, { color: theme.accentText }]}>
                  {videoLabel}
                </Text>
              ) : isIncomplete ? (
                <Text style={[styles.eyebrowTag, { color: theme.accentText }]}>
                  仅封面
                </Text>
              ) : doc.hasBilingual ? (
                <Text style={[styles.eyebrowTag, { color: theme.accentText }]}>
                  双语
                </Text>
              ) : null}
            </View>

            <Text
              style={[
                styles.editorialTitle,
                isCompact && styles.compactTitle,
                isMinimal && styles.minimalTitle,
                { color: theme.text, fontFamily: FONTS.sans },
              ]}
              numberOfLines={2}
            >
              {doc.title}
            </Text>

            <View style={styles.footerRow}>
              <Text
                style={[styles.footerLine, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                {doc.author} · {doc.readingMinutes} 分钟 · {doc.savedAt}
              </Text>

              {doc.status === 'digested' ? (
                <View style={[styles.digestedMark, { backgroundColor: theme.successSoft }]}>
                  <Check size={10.5} color={theme.success} strokeWidth={2.6} />
                  <Text style={[styles.digestedText, { color: theme.success }]}>
                    已消化
                  </Text>
                </View>
              ) : doc.progress > 0 ? (
                <View style={styles.progressWrap}>
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: theme.surfaceMuted },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        { backgroundColor: theme.accent, width: `${doc.progress}%` },
                      ]}
                    />
                  </View>
                  <Text style={[styles.progressLabel, { color: theme.textMuted }]}>
                    {doc.progress}%
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* 右侧顶部对齐：直角纯摄影/插画缩略图（纯文速览模式隐藏） */}
          {!isMinimal ? (
            <View style={[styles.thumbWrap, isCompact && styles.thumbWrapCompact]}>
              {doc.coverImageUrl ? (
                <Image
                  source={{ uri: doc.coverImageUrl }}
                  style={[
                    styles.coverImage,
                    isCompact && styles.coverImageCompact,
                    { backgroundColor: theme.surfaceMuted },
                  ]}
                  resizeMode="cover"
                />
              ) : (
                <EditorialArtwork
                  figureKey={doc.coverFigureKey}
                  theme={theme}
                  aspectRatio={isCompact ? 64 / 52 : 92 / 72}
                  borderRadius={0}
                />
              )}
            </View>
          ) : null}
        </View>
      </View>

      {editorial ? <DottedRule theme={theme} /> : null}
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  featuredWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  featuredArtWrap: {
    width: '100%',
    position: 'relative',
  },
  featuredImage: {
    width: '100%',
    aspectRatio: 16 / 9.5,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11, 11, 13, 0.08)',
  },
  heroCutTab: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    right: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    paddingBottom: 2,
    paddingRight: 12,
  },
  heroEyebrowTopic: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  heroEyebrowMeta: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  featuredBody: {
    paddingTop: 6,
    paddingBottom: 10,
    gap: 4,
  },
  featuredTitle: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    letterSpacing: -0.5,
  },
  featuredSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  featuredFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    gap: 10,
  },
  readAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  readActionText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  compactCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  editorialWrap: {
    backgroundColor: 'transparent',
  },
  editorialRow: {
    paddingVertical: 10,
  },
  compactRow: {
    paddingVertical: 8,
  },
  minimalRow: {
    paddingVertical: 7,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sourceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  eyebrowTag: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    fontVariant: ['tabular-nums'],
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  textCol: {
    flex: 1,
    gap: 3,
  },
  editorialTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  compactTitle: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  minimalTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 21,
    letterSpacing: -0.2,
  },
  thumbWrap: {
    width: 92,
    flexShrink: 0,
  },
  thumbWrapCompact: {
    width: 64,
  },
  coverImage: {
    width: 92,
    height: 72,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11, 11, 13, 0.08)',
  },
  coverImageCompact: {
    width: 64,
    height: 52,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11, 11, 13, 0.08)',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 8,
  },
  footerLine: {
    fontSize: 11.5,
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  digestedMark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 2,
  },
  digestedText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  progressTrack: {
    width: 34,
    height: 3,
    borderRadius: 0,
    overflow: 'hidden',
  },
  progressTrackWide: {
    width: 52,
    height: 3,
    borderRadius: 0,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 0,
  },
  progressLabel: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
});
