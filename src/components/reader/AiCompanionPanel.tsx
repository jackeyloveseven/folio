import React, { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowUp,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { askCompanionViaServer } from '@/services/ingestClient';
import type { CompanionChatTurn } from '@/services/ingestClient';
import { DraggableSheet } from '@/components/ui/DraggableSheet';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';
import { FONTS } from '@/theme/tokens';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  saved?: boolean;
}

interface AiCompanionPanelProps {
  visible: boolean;
  isDesktop: boolean;
  docId: string;
  docTitle: string;
  blockId: string;
  excerpt: string;
  onClose: () => void;
}

export const AiCompanionPanel: React.FC<AiCompanionPanelProps> = (props) => {
  const sessionKey = props.visible ? `${props.docId}-${props.blockId}-${props.excerpt.slice(0, 24)}` : 'closed';
  return <AiCompanionPanelInner key={sessionKey} {...props} />;
};

const AiCompanionPanelInner: React.FC<AiCompanionPanelProps> = ({
  visible,
  isDesktop,
  docId,
  docTitle,
  blockId,
  excerpt,
  onClose,
}) => {
  const { theme, saveAnnotation, ingestServerUrl } = useApp();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');
  const [excerptExpanded, setExcerptExpanded] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const nextIdRef = useRef(1);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || thinking) return;
    triggerTapHaptic();
    const userMsg: ChatItem = {
      id: `u-${nextIdRef.current++}`,
      role: 'user',
      text: trimmed,
    };
    const history: CompanionChatTurn[] = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);
    setError('');
    setLastQuestion(trimmed);
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 40);

    try {
      const result = await askCompanionViaServer({
        question: trimmed,
        excerpt,
        docTitle,
        history,
        serverUrl: ingestServerUrl,
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${nextIdRef.current++}`, role: 'assistant', text: result.answer },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '伴读请求失败');
    } finally {
      setThinking(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
    }
  };

  const handleSaveToNote = (msgId: string, answerText: string) => {
    triggerSuccessHaptic();
    saveAnnotation({
      docId,
      blockId,
      excerpt,
      aiAnswer: answerText,
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, saved: true } : m))
    );
  };

  const quickPrompts = [
    '用大白话再讲一遍',
    '给一个可直接落地的工程例子',
    '这段结论有什么局限或反例？',
    '背后的核心权衡是什么？',
  ];

  const innerContent = (
    <View style={styles.innerFlex}>
      {/* L1 极简 Claude 风格顶栏 */}
      <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
        <View style={styles.headerLeft}>
          <Sparkles size={16} color={theme.accent} />
          <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.serif }]}>
            Claude 伴读
          </Text>
        </View>
        <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
          <X size={18} color={theme.textMuted} />
        </Pressable>
      </View>

      {/* L2 可折叠摘录上下文条：默认单行不抢占对话视口，轻点展开全文 */}
      {!!excerpt && (
        <Pressable
          onPress={() => {
            triggerTapHaptic();
            setExcerptExpanded((v) => !v);
          }}
          style={[
            styles.excerptBar,
            {
              backgroundColor: theme.surfaceMuted,
              borderBottomColor: theme.borderSubtle,
            },
          ]}
        >
          <View style={[styles.excerptAccent, { backgroundColor: theme.accent }]} />
          <Text
            style={[styles.excerptText, { color: theme.textSecondary }]}
            numberOfLines={excerptExpanded ? 8 : 1}
          >
            “{excerpt}”
          </Text>
          {excerptExpanded ? (
            <ChevronUp size={14} color={theme.textMuted} />
          ) : (
            <ChevronDown size={14} color={theme.textMuted} />
          )}
        </Pressable>
      )}

      {/* L3 对话主区：无消息时呈温和 Claude 空态引导，对话后自动让出全视野 */}
      <ScrollView
        ref={scrollRef}
        style={styles.chatScroll}
        contentContainerStyle={styles.chatContent}
        showsVerticalScrollIndicator={false}
      >
        {messages.length === 0 ? (
          <View style={styles.emptyGuide}>
            <Text
              style={[
                styles.emptyGuideTitle,
                { color: theme.text, fontFamily: FONTS.serif },
              ]}
            >
              想从哪一步切入这段内容？
            </Text>
            <Text style={[styles.emptyGuideSub, { color: theme.textMuted }]}>
              有价值的追问结论，可一键沉淀回原文段落批注。
            </Text>
            <View style={styles.promptStack}>
              {quickPrompts.map((prompt) => (
                <Pressable
                  key={prompt}
                  onPress={() => sendQuestion(prompt)}
                  style={({ pressed }) => [
                    styles.promptCard,
                    {
                      backgroundColor: theme.bg,
                      borderColor: theme.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.promptCardText, { color: theme.text }]}>
                    {prompt}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            if (isUser) {
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.userBubble,
                    { backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  <Text style={[styles.userText, { color: theme.text }]}>
                    {msg.text}
                  </Text>
                </View>
              );
            }
            return (
              <View key={msg.id} style={styles.assistantTurn}>
                <View style={styles.assistantMeta}>
                  <Sparkles size={12.5} color={theme.accent} />
                  <Text style={[styles.assistantLabel, { color: theme.textMuted }]}>
                    Claude
                  </Text>
                </View>
                <Text
                  style={[
                    styles.assistantText,
                    { color: theme.text, fontFamily: FONTS.serif },
                  ]}
                >
                  {msg.text}
                </Text>
                <Pressable
                  disabled={msg.saved}
                  onPress={() => handleSaveToNote(msg.id, msg.text)}
                  style={[
                    styles.saveAnswerBtn,
                    {
                      backgroundColor: msg.saved
                        ? theme.successSoft
                        : theme.surfaceMuted,
                    },
                  ]}
                >
                  {msg.saved ? (
                    <Check size={12.5} color={theme.success} />
                  ) : (
                    <BookmarkPlus size={12.5} color={theme.accent} />
                  )}
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: msg.saved ? theme.success : theme.accentText,
                    }}
                  >
                    {msg.saved ? '已沉淀为原文批注' : '沉淀为段落批注'}
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}

        {thinking && (
          <View style={styles.thinkingRow}>
            <Sparkles size={13} color={theme.accent} />
            <Text style={[styles.thinkingText, { color: theme.textMuted }]}>
              正在结合原文语境整理回答…
            </Text>
          </View>
        )}

        {!!error && !thinking && (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
            ]}
          >
            <Text style={{ fontSize: 12.5, lineHeight: 19, color: theme.accentText }}>
              伴读暂不可用：{error}
            </Text>
            <Pressable onPress={() => sendQuestion(lastQuestion)} style={styles.retryBtn}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.accent }}>
                重试
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* Claude 标志性圆润底置输入胶囊 */}
      <View style={[styles.inputDock, { borderTopColor: theme.borderSubtle }]}>
        <View
          style={[
            styles.inputShell,
            { backgroundColor: theme.bg, borderColor: theme.border },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="继续追问这段内容…"
            placeholderTextColor={theme.textMuted}
            onSubmitEditing={() => sendQuestion(input)}
            style={[styles.input, { color: theme.text }]}
          />
          <Pressable
            onPress={() => sendQuestion(input)}
            disabled={!input.trim() || thinking}
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  input.trim() && !thinking ? theme.accent : theme.surfaceMuted,
              },
            ]}
          >
            <ArrowUp
              size={16}
              color={input.trim() && !thinking ? '#FFFFFF' : theme.textMuted}
              strokeWidth={2.4}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );

  if (isDesktop) {
    if (!visible) return null;
    return (
      <View
        style={[
          styles.desktopPanel,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        {innerContent}
      </View>
    );
  }

  return (
    <DraggableSheet
      visible={visible}
      onClose={onClose}
      theme={theme}
      maxWidth={560}
      heightRatio={0.78}
    >
      {innerContent}
    </DraggableSheet>
  );
};

const styles = StyleSheet.create({
  innerFlex: {
    flex: 1,
  },
  desktopPanel: {
    width: 372,
    borderLeftWidth: 1,
    height: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excerptBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  excerptAccent: {
    width: 2.5,
    alignSelf: 'stretch',
    borderRadius: 2,
  },
  excerptText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    padding: 18,
    gap: 16,
  },
  emptyGuide: {
    paddingTop: 8,
    gap: 6,
  },
  emptyGuideTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptyGuideSub: {
    fontSize: 12.5,
    marginBottom: 8,
  },
  promptStack: {
    gap: 8,
  },
  promptCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  promptCardText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    borderRadius: 16,
    borderBottomRightRadius: 5,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  userText: {
    fontSize: 14,
    lineHeight: 21,
  },
  assistantTurn: {
    gap: 8,
  },
  assistantMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  assistantLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  assistantText: {
    fontSize: 14.5,
    lineHeight: 24,
  },
  saveAnswerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 99,
    marginTop: 2,
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 4,
  },
  thinkingText: {
    fontSize: 12.5,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  inputDock: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 16,
    borderTopWidth: 1,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 24,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 5,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 6,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
