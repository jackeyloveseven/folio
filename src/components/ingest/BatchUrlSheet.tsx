import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Link2,
  Sparkles,
} from 'lucide-react-native';
import { KnowledgeDocument, SourcePlatform } from '@/domain/types';
import { useApp } from '@/store/AppContext';
import { ingestUrlsViaServer } from '@/services/ingestClient';
import { FONTS, SOURCE_META } from '@/theme/tokens';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';

interface BatchUrlSheetProps {
  onClose: () => void;
  onSwitchToText: (prefillUrl?: string) => void;
}

function sniffSource(url: string): SourcePlatform {
  const lower = url.toLowerCase();
  if (lower.includes('xiaohongshu') || lower.includes('xhslink')) return 'xiaohongshu';
  if (lower.includes('x.com/') || lower.includes('twitter.com/')) return 'x_thread';
  if (lower.includes('mp.weixin.qq.com')) return 'wechat';
  if (lower.includes('arxiv.org')) return 'arxiv';
  return 'blog';
}

const SAMPLE_BATCH = [
  'https://arxiv.org/abs/2505.05470',
  'https://www.anthropic.com/engineering/building-effective-agents',
].join('\n');

export const BatchUrlSheet: React.FC<BatchUrlSheetProps> = ({
  onClose,
  onSwitchToText,
}) => {
  const router = useRouter();
  const {
    theme,
    collections,
    ingestServerOnline,
    ingestServerUrl,
    addDocuments,
    addDocument,
    createDocFromUrl,
    recordIngestLog,
  } = useApp();

  const [urlInput, setUrlInput] = useState('');
  const [selectedColId, setSelectedColId] = useState('');
  const [running, setRunning] = useState(false);
  const [createdDocs, setCreatedDocs] = useState<KnowledgeDocument[]>([]);
  const [errorList, setErrorList] = useState<Array<{ url: string; message: string }>>([]);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const parsedUrls = useMemo(() => {
    const matches = urlInput.match(/https?:\/\/[^\s"'<>\]）），。；;]+/gi) ?? [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of matches) {
      const cleaned = raw.replace(/[.,;:!?)\]}]+$/, '');
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
      }
    }
    return out;
  }, [urlInput]);

  const handleRun = async (forceOfflineDemo = false) => {
    if (parsedUrls.length === 0) return;
    triggerTapHaptic();
    setFatalError(null);
    setErrorList([]);
    setCreatedDocs([]);
    setRunning(true);

    if (forceOfflineDemo || !ingestServerOnline) {
      setTimeout(() => {
        const docs = parsedUrls.map((u) => {
          const base = createDocFromUrl(u);
          const adjusted: KnowledgeDocument = selectedColId
            ? {
                ...base,
                collectionId: selectedColId,
                topic:
                  collections.find((c) => c.id === selectedColId)?.name ?? base.topic,
              }
            : base;
          addDocument(adjusted);
          recordIngestLog({
            kind: 'url',
            title: adjusted.title,
            target: u,
            status: 'success',
            detail: '离线演示模式重构入库',
            docId: adjusted.id,
          });
          return adjusted;
        });
        setCreatedDocs(docs);
        setRunning(false);
        triggerSuccessHaptic();
      }, 650);
      return;
    }

    try {
      const res = await ingestUrlsViaServer({
        urls: parsedUrls,
        collectionId: selectedColId || undefined,
        serverUrl: ingestServerUrl,
      });
      addDocuments(res.documents);
      setCreatedDocs(res.documents);
      setErrorList(res.errors);
      res.documents.forEach((doc) =>
        recordIngestLog({
          kind: 'url',
          title: doc.title,
          target: doc.originalUrl,
          status: 'success',
          detail: `提取 ${doc.blocks.length} 个原生块 → ${doc.topic}`,
          docId: doc.id,
        })
      );
      res.errors.forEach((err) =>
        recordIngestLog({
          kind: 'url',
          title: err.url.slice(0, 42),
          target: err.url,
          status: 'error',
          detail: err.message,
        })
      );
      triggerSuccessHaptic();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '批量抓取失败';
      setFatalError(msg);
      recordIngestLog({
        kind: 'url',
        title: parsedUrls[0].slice(0, 42),
        target: parsedUrls[0],
        status: 'error',
        detail: msg,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <Link2 size={18} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
              网页链接批量导入
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              支持整段粘贴微信文件传输助手聊天记录、小红书口令或多条网页链接，自动提取去重并归入专辑
            </Text>
          </View>
        </View>

        {/* 目标专辑 */}
        <View style={{ gap: 6 }}>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            归入专辑（留空自动识别归类）：
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            <Pressable
              onPress={() => setSelectedColId('')}
              style={[
                styles.chip,
                {
                  backgroundColor: selectedColId === '' ? theme.accent : theme.surfaceMuted,
                  borderColor: selectedColId === '' ? theme.accent : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: selectedColId === '' ? '#FFFFFF' : theme.textSecondary,
                }}
              >
                自动归类
              </Text>
            </Pressable>
            {collections.map((c) => {
              const active = selectedColId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setSelectedColId(c.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.accent : theme.surfaceMuted,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: active ? '#FFFFFF' : theme.textSecondary,
                      fontWeight: active ? '600' : '500',
                    }}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* 多行输入 */}
        <View style={{ gap: 6 }}>
          <View style={styles.inputHead}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              已识别 {parsedUrls.length} 条有效链接
            </Text>
            <Pressable onPress={() => setUrlInput(SAMPLE_BATCH)}>
              <Text style={{ fontSize: 12, color: theme.accent, fontWeight: '600' }}>
                填入 2 条公网测试链接
              </Text>
            </Pressable>
          </View>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder={
              'https://mp.weixin.qq.com/s/...\nhttps://x.com/user/status/...\nhttps://www.xiaohongshu.com/explore/...\nhttps://arxiv.org/abs/2505.05470'
            }
            placeholderTextColor={theme.textMuted}
            multiline
            style={[
              styles.textarea,
              {
                backgroundColor: theme.bg,
                borderColor: theme.border,
                color: theme.text,
                fontFamily: FONTS.mono,
              },
            ]}
          />
        </View>

        {/* 识别队列预览 */}
        {parsedUrls.length > 0 && createdDocs.length === 0 && (
          <View
            style={[
              styles.queuePreview,
              { backgroundColor: theme.bg, borderColor: theme.border },
            ]}
          >
            {parsedUrls.slice(0, 6).map((u, idx) => {
              const src = sniffSource(u);
              const meta = SOURCE_META[src];
              return (
                <View key={`${u}-${idx}`} style={styles.queueRow}>
                  <View style={[styles.srcPill, { backgroundColor: meta.tint }]}>
                    <Text style={styles.srcPillText}>{meta.short}</Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 11.5,
                      color: theme.textSecondary,
                      flex: 1,
                      fontFamily: FONTS.mono,
                    }}
                    numberOfLines={1}
                  >
                    {u}
                  </Text>
                </View>
              );
            })}
            {parsedUrls.length > 6 && (
              <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                另有 {parsedUrls.length - 6} 条待处理...
              </Text>
            )}
          </View>
        )}

        {/* 错误提示 */}
        {fatalError && (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.accentSoft, borderColor: theme.accent },
            ]}
          >
            <AlertCircle size={15} color={theme.accent} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: theme.accentText, lineHeight: 18 }}>
                {fatalError}
              </Text>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Pressable onPress={() => onSwitchToText(parsedUrls[0])}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.accent }}>
                    改用文本快录 →
                  </Text>
                </Pressable>
                <Pressable onPress={() => handleRun(true)}>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    离线演示预览
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* 成功结果卡片 */}
        {createdDocs.length > 0 && (
          <View
            style={[
              styles.resultBox,
              { backgroundColor: theme.bg, borderColor: theme.success },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={16} color={theme.success} />
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.text }}>
                成功入库 {createdDocs.length} 篇（点击直接沉浸阅读）
              </Text>
            </View>
            {createdDocs.map((doc) => (
              <Pressable
                key={doc.id}
                onPress={() => {
                  onClose();
                  router.push({ pathname: '/read/[id]', params: { id: doc.id } });
                }}
                style={[
                  styles.resultItem,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: '600',
                      color: theme.text,
                      fontFamily: FONTS.serif,
                    }}
                    numberOfLines={1}
                  >
                    {doc.title}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 2 }}>
                    {doc.sourceAccountLabel} · {doc.blocks.length} 个原生块
                  </Text>
                </View>
                <ArrowRight size={14} color={theme.accent} />
              </Pressable>
            ))}
            {errorList.length > 0 && (
              <Text style={{ fontSize: 11.5, color: theme.accentText }}>
                有 {errorList.length} 条未抓通（已记入「来源」导入队列，可一键转文本快录）。
              </Text>
            )}
          </View>
        )}

        <Pressable
          disabled={running || parsedUrls.length === 0}
          onPress={() => handleRun(false)}
          style={[
            styles.submitBtn,
            {
              backgroundColor:
                parsedUrls.length > 0 && !running ? theme.accent : theme.surfaceMuted,
            },
          ]}
        >
          {running ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Sparkles
              size={15}
              color={parsedUrls.length > 0 ? '#FFFFFF' : theme.textMuted}
            />
          )}
          <Text
            style={{
              fontSize: 14,
              fontWeight: '600',
              color: parsedUrls.length > 0 ? '#FFFFFF' : theme.textMuted,
            }}
          >
            {running
              ? `正在批量提取与重排（${parsedUrls.length} 条）...`
              : ingestServerOnline
              ? `真实抓取并入库（${parsedUrls.length} 条）`
              : `离线演示导入（${parsedUrls.length} 条）`}
          </Text>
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
  label: {
    fontSize: 12,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 5.5,
  },
  inputHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 108,
    fontSize: 12.5,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  queuePreview: {
    borderWidth: 1,
    borderRadius: 11,
    padding: 10,
    gap: 7,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  srcPill: {
    width: 20,
    height: 20,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  srcPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    padding: 11,
  },
  resultBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 11,
  },
});
