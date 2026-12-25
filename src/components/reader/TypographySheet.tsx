import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Minus, Plus, X } from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { DraggableSheet } from '@/components/ui/DraggableSheet';
import { triggerTapHaptic } from '@/utils/haptics';
import { FontStyleId, FONTS, ThemeId, THEMES } from '@/theme/tokens';

interface TypographySheetProps {
  visible: boolean;
  onClose: () => void;
}

export const TypographySheet: React.FC<TypographySheetProps> = ({
  visible,
  onClose,
}) => {
  const { theme, prefs, setThemeId, setFontStyle, updatePrefs } = useApp();
  const sampleFamily = prefs.fontStyle === 'serif' ? FONTS.serif : FONTS.sans;

  return (
    <DraggableSheet
      visible={visible}
      onClose={onClose}
      theme={theme}
      maxWidth={460}
      contentStyle={styles.sheetBody}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
          阅读排版与纸面
        </Text>
        <Pressable onPress={onClose} hitSlop={10}>
          <X size={18} color={theme.textMuted} />
        </Pressable>
      </View>

      {/* 所见即所得实时排版预览 */}
      <View
        style={[
          styles.livePreview,
          { backgroundColor: theme.bg, borderColor: theme.border },
        ]}
      >
        <Text
          style={{
            color: theme.text,
            fontFamily: sampleFamily,
            fontSize: prefs.fontSize,
            lineHeight: Math.round(prefs.fontSize * prefs.lineHeightScale),
          }}
        >
          把吃灰的碎片收藏，重排成真正看得进去的暖纸专栏。
        </Text>
      </View>

      {/* 纸张主题色卡 */}
      <View style={styles.section}>
        <Text style={[styles.label, { color: theme.textMuted }]}>纸面光线</Text>
        <View style={styles.row}>
          {(['paper', 'sepia', 'charcoal'] as ThemeId[]).map((tid) => {
            const t = THEMES[tid];
            const active = prefs.themeId === tid;
            return (
              <Pressable
                key={tid}
                onPress={() => {
                  triggerTapHaptic();
                  setThemeId(tid);
                }}
                style={[
                  styles.themeOption,
                  {
                    backgroundColor: t.bg,
                    borderColor: active ? theme.accent : theme.border,
                    borderWidth: active ? 2 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    color: t.text,
                    fontFamily: FONTS.serif,
                    fontSize: 16,
                    fontWeight: '700',
                  }}
                >
                  Aa
                </Text>
                <Text
                  style={{
                    color: t.textSecondary,
                    fontSize: 11.5,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 字体与字号并排精简呈现 */}
      <View style={styles.section}>
        <Text style={[styles.label, { color: theme.textMuted }]}>字体风格</Text>
        <View style={styles.row}>
          {(
            [
              { id: 'serif', label: '社论衬线', sample: 'Aa 拾页' },
              { id: 'sans', label: '清晰无衬线', sample: 'Aa 拾页' },
            ] as Array<{ id: FontStyleId; label: string; sample: string }>
          ).map((item) => {
            const active = prefs.fontStyle === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  triggerTapHaptic();
                  setFontStyle(item.id);
                }}
                style={[
                  styles.fontOption,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.surfaceMuted,
                    borderColor: active ? theme.accent : 'transparent',
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.text,
                    fontSize: 15,
                    fontFamily: item.id === 'serif' ? FONTS.serif : FONTS.sans,
                    fontWeight: '600',
                  }}
                >
                  {item.sample}
                </Text>
                <Text
                  style={{
                    color: active ? theme.accentText : theme.textMuted,
                    fontSize: 11.5,
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 字号步进 + 行距三档 */}
      <View style={styles.dualControlRow}>
        <View style={{ flex: 1, gap: 7 }}>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            字号 · {prefs.fontSize}px
          </Text>
          <View style={styles.stepperRow}>
            <Pressable
              onPress={() => {
                triggerTapHaptic();
                updatePrefs({ fontSize: Math.max(15, prefs.fontSize - 1) });
              }}
              style={[
                styles.stepBtn,
                { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
              ]}
            >
              <Minus size={15} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => {
                triggerTapHaptic();
                updatePrefs({ fontSize: Math.min(21, prefs.fontSize + 1) });
              }}
              style={[
                styles.stepBtn,
                { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
              ]}
            >
              <Plus size={15} color={theme.text} />
            </Pressable>
          </View>
        </View>

        <View style={{ flex: 1.4, gap: 7 }}>
          <Text style={[styles.label, { color: theme.textMuted }]}>行距呼吸感</Text>
          <View style={styles.row}>
            {[
              { label: '紧凑', value: 1.64 },
              { label: '舒适', value: 1.78 },
              { label: '宽松', value: 1.94 },
            ].map((opt) => {
              const active = Math.abs(prefs.lineHeightScale - opt.value) < 0.05;
              return (
                <Pressable
                  key={opt.label}
                  onPress={() => {
                    triggerTapHaptic();
                    updatePrefs({ lineHeightScale: opt.value });
                  }}
                  style={[
                    styles.pillOption,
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
                      fontSize: 12,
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
      </View>
    </DraggableSheet>
  );
};

const styles = StyleSheet.create({
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  title: {
    fontSize: 17.5,
    fontWeight: '700',
  },
  livePreview: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  section: {
    gap: 7,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  themeOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
    gap: 2,
  },
  fontOption: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
  },
  dualControlRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-end',
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillOption: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
