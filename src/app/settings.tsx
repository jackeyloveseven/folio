import React, { useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ChevronRight,
  Cloud,
  Download,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { BilingualMode, FeedLayoutMode } from '@/domain/types';
import { AppReleaseCheck, checkLatestAppRelease } from '@/services/ingestClient';
import { DottedRule, SectionHeading } from '@/components/ui/EditorialRules';
import { SpringSwitch, StatefulStatusIcon } from '@/components/ui/MotionPrimitives';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';
import { FONTS, ThemeId, THEMES } from '@/theme/tokens';

const LAYOUT_OPTIONS: {
  id: FeedLayoutMode;
  label: string;
  hint: string;
}[] = [
  { id: 'editorial', label: '报纸精编', hint: '头条大图 + 点状列表' },
  { id: 'compact', label: 'X 紧凑流', hint: '高密度小方图扫读' },
  { id: 'minimal', label: '纯文速览', hint: '隐藏缩略图极速看' },
];

const LINE_HEIGHT_OPTIONS: { label: string; value: number }[] = [
  { label: '紧凑', value: 1.48 },
  { label: '标准', value: 1.56 },
  { label: '舒展', value: 1.72 },
];

const BILINGUAL_OPTIONS: { id: BilingualMode; label: string }[] = [
  { id: 'bilingual', label: '对照' },
  { id: 'zh', label: '仅中文' },
  { id: 'en', label: '仅英文' },
  { id: 'split', label: '分栏' },
];

export default function SettingsScreen() {
  const {
    theme,
    prefs,
    updatePrefs,
    setThemeId,
    setFontStyle,
    setBilingualMode,
    documents,
    syncFromCloudFeed,
    cloudUpdatedAt,
  } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const feedLayout = prefs.feedLayout ?? 'editorial';
  const showHeroCover = prefs.showHeroCover ?? true;
  const hideIncomplete = Boolean(prefs.hideIncompleteCards);
  const hideSeed = Boolean(prefs.hideSeedDocs);
  const enableLaunchSplash = prefs.enableLaunchSplash !== false;

  const appVersion = Constants.expoConfig?.version || '0.3.2';
  const [syncing, setSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [release, setRelease] = useState<AppReleaseCheck | null>(null);
  const [updateErr, setUpdateErr] = useState<string | null>(null);

  const handleCloudSync = async () => {
    if (syncing) return;
    triggerTapHaptic();
    setSyncing(true);
    setSyncDone(false);
    setSyncMsg(null);
    try {
      const res = await syncFromCloudFeed();
      triggerSuccessHaptic();
      setSyncMsg(`已同步 ${res.count} 篇最新内容`);
      setSyncDone(true);
      setTimeout(() => setSyncDone(false), 2200);
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : '同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleCheckUpdate = async () => {
    if (checking) return;
    triggerTapHaptic();
    setChecking(true);
    setUpdateErr(null);
    try {
      const info = await checkLatestAppRelease(appVersion);
      setRelease(info);
      if (info.hasUpdate) triggerSuccessHaptic();
    } catch (err) {
      setUpdateErr(err instanceof Error ? err.message : '检查更新失败');
    } finally {
      setChecking(false);
    }
  };

  const renderLayoutPreview = (mode: FeedLayoutMode, active: boolean) => {
    const lineColor = active ? theme.text : theme.textMuted;
    const thumbColor = active ? theme.accent : theme.border;
    return (
      <View
        style={[
          styles.previewBox,
          { backgroundColor: theme.surfaceMuted, borderColor: theme.borderSubtle },
        ]}
      >
        {mode === 'editorial' ? (
          <View style={styles.previewInner}>
            <View style={[styles.previewHero, { backgroundColor: thumbColor }]} />
            <View style={[styles.previewLineLg, { backgroundColor: lineColor }]} />
            <View style={[styles.previewLineSm, { backgroundColor: theme.border }]} />
          </View>
        ) : mode === 'compact' ? (
          <View style={styles.previewInner}>
            {[0, 1].map((row) => (
              <View key={row} style={styles.previewCompactRow}>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={[styles.previewLineLg, { backgroundColor: lineColor }]} />
                  <View style={[styles.previewLineSm, { backgroundColor: theme.border }]} />
                </View>
                <View style={[styles.previewThumbSm, { backgroundColor: thumbColor }]} />
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.previewInner}>
            {[0, 1, 2].map((row) => (
              <View key={row} style={{ gap: 3 }}>
                <View
                  style={[
                    styles.previewLineLg,
                    { backgroundColor: lineColor, width: row === 1 ? '88%' : '96%' },
                  ]}
                />
                {row < 2 ? (
                  <View style={[styles.previewDotLine, { borderBottomColor: theme.border }]} />
                ) : null}
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={isDesktop ? [] : ['top']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      {/* 顶栏 */}
      <View style={[styles.topBar, { borderBottomColor: theme.borderSubtle }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.backBtn}
          hitSlop={8}
        >
          <ArrowLeft size={20} color={theme.text} strokeWidth={2.2} />
          <Text style={[styles.backText, { color: theme.text }]}>返回</Text>
        </Pressable>
        <Text style={[styles.topTitle, { color: theme.text }]}>设置</Text>
        <View style={styles.topSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktop && styles.desktopScrollContent,
        ]}
      >
        <View style={styles.column}>
          {/* 1. 信息流布局 */}
          <SectionHeading
            title="信息流布局"
            subtitle="实时切换首页列表密度与展示方式"
            theme={theme}
          />

          <View style={styles.layoutGrid}>
            {LAYOUT_OPTIONS.map((opt) => {
              const active = feedLayout === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    triggerTapHaptic();
                    updatePrefs({ feedLayout: opt.id });
                  }}
                  style={[
                    styles.layoutOption,
                    {
                      backgroundColor: theme.bg,
                      borderColor: active ? theme.text : theme.borderSubtle,
                      borderBottomColor: active ? theme.accent : theme.borderSubtle,
                      borderBottomWidth: active ? 3 : StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  {renderLayoutPreview(opt.id, active)}
                  <Text
                    style={[
                      styles.layoutLabel,
                      { color: active ? theme.text : theme.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[styles.layoutHint, { color: theme.textMuted }]}
                    numberOfLines={1}
                  >
                    {opt.hint}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.groupList}>
            <View style={styles.switchRow}>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>头条封面大图</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  仅在「报纸精编」模式下显示首条大图
                </Text>
              </View>
              <SpringSwitch
                value={showHeroCover}
                onValueChange={(v) => updatePrefs({ showHeroCover: v })}
                activeColor={theme.accent}
                inactiveColor={theme.border}
                accessibilityLabel="头条封面大图"
              />
            </View>
            <DottedRule theme={theme} />

            <View style={styles.switchRow}>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>隐藏未完整卡片</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  过滤仅抓到封面或被截断的非视频条目
                </Text>
              </View>
              <SpringSwitch
                value={hideIncomplete}
                onValueChange={(v) => updatePrefs({ hideIncompleteCards: v })}
                activeColor={theme.accent}
                inactiveColor={theme.border}
                accessibilityLabel="隐藏未完整卡片"
              />
            </View>
            <DottedRule theme={theme} />

            <View style={styles.switchRow}>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>仅看真实收录</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  隐藏内置示例文档，只展示我的收藏与云端数据
                </Text>
              </View>
              <SpringSwitch
                value={hideSeed}
                onValueChange={(v) => updatePrefs({ hideSeedDocs: v })}
                activeColor={theme.accent}
                inactiveColor={theme.border}
                accessibilityLabel="仅看真实收录"
              />
            </View>
          </View>

          {/* 2. 外观与阅读排版 */}
          <SectionHeading
            title="外观与排版"
            subtitle="同步作用于全部页面与阅读器"
            theme={theme}
            style={styles.sectionGap}
          />

          <View style={styles.groupList}>
            <View style={styles.inlineSettingRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>主题配色</Text>
              <View style={styles.segmentRow}>
                {(Object.keys(THEMES) as ThemeId[]).map((tid) => {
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
                        styles.themeChip,
                        {
                          backgroundColor: active ? theme.text : theme.surfaceMuted,
                          borderColor: active ? theme.text : theme.borderSubtle,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.swatchDot,
                          { backgroundColor: t.swatch, borderColor: theme.border },
                        ]}
                      />
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? theme.bg : theme.text },
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <DottedRule theme={theme} />

            <View style={styles.inlineSettingRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>正文字体</Text>
              <View style={styles.segmentRow}>
                {(
                  [
                    { id: 'sans', label: '无衬线' },
                    { id: 'serif', label: '衬线' },
                  ] as const
                ).map((f) => {
                  const active = prefs.fontStyle === f.id;
                  return (
                    <Pressable
                      key={f.id}
                      onPress={() => {
                        triggerTapHaptic();
                        setFontStyle(f.id);
                      }}
                      style={[
                        styles.pillChip,
                        {
                          backgroundColor: active ? theme.text : theme.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: active ? theme.bg : theme.text,
                            fontFamily: f.id === 'serif' ? FONTS.serif : FONTS.sans,
                          },
                        ]}
                      >
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <DottedRule theme={theme} />

            <View style={styles.inlineSettingRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>正文字号</Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    updatePrefs({ fontSize: Math.max(14, prefs.fontSize - 1) });
                  }}
                  style={[styles.stepBtn, { borderColor: theme.border }]}
                  hitSlop={6}
                >
                  <Minus size={15} color={theme.text} />
                </Pressable>
                <Text style={[styles.stepValue, { color: theme.text }]}>
                  {prefs.fontSize}
                </Text>
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    updatePrefs({ fontSize: Math.min(20, prefs.fontSize + 1) });
                  }}
                  style={[styles.stepBtn, { borderColor: theme.border }]}
                  hitSlop={6}
                >
                  <Plus size={15} color={theme.text} />
                </Pressable>
              </View>
            </View>
            <DottedRule theme={theme} />

            <View style={styles.inlineSettingRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>行距节奏</Text>
              <View style={styles.segmentRow}>
                {LINE_HEIGHT_OPTIONS.map((lh) => {
                  const active = Math.abs(prefs.lineHeightScale - lh.value) < 0.04;
                  return (
                    <Pressable
                      key={lh.label}
                      onPress={() => {
                        triggerTapHaptic();
                        updatePrefs({ lineHeightScale: lh.value });
                      }}
                      style={[
                        styles.pillChip,
                        {
                          backgroundColor: active ? theme.text : theme.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? theme.bg : theme.text },
                        ]}
                      >
                        {lh.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <DottedRule theme={theme} />

            <View style={styles.inlineSettingRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>默认双语</Text>
              <View style={styles.segmentRow}>
                {BILINGUAL_OPTIONS.map((b) => {
                  const active = prefs.bilingualMode === b.id;
                  return (
                    <Pressable
                      key={b.id}
                      onPress={() => {
                        triggerTapHaptic();
                        setBilingualMode(b.id);
                      }}
                      style={[
                        styles.pillChip,
                        {
                          backgroundColor: active ? theme.text : theme.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? theme.bg : theme.text },
                        ]}
                      >
                        {b.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* 3. 动效与交互 */}
          <SectionHeading
            title="动效与交互"
            theme={theme}
            style={styles.sectionGap}
          />
          <View style={styles.groupList}>
            <View style={styles.switchRow}>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>冷启动入场动画</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  打开 App 时播放轻量 FOLIO▁ 品牌过渡
                </Text>
              </View>
              <SpringSwitch
                value={enableLaunchSplash}
                onValueChange={(v) => updatePrefs({ enableLaunchSplash: v })}
                activeColor={theme.accent}
                inactiveColor={theme.border}
                accessibilityLabel="冷启动入场动画"
              />
            </View>
          </View>

          {/* 4. 同步与版本 */}
          <SectionHeading
            title="同步与版本"
            subtitle={`当前版本 v${appVersion} · 本地共 ${documents.length} 篇`}
            theme={theme}
            style={styles.sectionGap}
          />
          <View style={styles.groupList}>
            <Pressable
              onPress={handleCloudSync}
              disabled={syncing}
              style={styles.actionRow}
            >
              <Cloud size={18} color={theme.accent} strokeWidth={2} />
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {syncing ? '正在同步云端内容…' : '立即同步 R2 云端内容'}
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  {syncMsg || (cloudUpdatedAt ? `上次同步：${cloudUpdatedAt}` : '无需连接电脑，独立热更新')}
                </Text>
              </View>
              <StatefulStatusIcon
                status={syncing ? 'loading' : syncDone ? 'success' : 'idle'}
                idleIcon={<RefreshCw size={15} color={theme.textMuted} />}
                loadingColor={theme.accent}
                successColor={theme.success}
              />
            </Pressable>
            <DottedRule theme={theme} />

            <Pressable
              onPress={handleCheckUpdate}
              disabled={checking}
              style={styles.actionRow}
            >
              <Download size={18} color={theme.text} strokeWidth={2} />
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {checking ? '正在检查新版本…' : '检查 App 新版本（APK）'}
                </Text>
                <Text style={[styles.rowSub, { color: updateErr ? theme.accentText : theme.textMuted }]}>
                  {updateErr
                    ? updateErr
                    : release
                      ? release.hasUpdate
                        ? `发现新版本 v${release.latestVersion}${release.assetSizeMB ? ` (${release.assetSizeMB} MB)` : ''}`
                        : `已是最新版本 v${appVersion}`
                      : '优先通过 R2 云端直连检查更新（免梯子）'}
                </Text>
              </View>
              <StatefulStatusIcon
                status={checking ? 'loading' : release ? 'success' : 'idle'}
                idleIcon={<ChevronRight size={16} color={theme.textMuted} />}
                loadingColor={theme.accent}
                successColor={release?.hasUpdate ? theme.accent : theme.success}
              />
            </Pressable>

            {release?.hasUpdate && (release.apkUrl || release.releaseUrl) ? (
              <Pressable
                onPress={() => Linking.openURL(release.apkUrl || release.releaseUrl).catch(() => {})}
                style={[styles.updateBtn, { backgroundColor: theme.text }]}
              >
                <Download size={16} color={theme.bg} strokeWidth={2.2} />
                <Text style={[styles.updateBtnText, { color: theme.bg }]}>
                  下载 v{release.latestVersion} APK
                </Text>
              </Pressable>
            ) : null}

            <DottedRule theme={theme} />

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                router.push('/(tabs)/sources');
              }}
              style={styles.actionRow}
            >
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>管理来源体系与本地引擎</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  配置平台会话、局域网引擎地址与导入日志
                </Text>
              </View>
              <StatefulStatusIcon
                status={checking ? 'loading' : release ? 'success' : 'idle'}
                idleIcon={<ChevronRight size={16} color={theme.textMuted} />}
                loadingColor={theme.accent}
                successColor={release?.hasUpdate ? theme.accent : theme.success}
              />
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 64,
    paddingVertical: 6,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
  topTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  topSpacer: {
    minWidth: 64,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 42,
    alignItems: 'center',
  },
  desktopScrollContent: {
    paddingHorizontal: 36,
    paddingTop: 28,
  },
  column: {
    width: '100%',
    maxWidth: 680,
    gap: 12,
  },
  sectionGap: {
    marginTop: 16,
  },
  layoutGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  layoutOption: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 5,
    borderRadius: 0,
  },
  previewBox: {
    height: 54,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
    justifyContent: 'center',
  },
  previewInner: {
    gap: 4,
  },
  previewHero: {
    height: 22,
    width: '100%',
  },
  previewCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  previewThumbSm: {
    width: 14,
    height: 12,
  },
  previewLineLg: {
    height: 4,
    width: '92%',
  },
  previewLineSm: {
    height: 3,
    width: '62%',
  },
  previewDotLine: {
    borderBottomWidth: 1,
    borderStyle: 'dotted',
    marginTop: 1,
  },
  layoutLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  layoutHint: {
    fontSize: 10.5,
  },
  groupList: {
    gap: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 11,
  },
  inlineSettingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 11,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowTextCol: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 2,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 2,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 2,
  },
  stepValue: {
    fontSize: 15,
    fontWeight: '800',
    minWidth: 24,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  updateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    marginBottom: 8,
    borderRadius: 2,
  },
  updateBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
