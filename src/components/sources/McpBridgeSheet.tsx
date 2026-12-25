import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Cpu, RefreshCw, Server, Wifi, WifiOff } from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { saveMcpBridgeConfig } from '@/services/ingestClient';
import { FONTS } from '@/theme/tokens';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';

interface McpBridgeSheetProps {
  onDone: () => void;
}

export const McpBridgeSheet: React.FC<McpBridgeSheetProps> = ({ onDone }) => {
  const {
    theme,
    ingestServerUrl,
    setIngestServerUrl,
    ingestServerOnline,
    serverDocCount,
    refreshEngineStatus,
    sourcesOverview,
    setSourcesOverview,
  } = useApp();

  const [serverDraft, setServerDraft] = useState(ingestServerUrl);
  const [testingEngine, setTestingEngine] = useState(false);

  const [mcpEnabled, setMcpEnabled] = useState(sourcesOverview.mcp.enabled);
  const [providerName, setProviderName] = useState(sourcesOverview.mcp.providerName);
  const [endpointUrl, setEndpointUrl] = useState(sourcesOverview.mcp.endpointUrl);
  const [preferMcpForWeb, setPreferMcpForWeb] = useState(
    sourcesOverview.mcp.preferMcpForWeb
  );
  const [savingMcp, setSavingMcp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleTestServer = async () => {
    triggerTapHaptic();
    setNotice(null);
    setError(null);
    setTestingEngine(true);
    setIngestServerUrl(serverDraft);
    const ok = await refreshEngineStatus(serverDraft.trim());
    setTestingEngine(false);
    if (ok) {
      setNotice('已成功连接本地多平台抓取引擎（支持防盗链图片代理与持久化）。');
      triggerSuccessHaptic();
    } else {
      setError('未能连接到该地址，请确认电脑端已运行 npm run ingest-server 且手机与电脑在同一局域网。');
    }
  };

  const handleSaveMcp = async () => {
    triggerTapHaptic();
    setNotice(null);
    setError(null);
    if (mcpEnabled && !endpointUrl.trim()) {
      setError('开启 MCP 抓取通道时请填写本地或远程 HTTP 桥接端点地址');
      return;
    }

    if (!ingestServerOnline) {
      setSourcesOverview({
        ...sourcesOverview,
        mcp: {
          enabled: mcpEnabled,
          providerName: providerName.trim() || '自定义 MCP 抓取桥接',
          endpointUrl: endpointUrl.trim(),
          preferMcpForWeb,
          updatedAt: '刚刚（待同步）',
        },
      });
      setNotice('已在前端记录 MCP 配置；启动本地抓取服务后点击保存将持久化生效。');
      return;
    }

    setSavingMcp(true);
    try {
      const next = await saveMcpBridgeConfig({
        enabled: mcpEnabled,
        providerName: providerName.trim() || '自定义 MCP 抓取桥接',
        endpointUrl: endpointUrl.trim(),
        preferMcpForWeb,
        serverUrl: ingestServerUrl,
      });
      setSourcesOverview(next);
      setNotice('MCP 抓取桥接配置已保存并立即生效。');
      triggerSuccessHaptic();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存 MCP 配置失败');
    } finally {
      setSavingMcp(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <Cpu size={18} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
              本地引擎 &amp; MCP 抓取通道
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              统一管理本地 Node 抓取服务地址与外部 MCP（如 Firecrawl）Markdown 抓取桥接
            </Text>
          </View>
        </View>

        {/* 区块 A：本地引擎连接 */}
        <View
          style={[
            styles.blockCard,
            { backgroundColor: theme.bg, borderColor: theme.border },
          ]}
        >
          <View style={styles.blockHead}>
            <Server size={14} color={theme.accent} />
            <Text style={[styles.blockTitle, { color: theme.text }]}>
              本地抓取引擎（默认 :8787）
            </Text>
            <View style={styles.statusBadge}>
              {ingestServerOnline ? (
                <Wifi size={12} color={theme.success} />
              ) : (
                <WifiOff size={12} color={theme.textMuted} />
              )}
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: '600',
                  color: ingestServerOnline ? theme.success : theme.textMuted,
                }}
              >
                {ingestServerOnline ? `在线 · ${serverDocCount} 篇` : '离线'}
              </Text>
            </View>
          </View>

          <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
            手机端与电脑连同一 Wi-Fi 时，可将下方改为电脑局域网 IP（如 http://192.168.1.8:8787）。
          </Text>

          <View style={styles.rowInput}>
            <TextInput
              value={serverDraft}
              onChangeText={setServerDraft}
              placeholder="http://localhost:8787"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.text,
                  fontFamily: FONTS.mono,
                },
              ]}
            />
            <Pressable
              onPress={handleTestServer}
              style={[styles.smallBtn, { backgroundColor: theme.accent }]}
            >
              {testingEngine ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <RefreshCw size={12.5} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600' }}>
                    检测重连
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>

        {/* 区块 B：MCP 抓取桥接 */}
        <View
          style={[
            styles.blockCard,
            { backgroundColor: theme.bg, borderColor: theme.border },
          ]}
        >
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                启用外部 MCP 抓取通道
              </Text>
              <Text style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 2 }}>
                直抓正文失败或遇强动态渲染页面时，自动走 MCP Bridge 提取干净 Markdown
              </Text>
            </View>
            <Switch
              value={mcpEnabled}
              onValueChange={(v) => {
                triggerTapHaptic();
                setMcpEnabled(v);
              }}
              trackColor={{ false: theme.border, true: theme.accent }}
              thumbColor="#FFFFFF"
            />
          </View>

          <TextInput
            value={providerName}
            onChangeText={setProviderName}
            placeholder="通道名称（如：Firecrawl MCP Bridge）"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          <TextInput
            value={endpointUrl}
            onChangeText={setEndpointUrl}
            placeholder="HTTP 桥接端点（如：http://localhost:3002/v1/scrape）"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                color: theme.text,
                fontFamily: FONTS.mono,
              },
            ]}
          />

          <View style={styles.switchRow}>
            <Text style={{ fontSize: 12.5, color: theme.textSecondary, flex: 1 }}>
              普通技术博客优先走 MCP 提取（关闭则仅在直抓失败时回退）
            </Text>
            <Switch
              value={preferMcpForWeb}
              onValueChange={(v) => {
                triggerTapHaptic();
                setPreferMcpForWeb(v);
              }}
              trackColor={{ false: theme.border, true: theme.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {notice && (
          <View
            style={[
              styles.msgBox,
              { backgroundColor: theme.successSoft, borderColor: theme.success },
            ]}
          >
            <Text style={{ fontSize: 12.5, color: theme.success }}>{notice}</Text>
          </View>
        )}

        {error && (
          <View
            style={[
              styles.msgBox,
              { backgroundColor: theme.accentSoft, borderColor: theme.accent },
            ]}
          >
            <Text style={{ fontSize: 12.5, color: theme.accentText }}>{error}</Text>
          </View>
        )}

        <Pressable
          disabled={savingMcp}
          onPress={handleSaveMcp}
          style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
        >
          {savingMcp ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>保存 MCP 通道配置</Text>
          )}
        </Pressable>

        <Pressable onPress={onDone} style={{ alignSelf: 'center', paddingVertical: 4 }}>
          <Text style={{ fontSize: 12.5, color: theme.textMuted }}>完成并返回</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  wrap: {
    gap: 13,
    paddingBottom: 8,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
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
  blockCard: {
    borderWidth: 1,
    borderRadius: 13,
    padding: 13,
    gap: 10,
  },
  blockHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  blockTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    flex: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowInput: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 12.5,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    borderRadius: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  msgBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  primaryBtn: {
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
