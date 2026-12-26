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
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, ClipboardPaste } from 'lucide-react-native';
import { KnowledgeDocument, SourcePlatform } from '@/domain/types';
import { useApp } from '@/store/AppContext';
import { ingestRawTextViaServer } from '@/services/ingestClient';
import { FONTS, SOURCE_META } from '@/theme/tokens';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';

interface QuickTextSheetProps {
  initialUrl?: string;
  onClose: () => void;
}

export const QuickTextSheet: React.FC<QuickTextSheetProps> = ({
  initialUrl = '',
  onClose,
}) => {
  const router = useRouter();
  const {
    theme,
    collections,
    ingestServerOnline,
    ingestServerUrl,
    addDocument,
    recordIngestLog,
  } = useApp();

  const [source, setSource] = useState<SourcePlatform>('xiaohongshu');
  const [selectedColId, setSelectedColId] = useState('');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState(initialUrl);
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [createdDoc, setCreatedDoc] = useState<KnowledgeDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const clean = body.trim();
    if (!clean) return;
    triggerTapHaptic();
    setError(null);
    setSaving(true);

    try {
      let doc: KnowledgeDocument;
      if (ingestServerOnline) {
        doc = await ingestRawTextViaServer({
          title: title.trim() || undefined,
          url: url.trim() || undefined,
          rawText: clean,
          source,
          collectionId: selectedColId || undefined,
          serverUrl: ingestServerUrl,
        });
      } else {
        const targetColId = selectedColId || 'col-concepts';
        const topic =
          collections.find((c) => c.id === targetColId)?.name || '必备概念';
        const lines = clean
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        const id = `local-clip-${Date.now()}`;
        doc = {
          id,
          collectionId: targetColId,
          title: title.trim() || lines[0]?.slice(0, 48) || '手动快录笔记',
          subtitle: lines[0]?.slice(0, 110) || '已洗版重构为暖纸专栏正文。',
          source,
          sourceAccountLabel: `快录 · ${topic}`,
          originalUrl: url.trim() || `https://folio.local/clip/${id}`,
          author: '我的收藏快录',
          authorHandle: SOURCE_META[source].short,
          savedAt: '刚刚导入',
          readingMinutes: Math.max(2, Math.round(clean.length / 420)),
          topic,
          tags: [topic, '文本快录'],
          mediaType: 'essay',
          coverFigureKey: 'sync_xhs_mcp',
          tldr: [lines[0]?.slice(0, 100) || '已洗版入库。'],
          hasBilingual: false,
          progress: 0,
          status: 'unread',
          isTodayPick: true,
          blocks: lines.map((line, i) => ({
            id: `${id}-p-${i}`,
            type: 'paragraph',
            text: line,
          })),
        };
      }
      addDocument(doc);
      setCreatedDoc(doc);
      recordIngestLog({
        kind: 'text',
        title: doc.title,
        target: SOURCE_META[source].label,
        status: 'success',
        detail: `文本快录洗版入库 → ${doc.topic}`,
        docId: doc.id,
      });
      setTitle('');
      setBody('');
      triggerSuccessHaptic();
    } catch (err) {
      setError(err instanceof Error ? err.message : '快录失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <ClipboardPaste size={18} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
              文本 / 分享口令快录
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              小红书遇登录墙或微信仅文字转发时的零阻碍兜底入口，自动拆段去噪入库
            </Text>
          </View>
        </View>

        <View style={styles.rowWrap}>
          {(['xiaohongshu', 'wechat', 'x_thread', 'blog'] as SourcePlatform[]).map(
            (src) => {
              const active = source === src;
              return (
                <Pressable
                  key={src}
                  onPress={() => setSource(src)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? SOURCE_META[src].tint : theme.surfaceMuted,
                      borderColor: active ? SOURCE_META[src].tint : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: active ? '#FFFFFF' : theme.textSecondary,
                    }}
                  >
                    {SOURCE_META[src].label}
                  </Text>
                </Pressable>
              );
            }
          )}
        </View>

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
                  }}
                >
                  {c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="标题（可选，留空自动提取首行）"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            { backgroundColor: theme.bg, borderColor: theme.border, color: theme.text },
          ]}
        />

        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="原帖链接（可选，用于后续溯源回原帖）"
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

        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="粘贴小红书笔记正文、微信转发文字或推文内容..."
          placeholderTextColor={theme.textMuted}
          multiline
          style={[
            styles.textarea,
            { backgroundColor: theme.bg, borderColor: theme.border, color: theme.text },
          ]}
        />

        {error && (
          <Text style={{ fontSize: 12.5, color: theme.accentText }}>{error}</Text>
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
                  fontSize: 13.5,
                  fontWeight: '700',
                  color: theme.text,
                  fontFamily: FONTS.serif,
                }}
              >
                {createdDoc.title}
              </Text>
              <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                已洗版入库 · 点击立即阅读
              </Text>
            </View>
            <ArrowRight size={15} color={theme.accent} />
          </Pressable>
        )}

        <Pressable
          disabled={saving || !body.trim()}
          onPress={handleSubmit}
          style={[
            styles.submitBtn,
            {
              backgroundColor:
                body.trim() && !saving ? theme.accent : theme.surfaceMuted,
            },
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <ClipboardPaste size={15} color={body.trim() ? '#FFFFFF' : theme.textMuted} />
          )}
          <Text
            style={{
              fontSize: 14,
              fontWeight: '600',
              color: body.trim() ? '#FFFFFF' : theme.textMuted,
            }}
          >
            立即洗版并存入专辑
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  wrap: {
    gap: 11,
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
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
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
    paddingVertical: 9.5,
    fontSize: 12.5,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 116,
    fontSize: 13,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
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
