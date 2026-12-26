import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  BookOpenText,
  ChevronRight,
  ClipboardPaste,
  Compass,
  Link2,
  X,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { FONTS } from '@/theme/tokens';
import { DraggableSheet } from '@/components/ui/DraggableSheet';
import { BatchUrlSheet } from '@/components/ingest/BatchUrlSheet';
import { PdfArxivSheet } from '@/components/ingest/PdfArxivSheet';
import { QuickTextSheet } from '@/components/ingest/QuickTextSheet';
import { PlatformConnectSheet } from '@/components/sources/PlatformConnectSheet';
import { McpBridgeSheet } from '@/components/sources/McpBridgeSheet';
import { triggerTapHaptic } from '@/utils/haptics';

export const IngestModal: React.FC = () => {
  const {
    theme,
    ingestOpen,
    captureMode,
    activePlatformId,
    openCapture,
    closeIngest,
    ingestServerOnline,
  } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isCompact = width < 700;

  const [prefillTextUrl, setPrefillTextUrl] = useState('');

  if (!ingestOpen) return null;

  const handleClose = () => {
    setPrefillTextUrl('');
    closeIngest();
  };

  const showBackToLauncher =
    captureMode === 'batch_url' ||
    captureMode === 'pdf_arxiv' ||
    captureMode === 'quick_text';

  const launcherItems = [
    {
      key: 'batch_url' as const,
      title: '网页链接批量导入',
      desc: '粘贴多条微信 / X / 小红书 / 博客链接，自动识别平台并批量洗版入库',
      icon: Link2,
      badge: ingestServerOnline ? '真抓取已就绪' : '需本地引擎',
    },
    {
      key: 'pdf_arxiv' as const,
      title: 'PDF & arXiv 论文导入',
      desc: '上传本地 .pdf 文件或输入 arXiv 编号，流体化重排摆脱双栏缩放',
      icon: BookOpenText,
      badge: '论文 / PDF',
    },
    {
      key: 'quick_text' as const,
      title: '文本 / 分享口令快录',
      desc: '小红书强登录墙或微信纯文字转发时的零阻碍兜底入口',
      icon: ClipboardPaste,
      badge: '防风控兜底',
    },
  ];

  const renderInner = () => {
    if (captureMode === 'batch_url') {
      return (
        <BatchUrlSheet
          onClose={handleClose}
          onSwitchToText={(u) => {
            setPrefillTextUrl(u || '');
            openCapture('quick_text');
          }}
        />
      );
    }
    if (captureMode === 'pdf_arxiv') {
      return <PdfArxivSheet onClose={handleClose} />;
    }
    if (captureMode === 'quick_text') {
      return <QuickTextSheet initialUrl={prefillTextUrl} onClose={handleClose} />;
    }
    if (captureMode === 'platform_connect') {
      return (
        <PlatformConnectSheet
          key={activePlatformId}
          platformId={activePlatformId}
          onDone={handleClose}
        />
      );
    }
    if (captureMode === 'mcp_config') {
      return <McpBridgeSheet onDone={handleClose} />;
    }

    // 默认极简快速切入菜单（Launcher）
    return (
      <View style={styles.launcherWrap}>
        <View>
          <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
            快速收录
          </Text>
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            选择一种导入通道，平台账号绑定与 MCP 抓取配置已统一收口至「来源体系」
          </Text>
        </View>

        <View style={{ gap: 9 }}>
          {launcherItems.map((item) => {
            const Icon = item.icon;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  triggerTapHaptic();
                  openCapture(item.key);
                }}
                style={({ pressed }) => [
                  styles.entryCard,
                  {
                    backgroundColor: pressed ? theme.surfaceHover : theme.bg,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={[styles.entryIcon, { backgroundColor: theme.accentSoft }]}>
                  <Icon size={18} color={theme.accent} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.entryTitleRow}>
                    <Text style={[styles.entryTitle, { color: theme.text }]}>
                      {item.title}
                    </Text>
                    <View
                      style={[
                        styles.entryBadge,
                        { backgroundColor: theme.surfaceMuted },
                      ]}
                    >
                      <Text style={{ fontSize: 10.5, color: theme.textSecondary }}>
                        {item.badge}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={{
                      fontSize: 12,
                      color: theme.textSecondary,
                      lineHeight: 17.5,
                    }}
                  >
                    {item.desc}
                  </Text>
                </View>
                <ChevronRight size={16} color={theme.textMuted} />
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => {
            triggerTapHaptic();
            handleClose();
            router.push('/sources');
          }}
          style={[
            styles.sourcesBanner,
            { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
          ]}
        >
          <Compass size={16} color={theme.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text }}>
              前往「来源体系」管理平台账号与 MCP
            </Text>
            <Text style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 1 }}>
              绑定小红书 / X / 微信登录态、配置 MCP 抓取桥接与查看导入队列
            </Text>
          </View>
          <ChevronRight size={15} color={theme.textMuted} />
        </Pressable>
      </View>
    );
  };

  const sheetBody = (
    <View style={styles.bodyContainer}>
      <View style={styles.topActions}>
        {showBackToLauncher ? (
          <Pressable
            onPress={() => {
              triggerTapHaptic();
              openCapture('launcher');
            }}
            style={styles.backBtn}
            hitSlop={8}
          >
            <ArrowLeft size={15} color={theme.textSecondary} />
            <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>
              切换收录方式
            </Text>
          </Pressable>
        ) : (
          <View />
        )}
        {!isCompact && (
          <Pressable onPress={handleClose} hitSlop={10}>
            <X size={19} color={theme.textMuted} />
          </Pressable>
        )}
      </View>
      {renderInner()}
    </View>
  );

  if (isCompact) {
    return (
      <DraggableSheet
        visible={ingestOpen}
        onClose={handleClose}
        theme={theme}
        heightRatio={0.88}
        contentStyle={{ paddingHorizontal: 18, paddingBottom: 16 }}
      >
        {sheetBody}
      </DraggableSheet>
    );
  }

  return (
    <Modal
      visible={ingestOpen}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.dialog,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {sheetBody}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 18, 16, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 560,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  bodyContainer: {
    gap: 10,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 20,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  launcherWrap: {
    gap: 14,
    paddingBottom: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  sub: {
    fontSize: 12.5,
    marginTop: 4,
    lineHeight: 18,
  },
  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
  },
  entryIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  entryTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  entryBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  sourcesBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
});
