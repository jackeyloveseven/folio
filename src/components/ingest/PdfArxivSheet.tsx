import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  FileText,
  FileUp,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { KnowledgeDocument } from '@/domain/types';
import { useApp } from '@/store/AppContext';
import { ingestPdfViaServer, ingestUrlsViaServer } from '@/services/ingestClient';
import { FONTS } from '@/theme/tokens';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';

interface PdfArxivSheetProps {
  onClose: () => void;
}

interface PdfQueueItem {
  id: string;
  fileName: string;
  sizeKB: number;
  base64Data: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  doc?: KnowledgeDocument;
  error?: string;
}

function extractArxivSpecs(raw: string): { id: string; url: string }[] {
  const specs: { id: string; url: string }[] = [];
  const seen = new Set<string>();
  const matches =
    raw.match(
      /(?:https?:\/\/arxiv\.org\/(?:abs|pdf|html)\/|arXiv:)?(\d{4}\.\d{4,5}(?:v\d+)?)/gi
    ) ?? [];
  for (const m of matches) {
    const idMatch = m.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (seen.has(id)) continue;
    seen.add(id);
    specs.push({ id, url: `https://arxiv.org/abs/${id}` });
    if (specs.length >= 20) break;
  }
  return specs;
}

export const PdfArxivSheet: React.FC<PdfArxivSheetProps> = ({ onClose }) => {
  const router = useRouter();
  const {
    theme,
    collections,
    ingestServerOnline,
    ingestServerUrl,
    addDocument,
    addDocuments,
    recordIngestLog,
  } = useApp();

  const [mode, setMode] = useState<'arxiv' | 'pdf'>('arxiv');
  const [selectedColId, setSelectedColId] = useState('');
  const [arxivInput, setArxivInput] = useState('');

  // 批量本地 PDF 队列状态
  const [pdfQueue, setPdfQueue] = useState<PdfQueueItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const dropZoneRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const nextIdRef = useRef(1);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdDocs, setCreatedDocs] = useState<KnowledgeDocument[]>([]);
  const [errorList, setErrorList] = useState<{ url: string; message: string }[]>([]);

  const parsedArxiv = useMemo(() => extractArxivSpecs(arxivInput), [arxivInput]);

  const appendPdfFiles = (files: File[]) => {
    const pdfs = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (pdfs.length === 0) {
      setError('请选择或拖入 .pdf 格式文件。');
      return;
    }
    const oversized = pdfs.filter((f) => f.size > 8 * 1024 * 1024);
    const valid = pdfs.filter((f) => f.size <= 8 * 1024 * 1024).slice(0, 20);
    if (oversized.length > 0) {
      setError(
        `${oversized.map((f) => f.name).join('、')} 超过 8MB 上限已跳过；大论文建议直接粘 arXiv 编号走 ar5iv 流体解析。`
      );
    } else {
      setError(null);
    }

    valid.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const base64Data = reader.result;
        setPdfQueue((prev) => {
          if (prev.length >= 20 || prev.some((p) => p.fileName === file.name && p.status !== 'error')) {
            return prev;
          }
          return [
            ...prev,
            {
              id: `pdf-q-${nextIdRef.current++}`,
              fileName: file.name,
              sizeKB: Math.max(1, Math.round(file.size / 1024)),
              base64Data,
              status: 'pending',
            },
          ];
        });
      };
      reader.readAsDataURL(file);
    });
  };

  // Web 端拖拽上传（NotebookLM 风格拖拽区）
  useEffect(() => {
    if (Platform.OS !== 'web' || mode !== 'pdf') return;
    const node = dropZoneRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;

    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(true);
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) appendPdfFiles(files);
    };
    node.addEventListener('dragover', onDragOver);
    node.addEventListener('dragleave', onDragLeave);
    node.addEventListener('drop', onDrop);
    return () => {
      node.removeEventListener('dragover', onDragOver);
      node.removeEventListener('dragleave', onDragLeave);
      node.removeEventListener('drop', onDrop);
    };
  }, [mode]);

  const handlePickWebPdf = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setError('Android 真机端建议批量粘贴 arXiv 编号/链接；PC 端支持多选或直接拖入多份 .pdf 文件。');
      return;
    }
    triggerTapHaptic();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.multiple = true;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      if (files.length > 0) appendPdfFiles(files);
    };
    input.click();
  };

  const handleImportArxivBatch = async () => {
    if (parsedArxiv.length === 0) return;
    triggerTapHaptic();
    setError(null);
    setCreatedDocs([]);
    setErrorList([]);
    setLoading(true);

    if (!ingestServerOnline) {
      setError(
        '本地引擎未连接：请先运行 npm run ingest-server，或在「来源 → 引擎与日志」检查引擎地址后再批量导入。'
      );
      setLoading(false);
      return;
    }

    try {
      const res = await ingestUrlsViaServer({
        urls: parsedArxiv.map((s) => s.url),
        collectionId: selectedColId || undefined,
        serverUrl: ingestServerUrl,
      });
      if (res.documents.length > 0) {
        addDocuments(res.documents);
        setCreatedDocs(res.documents);
        res.documents.forEach((doc) => {
          recordIngestLog({
            kind: 'pdf',
            title: doc.title,
            target: doc.originalUrl,
            status: 'success',
            detail: `arXiv / ar5iv 重排 ${doc.blocks.length} 个原生块`,
            docId: doc.id,
          });
        });
        triggerSuccessHaptic();
      }
      if (res.errors.length > 0) {
        setErrorList(res.errors);
      }
      if (res.documents.length === 0 && res.errors.length > 0) {
        setError(res.errors[0].message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'arXiv 批量导入失败';
      setError(msg);
      recordIngestLog({
        kind: 'pdf',
        title: `arXiv 批量导入（${parsedArxiv.length} 篇）`,
        target: parsedArxiv.map((s) => s.id).join(', '),
        status: 'error',
        detail: msg,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleImportPdfBatch = async () => {
    const targets = pdfQueue.filter((q) => q.status === 'pending' || q.status === 'error');
    if (targets.length === 0) return;
    triggerTapHaptic();
    setError(null);
    setLoading(true);

    if (!ingestServerOnline) {
      setError('本地引擎未连接：PDF 正文抽取由本地引擎完成，请先运行 npm run ingest-server 后重试。');
      setLoading(false);
      return;
    }

    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const item = targets[cursor++];
        setPdfQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', error: undefined } : q))
        );
        try {
          const doc = await ingestPdfViaServer({
            fileName: item.fileName,
            base64Data: item.base64Data,
            title: item.fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '),
            collectionId: selectedColId || undefined,
            serverUrl: ingestServerUrl,
          });
          addDocument(doc);
          recordIngestLog({
            kind: 'pdf',
            title: doc.title,
            target: item.fileName,
            status: 'success',
            detail: `PDF 文本流解析 · ${doc.blocks.length} 个原生块`,
            docId: doc.id,
          });
          setPdfQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'done', doc } : q))
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'PDF 解析失败';
          recordIngestLog({
            kind: 'pdf',
            title: item.fileName,
            target: item.fileName,
            status: 'error',
            detail: msg,
          });
          setPdfQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'error', error: msg } : q))
          );
        }
      }
    };

    await Promise.all([worker(), worker()]);
    triggerSuccessHaptic();
    setLoading(false);
  };

  const pendingPdfCount = pdfQueue.filter(
    (q) => q.status === 'pending' || q.status === 'error'
  ).length;
  const donePdfCount = pdfQueue.filter((q) => q.status === 'done').length;

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 540 }}>
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <BookOpenText size={18} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
              论文批量工作台（PDF &amp; arXiv）
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              像 NotebookLM 一样批量拖入 PDF 或粘贴多个 arXiv 编号，统一重排为暖纸精读
            </Text>
          </View>
        </View>

        {/* 模式二选一 */}
        <View style={[styles.segWrap, { backgroundColor: theme.surfaceMuted }]}>
          {[
            { key: 'arxiv' as const, label: '批量 arXiv 编号 / 链接' },
            { key: 'pdf' as const, label: '批量拖入本地 PDF' },
          ].map((m) => {
            const active = mode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => {
                  triggerTapHaptic();
                  setMode(m.key);
                  setError(null);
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

        {/* 目标专辑（默认自动归类） */}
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
                backgroundColor: !selectedColId ? theme.accent : theme.surfaceMuted,
                borderColor: !selectedColId ? theme.accent : theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: !selectedColId ? '600' : '500',
                color: !selectedColId ? '#FFFFFF' : theme.textSecondary,
              }}
            >
              自动按内容归类
            </Text>
          </Pressable>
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
              multiline
              numberOfLines={4}
              placeholder={
                '粘贴多个 arXiv 编号或链接（每行一条或整段文献列表，最多 20 篇），例如：\n2505.05470\nhttps://arxiv.org/abs/2408.03314\narXiv:2501.12948'
              }
              placeholderTextColor={theme.textMuted}
              style={[
                styles.multiInput,
                {
                  backgroundColor: theme.bg,
                  borderColor: theme.border,
                  color: theme.text,
                  fontFamily: FONTS.mono,
                },
              ]}
            />

            <View style={styles.sampleRow}>
              <Pressable
                onPress={() =>
                  setArxivInput('2505.05470\n2408.03314\n2501.12948')
                }
                style={[
                  styles.chip,
                  { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                ]}
              >
                <Text style={{ fontSize: 11.5, color: theme.textSecondary }}>
                  填充 3 篇示例论文（Flow-GRPO / Test-Time / R1）
                </Text>
              </Pressable>
            </View>

            {parsedArxiv.length > 0 && (
              <View style={styles.parsedRow}>
                <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                  已识别 {parsedArxiv.length} 篇：
                </Text>
                {parsedArxiv.map((s) => (
                  <View
                    key={s.id}
                    style={[
                      styles.idBadge,
                      { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontFamily: FONTS.mono,
                        color: theme.accentText,
                      }}
                    >
                      {s.id}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            <Pressable
              disabled={loading || parsedArxiv.length === 0}
              onPress={handleImportArxivBatch}
              style={[
                styles.submitBtn,
                {
                  backgroundColor:
                    parsedArxiv.length > 0 && !loading ? theme.accent : theme.surfaceMuted,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Sparkles
                  size={15}
                  color={parsedArxiv.length > 0 ? '#FFFFFF' : theme.textMuted}
                />
              )}
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: '600',
                  color: parsedArxiv.length > 0 ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {loading
                  ? `正在并发抓取 ${parsedArxiv.length} 篇论文…`
                  : parsedArxiv.length > 0
                  ? `批量导入 ${parsedArxiv.length} 篇 arXiv 论文`
                  : '请输入至少一个 arXiv 编号或链接'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <View
              ref={dropZoneRef}
              style={[
                styles.dropZone,
                {
                  backgroundColor: dragOver ? theme.accentSoft : theme.bg,
                  borderColor: theme.accent,
                },
              ]}
            >
              <Pressable onPress={handlePickWebPdf} style={styles.dropInner}>
                <FileUp size={24} color={theme.accent} />
                <Text style={{ fontSize: 13.5, fontWeight: '600', color: theme.text }}>
                  {dragOver
                    ? '松手即可加入批量解析队列'
                    : '拖拽多份 .pdf 到此处，或点击多选上传（单批最多 20 篇）'}
                </Text>
                <Text style={{ fontSize: 11.5, color: theme.textMuted, textAlign: 'center' }}>
                  单文件 ≤ 8MB · 本地引擎解压文本流重构为暖纸段落，不上传任何第三方
                </Text>
              </Pressable>
            </View>

            {pdfQueue.length > 0 && (
              <View
                style={[
                  styles.queueCard,
                  { backgroundColor: theme.bg, borderColor: theme.border },
                ]}
              >
                <View style={styles.queueHead}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: theme.text }}>
                    待解析队列（已完成 {donePdfCount} / {pdfQueue.length}）
                  </Text>
                  {!loading && (
                    <Pressable onPress={() => setPdfQueue([])} hitSlop={8}>
                      <Text style={{ fontSize: 11.5, color: theme.textMuted }}>清空</Text>
                    </Pressable>
                  )}
                </View>

                {pdfQueue.map((item) => (
                  <View
                    key={item.id}
                    style={[styles.queueRow, { borderTopColor: theme.borderSubtle }]}
                  >
                    <FileText size={14} color={theme.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{ fontSize: 12.5, fontWeight: '500', color: theme.text }}
                        numberOfLines={1}
                      >
                        {item.fileName}
                      </Text>
                      <Text style={{ fontSize: 11, color: item.error ? theme.accentText : theme.textMuted }}>
                        {item.status === 'done'
                          ? `已入库「${item.doc?.topic}」`
                          : item.status === 'uploading'
                          ? '正在解析排版…'
                          : item.status === 'error'
                          ? item.error
                          : `${item.sizeKB} KB · 待导入`}
                      </Text>
                    </View>
                    {item.status === 'uploading' ? (
                      <ActivityIndicator size="small" color={theme.accent} />
                    ) : item.status === 'done' && item.doc ? (
                      <Pressable
                        onPress={() => {
                          onClose();
                          router.push({ pathname: '/read/[id]', params: { id: item.doc!.id } });
                        }}
                        style={styles.readNowBtn}
                      >
                        <CheckCircle2 size={14} color={theme.success} />
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.success }}>
                          阅读
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        disabled={loading}
                        onPress={() =>
                          setPdfQueue((prev) => prev.filter((q) => q.id !== item.id))
                        }
                        hitSlop={6}
                      >
                        {item.status === 'error' ? (
                          <Trash2 size={14} color={theme.accent} />
                        ) : (
                          <X size={14} color={theme.textMuted} />
                        )}
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            )}

            <Pressable
              disabled={loading || pendingPdfCount === 0}
              onPress={handleImportPdfBatch}
              style={[
                styles.submitBtn,
                {
                  backgroundColor:
                    pendingPdfCount > 0 && !loading ? theme.accent : theme.surfaceMuted,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Sparkles
                  size={15}
                  color={pendingPdfCount > 0 ? '#FFFFFF' : theme.textMuted}
                />
              )}
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: '600',
                  color: pendingPdfCount > 0 ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {loading
                  ? '正在批量抽取 PDF 正文并重排…'
                  : pendingPdfCount > 0
                  ? `批量解析并导入 ${pendingPdfCount} 篇 PDF`
                  : pdfQueue.length > 0
                  ? '队列已全部导入完成'
                  : '请先选择或拖入 PDF 文件'}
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

        {createdDocs.length > 0 && (
          <View style={{ gap: 7 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: theme.success }}>
              已成功导入 {createdDocs.length} 篇论文（点击直接阅读）：
            </Text>
            {createdDocs.map((doc) => (
              <Pressable
                key={doc.id}
                onPress={() => {
                  onClose();
                  router.push({ pathname: '/read/[id]', params: { id: doc.id } });
                }}
                style={[
                  styles.resultCard,
                  { backgroundColor: theme.bg, borderColor: theme.success },
                ]}
              >
                <CheckCircle2 size={15} color={theme.success} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: '700',
                      color: theme.text,
                      fontFamily: FONTS.serif,
                    }}
                    numberOfLines={1}
                  >
                    {doc.title}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>
                    归入「{doc.topic}」· {doc.blocks.length} 个排版块
                  </Text>
                </View>
                <ArrowRight size={15} color={theme.accent} />
              </Pressable>
            ))}
          </View>
        )}

        {errorList.length > 0 && (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
            ]}
          >
            <AlertCircle size={14} color={theme.accent} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.text }}>
                部分篇目未导入（{errorList.length} 条）：
              </Text>
              {errorList.map((e, i) => (
                <Text key={i} style={{ fontSize: 11.5, color: theme.textSecondary }}>
                  • {e.url}：{e.message}
                </Text>
              ))}
            </View>
          </View>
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
  multiInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12.5,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  sampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  parsedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  idBadge: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  dropZone: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 14,
  },
  dropInner: {
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  queueCard: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  queueHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: 1,
  },
  readNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
    padding: 11,
  },
});
