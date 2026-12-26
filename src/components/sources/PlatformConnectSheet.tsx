import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react-native';
import { PlatformAccountId } from '@/domain/types';
import { useApp } from '@/store/AppContext';
import { savePlatformSourceConfig, testPlatformSourceConnection } from '@/services/ingestClient';
import { FONTS, SOURCE_META } from '@/theme/tokens';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';

interface PlatformConnectSheetProps {
  platformId: PlatformAccountId;
  onDone: () => void;
}

const PLATFORM_GUIDE: Record<
  PlatformAccountId,
  {
    title: string;
    subtitle: string;
    modes: { id: string; label: string; desc: string }[];
    credLabel: string;
    credPlaceholder: string;
    howToGet: string;
  }
> = {
  xiaohongshu: {
    title: '连接小红书收藏夹',
    subtitle: '用于穿透小红书网页登录墙，拉取高清多图与完整图文正文',
    modes: [
      {
        id: 'cookie',
        label: '本机浏览器 Cookie 绑定（推荐）',
        desc: '仅保存在你电脑本地 server/data/sources.local.json，抓取小红书原链接时自动携带，永不上传任何第三方。',
      },
      {
        id: 'clip_fallback',
        label: '仅使用分享口令 / 文本快录',
        desc: '零账号绑定风险，手机端复制分享文案粘贴进「文本快录」即可秒入库。',
      },
    ],
    credLabel: '小红书网页版 Cookie（可选，仅存本机）',
    credPlaceholder: '在浏览器登录 xiaohongshu.com → F12 Network 任意请求复制 Cookie 请求头...',
    howToGet: '提示：只存本机且已被 .gitignore 排除；保存后不会在界面明文回显。',
  },
  x_thread: {
    title: '连接 X (Twitter) 书签与推文',
    subtitle: '公开推文与长串默认零登录直抓；绑定会话后可用于后续书签批量同步',
    modes: [
      {
        id: 'fxtwitter_public',
        label: '公开链接直抓（零登录，已默认就绪）',
        desc: '经 FxTwitter 接口直接拉取完整正文、引用推文与高清配图，无需登录 X 账号。',
      },
      {
        id: 'bookmark_cookie',
        label: '绑定 X Bookmarks 会话凭据',
        desc: '为二期「书签一键批量导出」预留本机登录态，凭据仅落盘本机。',
      },
    ],
    credLabel: 'X 网页版 auth_token / Cookie（可选）',
    credPlaceholder: '仅在需要同步私密书签时填写，普通公开推文无需填写...',
    howToGet: '公开推文直接切到「网页链接批量导入」即可开箱抓通。',
  },
  wechat: {
    title: '连接微信公众号与转发文章',
    subtitle: '已内置微信 Referer 图片防盗链代理，彻底告别裂图与营销模板噪点',
    modes: [
      {
        id: 'link_proxy',
        label: '公众号链接直抓 + 防盗链图片代理（已就绪）',
        desc: '把微信「文件传输助手」里转发给电脑的 mp.weixin.qq.com 链接批量粘贴进来即可完整洗版。',
      },
      {
        id: 'desktop_clip',
        label: '电脑微信转发助手协同',
        desc: '配合后续 PC 剪贴板监听，复制公众号链接自动入队抓取。',
      },
    ],
    credLabel: '备注标签（如：我的微信学习收藏）',
    credPlaceholder: '可选，用于标识该来源分组',
    howToGet: '微信公众号公开文章无需 Cookie，直接粘贴链接即可完整抓取正文与配图。',
  },
};

export const PlatformConnectSheet: React.FC<PlatformConnectSheetProps> = ({
  platformId,
  onDone,
}) => {
  const {
    theme,
    sourcesOverview,
    setSourcesOverview,
    ingestServerOnline,
    ingestServerUrl,
    syncAccount,
    recordIngestLog,
  } = useApp();

  const guide = PLATFORM_GUIDE[platformId];
  const current = sourcesOverview[platformId];
  const meta = SOURCE_META[platformId];

  const [mode, setMode] = useState(current.mode || guide.modes[0].id);
  const [accountHint, setAccountHint] = useState(current.accountHint || '');
  const [credentialInput, setCredentialInput] = useState('');
  const [extraInput, setExtraInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    triggerTapHaptic();
    setError(null);
    setFeedback(null);

    if (!ingestServerOnline) {
      // 离线本地状态更新
      setSourcesOverview({
        ...sourcesOverview,
        [platformId]: {
          ...current,
          connected: true,
          mode,
          accountHint: accountHint.trim() || `${meta.label}（本地配置已记录）`,
          hasCredential: Boolean(credentialInput.trim() || current.hasCredential),
          updatedAt: '刚刚（离线）',
        },
      });
      setFeedback('已在前端记录模式；启动 npm run ingest-server 后再保存即可写入本机抓取服务。');
      triggerSuccessHaptic();
      return;
    }

    setSaving(true);
    try {
      const next = await savePlatformSourceConfig({
        target: platformId,
        mode,
        accountHint: accountHint.trim() || undefined,
        cookie:
          platformId === 'x_thread'
            ? extraInput.trim() || undefined
            : credentialInput.trim() || undefined,
        bearerToken: platformId === 'x_thread' ? credentialInput.trim() || undefined : undefined,
        rssUrls: platformId === 'wechat' ? extraInput.trim() : undefined,
        serverUrl: ingestServerUrl,
      });
      setSourcesOverview(next);
      setCredentialInput('');
      setExtraInput('');
      setFeedback('配置已安全保存至本机 server/data/sources.local.json（明文凭据不回显）。');
      triggerSuccessHaptic();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    triggerTapHaptic();
    setError(null);
    setFeedback(null);
    if (!ingestServerOnline) {
      setError('本地引擎未连接，请先运行 npm run ingest-server 后再测试连通性。');
      return;
    }
    setTesting(true);
    try {
      const res = await testPlatformSourceConnection({
        target: platformId,
        serverUrl: ingestServerUrl,
      });
      if (res.sources) setSourcesOverview(res.sources);
      if (res.ok) {
        triggerSuccessHaptic();
        setFeedback(res.message);
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '测试失败');
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = async () => {
    triggerTapHaptic();
    setError(null);
    setFeedback(null);
    if (!ingestServerOnline) {
      setSourcesOverview({
        ...sourcesOverview,
        [platformId]: {
          ...current,
          connected: false,
          hasCredential: false,
          accountHint: '已断开连接',
          updatedAt: '刚刚',
        },
      });
      return;
    }
    setSaving(true);
    try {
      const next = await savePlatformSourceConfig({
        target: platformId,
        disconnect: true,
        serverUrl: ingestServerUrl,
      });
      setSourcesOverview(next);
      setFeedback('已清除本机保存的该平台登录凭据。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '断开失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    triggerTapHaptic();
    setSyncing(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await syncAccount(platformId);
      if (!result.online) {
        setError(result.message || '本地引擎未连接');
        recordIngestLog({
          kind: 'sync',
          title: `${meta.label} 同步失败`,
          target: meta.label,
          status: 'error',
          detail: result.message || '本地引擎未连接',
        });
        return;
      }
      recordIngestLog({
        kind: 'sync',
        title: `${meta.label} 平台同步`,
        target: meta.label,
        status: 'success',
        detail: result.message || `新增 ${result.added} 篇，当前共 ${result.serverCount} 篇收录`,
      });
      triggerSuccessHaptic();
      setFeedback(
        result.message ||
          (result.added > 0
            ? `已同步 ${result.added} 篇新收录到「今日轻读」。`
            : `同步完成（共 ${result.serverCount} 篇收录），暂无新增内容。`)
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '同步失败';
      setError(msg);
      recordIngestLog({
        kind: 'sync',
        title: `${meta.label} 同步未完成`,
        target: meta.label,
        status: 'error',
        detail: msg,
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 490 }}>
      <View style={styles.wrap}>
        {/* 平台头 */}
        <View style={styles.headRow}>
          <View style={[styles.badgeDot, { backgroundColor: meta.tint }]}>
            <Text style={styles.badgeText}>{meta.short}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
              {guide.title}
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>{guide.subtitle}</Text>
          </View>
        </View>

        {/* 当前状态条 */}
        <View
          style={[
            styles.statusStrip,
            {
              backgroundColor: theme.bg,
              borderColor: current.connected ? theme.success : theme.border,
            },
          ]}
        >
          <ShieldCheck
            size={15}
            color={current.connected ? theme.success : theme.textMuted}
          />
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: '600',
                color: current.connected ? theme.success : theme.textSecondary,
              }}
            >
              {current.connected ? '当前状态：已连接可用' : '当前状态：尚未绑定登录态'}
              {current.hasCredential ? ' · 已安全存有本机凭据' : ''}
            </Text>
            <Text style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 2 }}>
              {current.accountHint}
            </Text>
          </View>
        </View>

        {/* 选择采集方式 */}
        <View style={{ gap: 8 }}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
            第一步 · 选择接入方式
          </Text>
          {guide.modes.map((m) => {
            const active = mode === m.id;
            return (
              <Pressable
                key={m.id}
                onPress={() => {
                  triggerTapHaptic();
                  setMode(m.id);
                }}
                style={[
                  styles.modeCard,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.bg,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <View style={styles.modeHead}>
                  <CheckCircle2
                    size={15}
                    color={active ? theme.accent : theme.border}
                  />
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: '600',
                      color: active ? theme.accentText : theme.text,
                      flex: 1,
                    }}
                  >
                    {m.label}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
                  {m.desc}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 账号备注 & 本机凭据输入 */}
        <View style={{ gap: 8 }}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
            第二步 · 配置本机连接信息
          </Text>
          <TextInput
            value={accountHint}
            onChangeText={setAccountHint}
            placeholder={`账号备注（如：我的 ${meta.label} 学习号）`}
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: theme.bg,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          {platformId === 'xiaohongshu' && (
            <>
              <View style={styles.credLabelRow}>
                <KeyRound size={12.5} color={theme.textMuted} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {guide.credLabel}
                </Text>
              </View>
              <TextInput
                value={credentialInput}
                onChangeText={setCredentialInput}
                placeholder={guide.credPlaceholder}
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    color: theme.text,
                    fontFamily: FONTS.mono,
                  },
                ]}
              />
            </>
          )}

          {platformId === 'x_thread' && (
            <>
              <View style={styles.credLabelRow}>
                <KeyRound size={12.5} color={theme.textMuted} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  X API v2 Bearer Token（推荐，用于自动同步本人书签）
                </Text>
              </View>
              <TextInput
                value={credentialInput}
                onChangeText={setCredentialInput}
                placeholder="填写含 bookmark.read 权限的 Bearer Token（可选）..."
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    color: theme.text,
                    fontFamily: FONTS.mono,
                  },
                ]}
              />
              <View style={styles.credLabelRow}>
                <KeyRound size={12.5} color={theme.textMuted} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  X 网页版 Cookie（可选：auth_token=...; ct0=...）
                </Text>
              </View>
              <TextInput
                value={extraInput}
                onChangeText={setExtraInput}
                placeholder="仅需标识网页登录态时填写，普通公开推文无需填写..."
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    color: theme.text,
                    fontFamily: FONTS.mono,
                  },
                ]}
              />
            </>
          )}

          {platformId === 'wechat' && (
            <>
              <View style={styles.credLabelRow}>
                <KeyRound size={12.5} color={theme.textMuted} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  公众号 RSS 订阅源（WeWe-RSS / RSSHub，每行一条{current.rssCount ? ` · 已配 ${current.rssCount} 条` : ''}）
                </Text>
              </View>
              <TextInput
                value={extraInput}
                onChangeText={setExtraInput}
                placeholder="https://your-wewe-rss.example/feeds/all.atom"
                placeholderTextColor={theme.textMuted}
                multiline
                numberOfLines={3}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    color: theme.text,
                    fontFamily: FONTS.mono,
                    minHeight: 68,
                    textAlignVertical: 'top',
                  },
                ]}
              />
              <View style={styles.credLabelRow}>
                <KeyRound size={12.5} color={theme.textMuted} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  微信 Cookie（可选，遇「环境异常」登录墙时填写）
                </Text>
              </View>
              <TextInput
                value={credentialInput}
                onChangeText={setCredentialInput}
                placeholder="从已登录 mp.weixin.qq.com 复制 Cookie（可选）..."
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    color: theme.text,
                    fontFamily: FONTS.mono,
                  },
                ]}
              />
            </>
          )}

          <View style={styles.privacyRow}>
            <Lock size={12} color={theme.textMuted} />
            <Text style={{ fontSize: 11.5, color: theme.textMuted, flex: 1 }}>
              {guide.howToGet}
            </Text>
          </View>
        </View>

        {feedback && (
          <View
            style={[
              styles.msgBox,
              { backgroundColor: theme.successSoft, borderColor: theme.success },
            ]}
          >
            <Text style={{ fontSize: 12.5, color: theme.success, lineHeight: 18 }}>
              {feedback}
            </Text>
          </View>
        )}

        {error && (
          <View
            style={[
              styles.msgBox,
              { backgroundColor: theme.accentSoft, borderColor: theme.accent },
            ]}
          >
            <Text style={{ fontSize: 12.5, color: theme.accentText, lineHeight: 18 }}>
              {error}
            </Text>
          </View>
        )}

        {/* 底部操作按钮组 */}
        <View style={styles.actionsRow}>
          <Pressable
            disabled={saving}
            onPress={handleSave}
            style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>保存本机连接配置</Text>
            )}
          </Pressable>

          <View style={styles.secondaryRow}>
            <Pressable
              onPress={handleTest}
              disabled={testing || saving || syncing}
              style={[
                styles.outlineBtn,
                { borderColor: theme.border, backgroundColor: theme.bg },
              ]}
            >
              {testing ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <ShieldCheck size={13} color={theme.accent} />
              )}
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: theme.text }}>
                {testing ? '检测中…' : '测试连接'}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleSync}
              disabled={syncing || saving || testing}
              style={[
                styles.outlineBtn,
                { borderColor: theme.border, backgroundColor: theme.bg },
              ]}
            >
              {syncing ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <RefreshCw size={13} color={theme.accent} />
              )}
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: theme.text }}>
                {syncing ? '同步中…' : '立即同步收藏'}
              </Text>
            </Pressable>

            {current.connected && (
              <Pressable
                onPress={handleDisconnect}
                style={[
                  styles.outlineBtn,
                  { borderColor: theme.border, backgroundColor: theme.bg, flex: 0.72 },
                ]}
              >
                <Unlink size={13} color={theme.textMuted} />
                <Text style={{ fontSize: 12.5, color: theme.textMuted }}>清除</Text>
              </Pressable>
            )}
          </View>

          <Pressable onPress={onDone} style={{ alignSelf: 'center', paddingVertical: 4 }}>
            <Text style={{ fontSize: 12.5, color: theme.textMuted }}>返回来源体系</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  wrap: {
    gap: 14,
    paddingBottom: 8,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  badgeDot: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  sub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    borderWidth: 1,
    borderRadius: 11,
    padding: 11,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  modeCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 5,
  },
  modeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  credLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    fontSize: 12.5,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  msgBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  actionsRow: {
    gap: 9,
    marginTop: 2,
  },
  primaryBtn: {
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9.5,
  },
});
