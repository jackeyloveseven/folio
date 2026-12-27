import React from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { ArrowUpRight, Check } from 'lucide-react-native';
import { KnowledgeDocument } from '@/domain/types';
import { EditorialArtwork } from '@/components/illustrations/EditorialArtwork';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { FONTS, SOURCE_META, ThemePalette } from '@/theme/tokens';

interface ArticleCardProps {
  doc: KnowledgeDocument;
  theme: ThemePalette;
  /** 头条精装画报卡（首页第一篇视觉聚焦） */
  featured?: boolean;
  /** 极净无框社论流（默认：手机与桌面次条皆采用杂志发丝分割） */
  editorial?: boolean;
  onPress: () => void;
}

function formatVideoDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '视频笔记';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `视频 · ${m}:${String(s).padStart(2, '0')}`;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  doc,
  theme,
  featured = false,
  editorial = true,
  onPress,
}) => {
  const sourceMeta = SOURCE_META[doc.source];
  const isVideo =
    doc.mediaType === 'video' || (doc.tags || []).includes('视频笔记');
  const videoLabel = formatVideoDuration(doc.videoMeta?.durationSeconds);
  const isIncomplete =
    !isVideo &&
    ((doc.tags || []).includes('仅卡片摘要') ||
      (doc.tags || []).includes('抓取异常-截断'));

  // 头条画报封面卡（Substack Featured × Anthropic Blog 级视觉焦点）
  if (featured) {
    return (
      <SpringPressable
        onPress={onPress}
        haptic
        scaleTo={0.988}
        style={[
          styles.featuredCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            ...(Platform.OS === 'web'
              ? { boxShadow: `0 6px 24px ${theme.shadow}` }
              : {
                  shadowColor: '#141210',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: theme.isDark ? 0.28 : 0.06,
                  shadowRadius: 14,
                  elevation: 2,
                }),
          },
        ]}
      >
        {/* 顶幅无文字极简艺术封面 */}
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
              aspectRatio={16 / 8.5}
              borderRadius={0}
            />
          )}
          <View
            style={[
              styles.featuredBadgeOverlay,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(20,18,16,0.78)'
                  : 'rgba(249,247,242,0.88)',
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <View
              style={[styles.sourceDot, { backgroundColor: sourceMeta.tint }]}
            />
            <Text style={[styles.featuredBadgeText, { color: theme.text }]}>
              {doc.topic} · {sourceMeta.short}
            </Text>
          </View>
        </View>

        <View style={styles.featuredBody}>
          <View style={styles.metaRow}>
            <Text
              style={[styles.authorText, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {doc.author}
            </Text>
            <Text style={[styles.metaDot, { color: theme.textMuted }]}>·</Text>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>
              {doc.savedAt}
            </Text>
            <View style={{ flex: 1 }} />
            <Text style={[styles.timeText, { color: theme.textMuted }]}>
              {doc.readingMinutes} 分钟
            </Text>
          </View>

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

          <View
            style={[
              styles.featuredFooter,
              { borderTopColor: theme.borderSubtle },
            ]}
          >
            {doc.status === 'digested' ? (
              <View style={[styles.digestedMark, { backgroundColor: theme.successSoft }]}>
                <Check size={11.5} color={theme.success} strokeWidth={2.5} />
                <Text style={[styles.digestedText, { color: theme.success }]}>
                  已深度消化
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
                  已读 {doc.progress}%
                </Text>
              </View>
            ) : (
              <Text style={[styles.footerLine, { color: isIncomplete ? theme.accentText : theme.textMuted }]}>
                {isVideo
                  ? `${videoLabel} · 待转写`
                  : isIncomplete
                    ? '未完整抓取 · 仅封面卡片'
                    : doc.hasBilingual
                      ? '支持中英对照精读'
                      : '原生暖纸精排全文'}
              </Text>
            )}

            <View style={styles.readAction}>
              <Text style={[styles.readActionText, { color: theme.accentText }]}>
                {doc.progress > 0 ? '继续阅读' : '开始精读'}
              </Text>
              <ArrowUpRight size={13.5} color={theme.accent} />
            </View>
          </View>
        </View>
      </SpringPressable>
    );
  }

  // 次条极净无盒发丝分割社论流（彻底告别笨重白方盒堆叠与蚂蚁字缩略图）
  return (
    <SpringPressable
      onPress={onPress}
      haptic
      scaleTo={0.99}
      style={[
        editorial ? styles.editorialRow : styles.compactCard,
        editorial
          ? {
              backgroundColor: 'transparent',
              borderBottomColor: theme.borderSubtle,
            }
          : {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
      ]}
    >
      <View style={styles.bodyRow}>
        <View style={styles.textCol}>
          {/* 极净作者来源微行（语义色点取代廉价单字圆头像） */}
          <View style={styles.metaRow}>
            <View
              style={[styles.sourceDot, { backgroundColor: sourceMeta.tint }]}
            />
            <Text
              style={[styles.authorText, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {doc.author}
            </Text>
            <Text style={[styles.metaDot, { color: theme.textMuted }]}>·</Text>
            <Text
              style={[styles.sourceInline, { color: theme.textMuted }]}
              numberOfLines={1}
            >
              {sourceMeta.short}
            </Text>
          </View>

          <Text
            style={[
              styles.editorialTitle,
              { color: theme.text, fontFamily: FONTS.sans },
            ]}
            numberOfLines={2}
          >
            {doc.title}
          </Text>

          {!!doc.subtitle && (
            <Text
              style={[styles.subtitle, { color: theme.textSecondary }]}
              numberOfLines={2}
            >
              {doc.subtitle}
            </Text>
          )}

          {/* 极克制底部元信息 */}
          <View style={styles.footerRow}>
            <Text
              style={[
                styles.footerLine,
                { color: isIncomplete ? theme.accentText : theme.textMuted },
              ]}
              numberOfLines={1}
            >
              {doc.topic} · {doc.readingMinutes} 分钟 · {doc.savedAt}
              {isVideo
                ? ` · ${videoLabel}`
                : isIncomplete
                  ? ' · 仅封面卡片'
                  : doc.hasBilingual
                    ? ' · 双语'
                    : ''}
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

        {/* 右侧极简艺术封面缩略图（零蚂蚁文字） */}
        <View style={styles.thumbWrap}>
          {doc.coverImageUrl ? (
            <Image
              source={{ uri: doc.coverImageUrl }}
              style={[
                styles.coverImage,
                {
                  borderColor: theme.borderSubtle,
                  backgroundColor: theme.surfaceMuted,
                },
              ]}
              resizeMode="cover"
            />
          ) : (
            <EditorialArtwork
              figureKey={doc.coverFigureKey}
              theme={theme}
              aspectRatio={1}
              borderRadius={12}
            />
          )}
        </View>
      </View>
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  featuredCard: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 4,
  },
  featuredArtWrap: {
    width: '100%',
    position: 'relative',
  },
  featuredImage: {
    width: '100%',
    aspectRatio: 16 / 9,
  },
  featuredBadgeOverlay: {
    position: 'absolute',
    top: 12,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 99,
    borderWidth: 1,
  },
  featuredBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  featuredBody: {
    padding: 13,
    gap: 6,
  },
  featuredTitle: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    letterSpacing: -0.25,
  },
  featuredSubtitle: {
    fontSize: 13,
    lineHeight: 18.5,
  },
  featuredFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 9,
    marginTop: 2,
    gap: 10,
  },
  readAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  readActionText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  compactCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  editorialRow: {
    borderBottomWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 0,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  authorText: {
    fontSize: 12.5,
    fontWeight: '600',
    maxWidth: 165,
  },
  metaDot: {
    fontSize: 12,
  },
  sourceInline: {
    fontSize: 12,
    flex: 1,
  },
  timeText: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  textCol: {
    flex: 1,
    gap: 3.5,
  },
  editorialTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 21.5,
    letterSpacing: -0.15,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18.5,
  },
  thumbWrap: {
    width: 74,
  },
  coverImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    borderWidth: 1,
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
    gap: 3.5,
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 99,
  },
  digestedText: {
    fontSize: 11,
    fontWeight: '600',
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  progressTrack: {
    width: 38,
    height: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressTrackWide: {
    width: 56,
    height: 3.5,
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
  },
  progressLabel: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
});
