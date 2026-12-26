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
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  AtSign,
  Bookmark,
  BookOpenText,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  Cloud,
  Cpu,
  Download,
  Link2,
  MessageCircle,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import { PlatformAccountId } from '@/domain/types';
import { AppReleaseCheck, checkLatestAppRelease } from '@/services/ingestClient';
import { useApp } from '@/store/AppContext';
import { FONTS, SOURCE_META } from '@/theme/tokens';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { triggerTapHaptic } from '@/utils/haptics';

type SourcesTab = 'channels' | 'engine';

export default function SourcesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const {
    theme,
    sourcesOverview,
    ingestServerOnline,
    serverDocCount,
    ingestServerUrl,
    engineHealth,
    cloudFeedUrl,
    cloudUpdatedAt,
    syncFromCloudFeed,
    publishToCloudFeed,
    refreshEngineStatus,
    openCapture,
    ingestLogs,
  } = useApp();

  const [activeTab, setActiveTab] = useState<SourcesTab>('channels');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<string | null>(null);
  const appVersion = Constants.expoConfig?.version || '0.2.1';
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [releaseInfo, setReleaseInfo] = useState<AppReleaseCheck | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const connectedCount = [
    sourcesOverview.xiaohongshu.connected,
    sourcesOverview.x_thread.connected,
    sourcesOverview.wechat.connected,
  ].filter(Boolean).length;

  const platformRows: {
    id: PlatformAccountId;
    title: string;
    role: string;
    icon: typeof Bookmark;
  }[] = [
    {
      id: 'xiaohongshu',
      title: '小红书收藏夹',
      role: '本机登录态 · 多图画廊 · 口令快录',
      icon: Bookmark,
    },
    {
      id: 'x_thread',
      title: 'X (Twitter) 书签',
      role: '公开长推零登录直抓 · 书签会话',
      icon: AtSign,
    },
    {
      id: 'wechat',
      title: '微信公众号与转发',
      role: '正文洗版 · 内置图片防盗链代理',
      icon: MessageCircle,
    },
  ];

  const pipelineEntries = [
    {
      key: 'batch_url' as const,
      title: '网页链接批量导入',
      desc: '一行一条粘贴，自动识别来源并归入专辑',
      icon: Link2,
    },
    {
      key: 'pdf_arxiv' as const,
      title: 'PDF & arXiv 论文',
      desc: '上传本地 PDF 或输入 arXiv 编号流体化重排',
      icon: BookOpenText,
    },
    {
      key: 'quick_text' as const,
      title: '文本 / 口令兜底快录',
      desc: '遇风控或微信纯文字转发时直接洗版入库',
      icon: ClipboardPaste,
    },
  ];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.bg }]}
      edges={isDesktop ? [] : ['top']}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          isDesktop && styles.scrollDesktop,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* L1 极简报头 + 右上状态刷新按钮 */}
        <View style={styles.pageHead}>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.pageTitle,
                { color: theme.text, fontFamily: FONTS.serif },
              ]}
            >
              来源体系
            </Text>
            <Text style={[styles.pageSub, { color: theme.textMuted }]}>
              {connectedCount}/3 平台就绪 ·{' '}
              {ingestServerOnline
                ? `本地引擎在线 (${serverDocCount} 篇)`
                : '本地引擎未连接'}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              triggerTapHaptic();
              refreshEngineStatus();
            }}
            style={[
              styles.iconActionBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            hitSlop={6}
          >
            <RefreshCw size={16} color={theme.textSecondary} />
          </Pressable>
        </View>

        {/* X / Substack 统一极简下划线分段：常用渠道 vs 引擎与日志 */}
        <View
          style={[
            styles.tabBar,
            { borderBottomColor: theme.borderSubtle },
          ]}
        >
          {(
            [
              { id: 'channels', label: '平台与导入' },
              {
                id: 'engine',
                label:
                  ingestLogs.length > 0
                    ? `引擎与日志 (${ingestLogs.length})`
                    : '引擎与日志',
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => {
                  triggerTapHaptic();
                  setActiveTab(tab.id);
                }}
                style={styles.tabItem}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color: active ? theme.text : theme.textMuted,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
                <View
                  style={[
                    styles.tabIndicator,
                    {
                      backgroundColor: active ? theme.accent : 'transparent',
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        {activeTab === 'channels' ? (
          <View style={styles.tabBody}>
            {/* 分组 1：我的平台收藏源（单一分组表，零灰框套灰框） */}
            <View style={styles.groupSection}>
              <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                平台收藏源（凭据仅存本机）
              </Text>
              <View
                style={[
                  styles.groupedCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                {platformRows.map((item, idx) => {
                  const status = sourcesOverview[item.id];
                  const meta = SOURCE_META[item.id];
                  const Icon = item.icon;
                  const softBg = theme.isDark ? meta.softDark : meta.softLight;
                  const isLast = idx === platformRows.length - 1;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        triggerTapHaptic();
                        openCapture('platform_connect', item.id);
                      }}
                      style={({ pressed }) => [
                        styles.groupedRow,
                        !isLast && {
                          borderBottomWidth: 1,
                          borderBottomColor: theme.borderSubtle,
                        },
                        pressed && { backgroundColor: theme.surfaceHover },
                      ]}
                    >
                      <View
                        style={[
                          styles.iconSquare,
                          { backgroundColor: softBg },
                        ]}
                      >
                        <Icon
                          size={16}
                          color={theme.isDark ? theme.text : meta.tint}
                          strokeWidth={1.85}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[styles.rowTitle, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={[styles.rowSub, { color: theme.textMuted }]}
                          numberOfLines={1}
                        >
                          {status.connected ? status.accountHint : item.role}
                        </Text>
                      </View>
                      <View style={styles.statusRight}>
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: status.connected
                                ? theme.success
                                : theme.accent,
                            },
                          ]}
                        />
                        <Text
                          style={[
                            styles.statusText,
                            {
                              color: status.connected
                                ? theme.success
                                : theme.accent,
                            },
                          ]}
                        >
                          {status.connected ? '已就绪' : '连接'}
                        </Text>
                        <ChevronRight size={15} color={theme.textMuted} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 分组 2：专项导入通道（同样克制分组列表） */}
            <View style={styles.groupSection}>
              <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                专项导入通道
              </Text>
              <View
                style={[
                  styles.groupedCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                {pipelineEntries.map((entry, idx) => {
                  const Icon = entry.icon;
                  const isLast = idx === pipelineEntries.length - 1;
                  return (
                    <Pressable
                      key={entry.key}
                      onPress={() => {
                        triggerTapHaptic();
                        openCapture(entry.key);
                      }}
                      style={({ pressed }) => [
                        styles.groupedRow,
                        !isLast && {
                          borderBottomWidth: 1,
                          borderBottomColor: theme.borderSubtle,
                        },
                        pressed && { backgroundColor: theme.surfaceHover },
                      ]}
                    >
                      <View
                        style={[
                          styles.iconSquare,
                          { backgroundColor: theme.accentSoft },
                        ]}
                      >
                        <Icon size={16} color={theme.accent} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[styles.rowTitle, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {entry.title}
                        </Text>
                        <Text
                          style={[styles.rowSub, { color: theme.textMuted }]}
                          numberOfLines={1}
                        >
                          {entry.desc}
                        </Text>
                      </View>
                      <ChevronRight size={15} color={theme.textMuted} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.tabBody}>
            {/* 技术配置退居第二视角：本地引擎 + MCP 桥接 */}
            <View style={styles.groupSection}>
              <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                抓取引擎与 MCP 桥接
              </Text>
              <View
                style={[
                  styles.groupedCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    openCapture('mcp_config');
                  }}
                  style={({ pressed }) => [
                    styles.groupedRow,
                    {
                      borderBottomWidth: 1,
                      borderBottomColor: theme.borderSubtle,
                    },
                    pressed && { backgroundColor: theme.surfaceHover },
                  ]}
                >
                  <View
                    style={[
                      styles.iconSquare,
                      {
                        backgroundColor: ingestServerOnline
                          ? theme.successSoft
                          : theme.surfaceMuted,
                      },
                    ]}
                  >
                    {ingestServerOnline ? (
                      <Wifi size={16} color={theme.success} />
                    ) : (
                      <WifiOff size={16} color={theme.textMuted} />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      {ingestServerOnline
                        ? `本地抓取引擎在线 · ${serverDocCount} 篇已持久化`
                        : '本地抓取引擎未连接'}
                    </Text>
                    <Text
                      style={[
                        styles.rowSub,
                        { color: theme.textMuted, fontFamily: FONTS.mono },
                      ]}
                      numberOfLines={1}
                    >
                      {ingestServerUrl}
                    </Text>
                  </View>
                  <ChevronRight size={15} color={theme.textMuted} />
                </Pressable>

                <Pressable
                  onPress={() => {
                    triggerTapHaptic();
                    openCapture('mcp_config');
                  }}
                  style={({ pressed }) => [
                    styles.groupedRow,
                    pressed && { backgroundColor: theme.surfaceHover },
                  ]}
                >
                  <View
                    style={[
                      styles.iconSquare,
                      { backgroundColor: theme.accentSoft },
                    ]}
                  >
                    <Cpu size={16} color={theme.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      MCP 抓取桥接
                    </Text>
                    <Text
                      style={[styles.rowSub, { color: theme.textMuted }]}
                      numberOfLines={1}
                    >
                      {sourcesOverview.mcp.enabled
                        ? `${sourcesOverview.mcp.providerName} · 已启用`
                        : '可选接入 Firecrawl 或自定义 MCP 抓取'}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 12.5,
                      color: theme.accent,
                      fontWeight: '600',
                    }}
                  >
                    配置
                  </Text>
                  <ChevronRight size={15} color={theme.textMuted} />
                </Pressable>
              </View>
            </View>

            {/* 云端 R2 热更新（免重装 APK） */}
            <View style={styles.groupSection}>
              <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                云端 R2 热更新（免重装 APK）
              </Text>
              <View
                style={[
                  styles.groupedCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.groupedRow,
                    { borderBottomWidth: 1, borderBottomColor: theme.borderSubtle },
                  ]}
                >
                  <View style={[styles.iconSquare, { backgroundColor: theme.accentSoft }]}>
                    <Cloud size={16} color={theme.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Cloudflare R2 个人同步源
                    </Text>
                    <Text
                      style={[styles.rowSub, { color: theme.textMuted, fontFamily: FONTS.mono }]}
                      numberOfLines={1}
                    >
                      {cloudFeedUrl}
                    </Text>
                    {!!cloudUpdatedAt && (
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        最近同步：{cloudUpdatedAt.slice(0, 19).replace('T', ' ')}
                      </Text>
                    )}
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, padding: 12 }}>
                  <Pressable
                    disabled={cloudBusy}
                    onPress={async () => {
                      triggerTapHaptic();
                      setCloudBusy(true);
                      setCloudMsg(null);
                      try {
                        const r = await syncFromCloudFeed();
                        setCloudMsg(`已从 R2 拉取最新 ${r.count} 篇内容`);
                      } catch (err) {
                        setCloudMsg(err instanceof Error ? err.message : '拉取失败');
                      } finally {
                        setCloudBusy(false);
                      }
                    }}
                    style={{
                      flex: 1,
                      paddingVertical: 9,
                      borderRadius: 9,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.bg,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '600', color: theme.text }}>
                      {cloudBusy ? '同步中…' : '从 R2 拉取更新'}
                    </Text>
                  </Pressable>

                  {ingestServerOnline && (
                    <Pressable
                      disabled={cloudBusy}
                      onPress={async () => {
                        triggerTapHaptic();
                        setCloudBusy(true);
                        setCloudMsg(null);
                        try {
                          const r = await publishToCloudFeed();
                          setCloudMsg(
                            `已推送 ${r.count} 篇到 R2（桶已用 ${r.bucketUsedMB ?? '-'} MB / 10 GB）`
                          );
                        } catch (err) {
                          setCloudMsg(err instanceof Error ? err.message : '推送失败');
                        } finally {
                          setCloudBusy(false);
                        }
                      }}
                      style={{
                        flex: 1,
                        paddingVertical: 9,
                        borderRadius: 9,
                        backgroundColor: theme.accent,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12.5, fontWeight: '600', color: '#FFFFFF' }}>
                        推送当前库到 R2
                      </Text>
                    </Pressable>
                  )}
                </View>

                {!!cloudMsg && (
                  <Text
                    style={{
                      fontSize: 12,
                      color: theme.accentText,
                      paddingHorizontal: 14,
                      paddingBottom: 12,
                    }}
                  >
                    {cloudMsg}
                  </Text>
                )}
              </View>
            </View>

            {/* App 版本与检查更新 */}
            <View style={styles.groupSection}>
              <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                App 版本与更新升级
              </Text>
              <View
                style={[
                  styles.groupedCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.groupedRow,
                    { borderBottomWidth: 1, borderBottomColor: theme.borderSubtle },
                  ]}
                >
                  <View style={[styles.iconSquare, { backgroundColor: theme.surfaceMuted }]}>
                    <Download size={16} color={theme.textSecondary} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      当前版本 v{appVersion}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={2}>
                      {releaseInfo
                        ? releaseInfo.hasUpdate
                          ? `发现新版本 v${releaseInfo.latestVersion}${
                              releaseInfo.assetSizeMB ? `（${releaseInfo.assetSizeMB} MB）` : ''
                            }`
                          : `已是最新版（GitHub 最新 v${releaseInfo.latestVersion}）`
                        : '点击右侧按钮检查 GitHub Releases 最新版本'}
                    </Text>
                  </View>
                  <Pressable
                    disabled={checkingUpdate}
                    onPress={async () => {
                      triggerTapHaptic();
                      setCheckingUpdate(true);
                      setUpdateError(null);
                      try {
                        const info = await checkLatestAppRelease(appVersion);
                        setReleaseInfo(info);
                      } catch (err) {
                        setUpdateError(err instanceof Error ? err.message : '检查更新失败');
                      } finally {
                        setCheckingUpdate(false);
                      }
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 9,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.bg,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: theme.text }}>
                      {checkingUpdate ? '检查中…' : '检查更新'}
                    </Text>
                  </Pressable>
                </View>

                {releaseInfo?.hasUpdate && (
                  <View style={{ padding: 12, gap: 8 }}>
                    {!!releaseInfo.notes && (
                      <Text
                        style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}
                        numberOfLines={4}
                      >
                        {releaseInfo.notes}
                      </Text>
                    )}
                    <Pressable
                      onPress={() => {
                        triggerTapHaptic();
                        Linking.openURL(releaseInfo.apkUrl || releaseInfo.releaseUrl).catch(() => {});
                      }}
                      style={{
                        paddingVertical: 10,
                        borderRadius: 9,
                        backgroundColor: theme.accent,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: '#FFFFFF' }}>
                        下载新版 APK 升级（v{releaseInfo.latestVersion}）
                      </Text>
                    </Pressable>
                  </View>
                )}

                {!!updateError && (
                  <Text
                    style={{
                      fontSize: 12,
                      color: theme.accentText,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                    }}
                  >
                    {updateError}
                  </Text>
                )}
              </View>
            </View>

            {/* 运行诊断：AI 伴读、Reader 兜底与图片离线缓存 */}
            {ingestServerOnline && engineHealth && (
              <View style={styles.groupSection}>
                <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                  运行态与离线缓存
                </Text>
                <View
                  style={[
                    styles.groupedCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.groupedRow,
                      { borderBottomWidth: 1, borderBottomColor: theme.borderSubtle },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.rowTitle, { color: theme.text }]}>
                        AI 伴读与知识提炼
                      </Text>
                      <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                        {engineHealth.ai?.workingModel || engineHealth.ai?.model || '默认模型'} ·{' '}
                        {engineHealth.ai?.baseUrl || 'http://127.0.0.1:3425/v1'}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: engineHealth.ai?.configured ? theme.success : theme.textMuted,
                      }}
                    >
                      {engineHealth.ai?.configured ? '已就绪' : '待配置'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.groupedRow,
                      { borderBottomWidth: 1, borderBottomColor: theme.borderSubtle },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.rowTitle, { color: theme.text }]}>
                        Reader 兜底通道
                      </Text>
                      <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                        {engineHealth.reader?.lastError
                          ? `最近故障：${engineHealth.reader.lastError}`
                          : engineHealth.reader?.baseUrl || 'https://r.jina.ai'}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: engineHealth.reader?.enabled ? theme.success : theme.textMuted,
                      }}
                    >
                      {engineHealth.reader?.enabled ? '已启用' : '已关闭'}
                    </Text>
                  </View>

                  <View style={styles.groupedRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.rowTitle, { color: theme.text }]}>
                        配图离线缓存
                      </Text>
                      <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                        已缓存 {engineHealth.imageCache?.count ?? 0} 张 ·{' '}
                        {((engineHealth.imageCache?.bytes ?? 0) / (1024 * 1024)).toFixed(1)} MB /{' '}
                        {Math.round((engineHealth.imageCache?.limitBytes ?? 209715200) / (1024 * 1024))} MB
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* 最近导入记录 */}
            <View style={styles.groupSection}>
              <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
                最近导入记录
              </Text>
              {ingestLogs.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 13, color: theme.textMuted }}>
                    本次会话暂无导入记录。切回「平台与导入」选择任意通道即可开始。
                  </Text>
                </View>
              ) : (
                <View
                  style={[
                    styles.groupedCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  {ingestLogs.map((log, idx) => {
                    const isLast = idx === ingestLogs.length - 1;
                    return (
                      <Pressable
                        key={log.id}
                        disabled={!log.docId}
                        onPress={() => {
                          if (log.docId) {
                            triggerTapHaptic();
                            router.push({
                              pathname: '/read/[id]',
                              params: { id: log.docId },
                            });
                          }
                        }}
                        style={({ pressed }) => [
                          styles.groupedRow,
                          !isLast && {
                            borderBottomWidth: 1,
                            borderBottomColor: theme.borderSubtle,
                          },
                          pressed && log.docId
                            ? { backgroundColor: theme.surfaceHover }
                            : null,
                        ]}
                      >
                        {log.status === 'success' ? (
                          <CheckCircle2 size={16} color={theme.success} />
                        ) : (
                          <AlertCircle size={16} color={theme.accent} />
                        )}
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text
                            style={[styles.rowTitle, { color: theme.text }]}
                            numberOfLines={1}
                          >
                            {log.title}
                          </Text>
                          <Text
                            style={[styles.rowSub, { color: theme.textMuted }]}
                            numberOfLines={1}
                          >
                            {log.createdAt} · {log.detail}
                          </Text>
                        </View>
                        {log.docId && (
                          <ChevronRight size={15} color={theme.textMuted} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 42,
  },
  scrollDesktop: {
    maxWidth: 740,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 28,
    paddingTop: 32,
  },
  pageHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  pageTitle: {
    fontSize: 27,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  pageSub: {
    fontSize: 12.5,
    marginTop: 3,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    gap: 24,
    borderBottomWidth: 1,
    marginBottom: 20,
  },
  tabItem: {
    paddingBottom: 10,
    position: 'relative',
  },
  tabLabel: {
    fontSize: 14,
  },
  tabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 2,
    borderRadius: 2,
  },
  tabBody: {
    gap: 24,
  },
  groupSection: {
    gap: 8,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    paddingHorizontal: 4,
  },
  groupedCard: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  groupedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13.5,
    paddingHorizontal: 14,
  },
  iconSquare: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
  },
  statusRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
});
