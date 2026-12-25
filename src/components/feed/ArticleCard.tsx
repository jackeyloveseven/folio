import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { KnowledgeDocument } from '@/domain/types';
import { PaperFigure } from '@/components/illustrations/PaperFigures';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { FONTS, SOURCE_META, ThemePalette } from '@/theme/tokens';

interface ArticleCardProps {
  doc: KnowledgeDocument;
  theme: ThemePalette;
  /** 移动端采用 Substack 无框社论分割流，桌面端采用轻浮暖纸卡片 */
  editorial?: boolean;
  onPress: () => void;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  doc,
  theme,
  editorial = false,
  onPress,
}) => {
  const sourceMeta = SOURCE_META[doc.source];
  const sourceSoft = theme.isDark ? sourceMeta.softDark : sourceMeta.softLight;
  const authorInitial = (doc.author.trim()[0] || 'F').toUpperCase();

  return (
    <SpringPressable
      onPress={onPress}
      haptic
      scaleTo={editorial ? 0.988 : 0.986}
      style={[
        editorial ? styles.editorialRow : styles.card,
        editorial
          ? {
              backgroundColor: theme.bg,
              borderBottomColor: theme.borderSubtle,
            }
          : {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
      ]}
    >
      {/* L1 作者与来源微行（无冗余边框，克制统一） */}
      <View style={styles.metaRow}>
        <View style={[styles.avatar, { backgroundColor: sourceSoft }]}>
          <Text
            style={[
              styles.avatarText,
              { color: theme.isDark ? theme.text : sourceMeta.tint },
            ]}
          >
            {authorInitial}
          </Text>
        </View>
        <Text
          style={[styles.authorText, { color: theme.text }]}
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
        <Text style={[styles.timeText, { color: theme.textMuted }]}>
          {doc.savedAt}
        </Text>
      </View>

      {/* L2 核心阅读焦点：左衬线标题与克制导语 + 右 4:3 精致题图 */}
      <View style={styles.bodyRow}>
        <View style={styles.textCol}>
          <Text
            style={[
              editorial ? styles.editorialTitle : styles.title,
              { color: theme.text, fontFamily: FONTS.serif },
            ]}
            numberOfLines={3}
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
        </View>

        <View style={editorial ? styles.thumbCompact : styles.thumbDesktop}>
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
            <PaperFigure
              figureKey={doc.coverFigureKey}
              theme={theme}
              aspectRatio={editorial ? 4 / 3 : 16 / 10}
              borderRadius={10}
            />
          )}
        </View>
      </View>

      {/* L3 极轻底部元信息：纯文本层级取代多层灰框标签 */}
      <View style={styles.footerRow}>
        <Text
          style={[styles.footerLine, { color: theme.textMuted }]}
          numberOfLines={1}
        >
          {doc.topic} · {doc.readingMinutes} 分钟
          {doc.hasBilingual ? ' · 双语' : ''}
        </Text>

        {doc.status === 'digested' ? (
          <View style={[styles.digestedMark, { backgroundColor: theme.successSoft }]}>
            <Check size={11} color={theme.success} strokeWidth={2.6} />
            <Text style={[styles.digestedText, { color: theme.success }]}>已消化</Text>
          </View>
        ) : doc.progress > 0 ? (
          <View style={styles.progressWrap}>
            <View style={[styles.progressTrack, { backgroundColor: theme.surfaceMuted }]}>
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
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 11,
  },
  editorialRow: {
    borderBottomWidth: 1,
    paddingVertical: 20,
    paddingHorizontal: 2,
    gap: 9,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  authorText: {
    fontSize: 12.5,
    fontWeight: '600',
    maxWidth: 140,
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
    gap: 14,
  },
  textCol: {
    flex: 1,
    gap: 5,
  },
  title: {
    fontSize: 19.5,
    fontWeight: '700',
    lineHeight: 27,
    letterSpacing: -0.25,
  },
  editorialTitle: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 25,
    letterSpacing: -0.25,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  thumbCompact: {
    width: 92,
    marginTop: 2,
  },
  thumbDesktop: {
    width: 146,
    marginTop: 2,
  },
  coverImage: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 10,
  },
  footerLine: {
    fontSize: 12,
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
    width: 42,
    height: 3,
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
