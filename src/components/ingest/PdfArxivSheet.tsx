import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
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
  BookOpenText,
  CheckCircle2,
  FileUp,
  Sparkles,
} from 'lucide-react-native';
import { KnowledgeDocument } from '@/domain/types';
import { useApp } from '@/store/AppContext';
import { ingestPdfViaServer, ingestUrlsViaServer } from '@/services/ingestClient';
import { FONTS } from '@/theme/tokens';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';

interface PdfArxivSheetProps {
  onClose: () => void;
}

export const PdfArxivSheet: React.FC<PdfArxivSheetProps> = ({ onClose }) => {
  const router = useRouter();
  const {
    theme,
    collections,
    ingestServerOnline,
    ingestServerUrl,
    addDocument,
    createDocFromUrl,
    recordIngestLog,
  } = useApp();

  const [mode, setMode] = useState<'arxiv' | 'pdf'>('arxiv');
  const [selectedColId, setSelectedColId] = useState('col-rl-reward');
  const [arxivInput, setArxivInput] = useState('');

  // 本地 PDF 状态
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfBase64, setPdfBase64] = useState('');
  const [pdfCustomTitle, setPdfCustomTitle] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdDoc, setCreatedDoc] = useState<KnowledgeDocument | null>(null);

  const normalizeArxivUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (/^\d{4}\.\d{4,5}(?:v\d+)?$/i.test(trimmed)) {
      return `https://arxiv.org/abs/${trimmed}`;
    }
    return trimmed;
  };

  const handlePickWebPdf = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setError('Android 真机端暂建议优先粘贴 arXiv 编号/链接；PC 端可直接点此选择本地 .pdf 文件上传解析。');
      return;
    }
    triggerTapHaptic();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        setError('单个 PDF 建议小于 8MB；大论文可直接填 arXiv 编号走 ar5iv HTML 流体化解析。');
        return;
      }
      setError(null);
      setPdfFileName(file.name);
      if (!pdfCustomTitle) {
        setPdfCustomTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPdfBase64(reader.result);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const handleImportArxiv = async () => {
    const url = normalizeArxivUrl(arxivInput);
    if (!url) return;
    triggerTapHaptic();
    setError(null);
    setCreatedDoc(null);
    setLoading(true);

    if (!ingestServerOnline) {
      setTimeout(() => {
        const doc = createDocFromUrl(url);
        const adjusted: KnowledgeDocument = {
          ...doc,
          collectionId: selectedColId || doc.collectionId,
          topic: collections.find((c) => c.id === selectedColId)?.name ?? doc.topic,
        };
        addDocument(adjusted);
        setCreatedDoc(adjusted);
        setLoading(false);
        recordIngestLog({
          kind: 'pdf',
          title: adjusted.title,
          target: url,
          status: 'success',
          detail: '离线演示模式生成双语论文阅读版',
          docId: adjusted.id,
        });
        triggerSuccessHaptic();
      }, 500);
      return;
    }

    try {
      const res = await ingestUrlsViaServer({
        urls: [url],
        collectionId: selectedColId || undefined,
        serverUrl: ingestServerUrl,
      });
      const doc = res.documents[0];
      if (!doc) throw new Error(res.errors[0]?.message || '未能获取 arXiv 论文');
      addDocument(doc);
      setCreatedDoc(doc);
      recordIngestLog({
        kind: 'pdf',
        title: doc.title,
        target: url,
        status: 'success',
        detail: `已从 arXiv / ar5iv 重排 ${doc.blocks.length} 个原生块`,
        docId: doc.id,
      });
      triggerSuccessHaptic();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'arXiv 导入失败';
      setError(msg);
      recordIngestLog({
        kind: 'pdf',
        title: url,
        target: url,
        status: 'error',
        detail: msg,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleImportLocalPdf = async () => {
    if (!pdfFileName) return;
    triggerTapHaptic();
    setError(null);
    setCreatedDoc(null);
    setLoading(true);

    const topic = collections.find((c) => c.id === selectedColId)?.name || 'RL & Reward';

    if (!ingestServerOnline) {
      const id = `local-pdf-${Date.now()}`;
      const doc: KnowledgeDocument = {
        id,
        collectionId: selectedColId || 'col-rl-reward',
        title: pdfCustomTitle.trim() || pdfFileName.replace(/\.pdf$/i, ''),
        subtitle: `本地 PDF「${pdfFileName}」已预建卡片（开启 npm run ingest-server 后将自动抽取正文文本层）。`,
        source: 'arxiv',
        sourceAccountLabel: `PDF 导入 · ${topic}`,
        originalUrl: `file://local/${encodeURIComponent(pdfFileName)}`,
        author: '本地 PDF',
        authorHandle: pdfFileName,
        savedAt: '刚刚导入',
        readingMinutes: 5,
        topic,
        tags: [topic, 'PDF'],
        mediaType: 'paper',
        coverFigureKey: 'arxiv_test_time',
        tldr: ['本地抓取引擎未启动，当前生成预览文档；启动后端后重新导入将完整提取正文段落。'],
        hasBilingual: false,
        progress: 0,
        status: 'unread',
        isTodayPick: true,
        blocks: [
          {
            id: `${id}-tip`,
            type: 'callout',
            title: `本地文件：${pdfFileName}`,
            items: [
              '运行 npm run ingest-server 后再导入此 PDF，服务端会自动解压 PDF 文本流并按自然段流体化重排。',
            ],
          },
        ],
      };
      addDocument(doc);
      setCreatedDoc(doc);
      setLoading(false);
      triggerSuccessHaptic();
      return;
    }

    try {
      const doc = await ingestPdfViaServer({
        fileName: pdfFileName,
        base64Data: pdfBase64,
        title: pdfCustomTitle.trim() || undefined,
        collectionId: selectedColId || undefined,
        serverUrl: ingestServerUrl,
      });
      addDocument(doc);
      setCreatedDoc(doc);
      recordIngestLog({
        kind: 'pdf',
        title: doc.title,
        target: pdfFileName,
        status: 'success',
        detail: `PDF 文本流解析完成 · ${doc.blocks.length} 个原生块`,
        docId: doc.id,
      });
      triggerSuccessHaptic();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF 解析失败';
      setError(msg);
      recordIngestLog({
        kind: 'pdf',
        title: pdfFileName,
        target: pdfFileName,
        status: 'error',
        detail: msg,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <BookOpenText size={18} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
              PDF &amp; arXiv 论文导入
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              摆脱手机双栏 PDF 缩放，自动流体化重排为单栏暖纸 / 中英对照精读版
            </Text>
          </View>
        </View>

        {/* 模式二选一 */}
        <View style={[styles.segWrap, { backgroundColor: theme.surfaceMuted }]}>
          {[
            { key: 'arxiv' as const, label: 'arXiv 编号 / 链接（流体最佳）' },
            { key: 'pdf' as const, label: '上传本地 .pdf 文件' },
          ].map((m) => {
            const active = mode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => {
                  triggerTapHaptic();
                  setMode(m.key);
                  setError(null);
                  setCreatedDoc(null);
                }}
                style={[styles.segBtn, active && { backgroundColor: theme.surface }]}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: active ? '600' : '500',
                    color: active ? theme.text : theme.textSecondary,
                  }}
                >
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 目标专辑 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {collections
            .filter((c) => c.group === 'study')
            .map((c) => {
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
                      fontWeight: active ? '600' : '500',
                      color: active ? '#FFFFFF' : theme.textSecondary,
                    }}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
        </ScrollView>

        {mode === 'arxiv' ? (
          <View style={{ gap: 10 }}>
            <TextInput
              value={arxivInput}
              onChangeText={setArxivInput}
              placeholder="输入 arXiv 编号或链接，如：2505.05470 或 https://arxiv.org/abs/2505.05470"
              placeholderTextColor={theme.textMuted}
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
            <View style={styles.sampleRow}>
              {[
                { label: 'Flow-GRPO (2505.05470)', val: '2505.05470' },
                { label: 'Test-Time Compute (2408.03314)', val: '2408.03314' },
              ].map((s) => (
                <Pressable
                  key={s.val}
                  onPress={() => setArxivInput(s.val)}
                  style={[
                    styles.chip,
                    { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ fontSize: 11.5, color: theme.textSecondary }}>
                    {s.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              disabled={loading || !arxivInput.trim()}
              onPress={handleImportArxiv}
              style={[
                styles.submitBtn,
                {
                  backgroundColor:
                    arxivInput.trim() && !loading ? theme.accent : theme.surfaceMuted,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Sparkles
                  size={15}
                  color={arxivInput.trim() ? '#FFFFFF' : theme.textMuted}
                />
              )}
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: '600',
                  color: arxivInput.trim() ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {loading ? '正在拉取 arXiv 与 ar5iv 结构...' : '解析并流体化导入'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Pressable
              onPress={handlePickWebPdf}
              style={[
                styles.dropZone,
                { backgroundColor: theme.bg, borderColor: theme.accent },
              ]}
            >
              <FileUp size={22} color={theme.accent} />
              <Text style={{ fontSize: 13.5, fontWeight: '600', color: theme.text }}>
                {pdfFileName ? `已选择：${pdfFileName}` : '点击选择本地 .pdf 文件（≤ 8MB）'}
              </Text>
              <Text style={{ fontSize: 11.5, color: theme.textMuted, textAlign: 'center' }}>
                本地 Node 引擎自动解压文本流重构为暖纸段落，绝不上传至第三方服务器
              </Text>
            </Pressable>

            <TextInput
              value={pdfCustomTitle}
              onChangeText={setPdfCustomTitle}
              placeholder="文章标题（可选，默认取文件名）"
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

            <Pressable
              disabled={loading || !pdfFileName}
              onPress={handleImportLocalPdf}
              style={[
                styles.submitBtn,
                {
                  backgroundColor:
                    pdfFileName && !loading ? theme.accent : theme.surfaceMuted,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Sparkles size={15} color={pdfFileName ? '#FFFFFF' : theme.textMuted} />
              )}
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: '600',
                  color: pdfFileName ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {loading ? '正在提取 PDF 正文并重排...' : '提取 PDF 正文入库'}
              </Text>
            </Pressable>
          </View>
        )}

        {error && (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.accentSoft, borderColor: theme.accent },
            ]}
          >
            <AlertCircle size={15} color={theme.accent} style={{ marginTop: 2 }} />
            <Text style={{ fontSize: 12.5, color: theme.accentText, flex: 1, lineHeight: 18 }}>
              {error}
            </Text>
          </View>
        )}

        {createdDoc && (
          <Pressable
            onPress={() => {
              onClose();
              router.push({ pathname: '/read/[id]', params: { id: createdDoc.id } });
            }}
            style={[
              styles.resultCard,
              { backgroundColor: theme.bg, borderColor: theme.success },
            ]}
          >
            <CheckCircle2 size={16} color={theme.success} />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: '700',
                  color: theme.text,
                  fontFamily: FONTS.serif,
                }}
              >
                {createdDoc.title}
              </Text>
              <Text style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 2 }}>
                已入库「{createdDoc.topic}」· 点击立即沉浸阅读
              </Text>
            </View>
            <ArrowRight size={15} color={theme.accent} />
          </Pressable>
        )}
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
  segWrap: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 7,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 5.5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12.5,
  },
  sampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  dropZone: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 11,
  },
  errorBox: {
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
});
