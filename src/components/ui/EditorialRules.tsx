import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { FONTS, ThemePalette } from '@/theme/tokens';

interface WordmarkProps {
  theme: ThemePalette;
  size?: 'md' | 'sm';
}

/**
 * Noon Underscore 品牌字标：重字重无衬线 FOLIO + 标志性方头电光蓝下划线。
 */
export const Wordmark: React.FC<WordmarkProps> = ({ theme, size = 'md' }) => {
  const isSm = size === 'sm';
  return (
    <View style={styles.wordmarkRow}>
      <Text
        style={[
          styles.wordmarkText,
          {
            color: theme.text,
            fontFamily: FONTS.sans,
            fontSize: isSm ? 17 : 26,
            lineHeight: isSm ? 20 : 28,
            letterSpacing: isSm ? -0.6 : -1.0,
          },
        ]}
      >
        FOLIO
      </Text>
      <View
        style={[
          styles.wordmarkBar,
          {
            backgroundColor: theme.accent,
            width: isSm ? 10 : 14,
            height: isSm ? 3 : 4,
            marginBottom: isSm ? 3 : 4,
          },
        ]}
      />
    </View>
  );
};

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  theme: ThemePalette;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Noon Underscore 栏目标题：重字重墨黑标题 + 28x4 方头电光蓝下划线。
 */
export const SectionHeading: React.FC<SectionHeadingProps> = ({
  title,
  subtitle,
  theme,
  right,
  style,
}) => (
  <View style={[styles.sectionWrap, style]}>
    <View style={styles.sectionTopRow}>
      <View style={styles.sectionTitleCol}>
        <Text
          style={[
            styles.sectionTitle,
            { color: theme.text, fontFamily: FONTS.sans },
          ]}
        >
          {title}
        </Text>
        <View style={[styles.sectionRule, { backgroundColor: theme.accent }]} />
      </View>
      {right ? <View style={styles.sectionRight}>{right}</View> : null}
    </View>
    {subtitle ? (
      <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
        {subtitle}
      </Text>
    ) : null}
  </View>
);

interface DottedRuleProps {
  theme: ThemePalette;
  style?: StyleProp<ViewStyle>;
}

/**
 * Noon Underscore 列表分割线：点状分割取代笨重边框与圆角方盒。
 */
export const DottedRule: React.FC<DottedRuleProps> = ({ theme, style }) => (
  <View
    style={[
      styles.dottedRule,
      { borderBottomColor: theme.border },
      style,
    ]}
  />
);

const styles = StyleSheet.create({
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  wordmarkText: {
    fontWeight: '900',
  },
  wordmarkBar: {
    borderRadius: 0,
  },
  sectionWrap: {
    gap: 6,
  },
  sectionTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitleCol: {
    flex: 1,
    gap: 7,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 26,
    letterSpacing: -0.5,
  },
  sectionRule: {
    width: 28,
    height: 4,
    borderRadius: 0,
  },
  sectionRight: {
    justifyContent: 'center',
  },
  sectionSub: {
    fontSize: 12.5,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  dottedRule: {
    borderBottomWidth: 1,
    borderStyle: 'dotted',
    width: '100%',
  },
});
