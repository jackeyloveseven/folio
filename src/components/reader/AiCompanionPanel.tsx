import React, { useEffect, useRef, useState } from 'react';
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

function synthesizeCompanionReply(
  question: string,
  excerpt: string,
  docTitle: string
): string {
  const q = question.toLowerCase();
  if (q.includes('大白话') || q.includes('通俗') || q.includes('解释')) {
    return `直白讲这段话的核心意思：\n\n「${excerpt.slice(0, 48)}…」\n\n本质是在提醒：别把精力浪费在花哨的外围技巧上，先把决定上限的底层机制（输入信噪比、客观验证信号或采样方式）摆正，后面迭代才不会空转。`;
  }
  if (q.includes('例子') || q.includes('实战') || q.includes('落地')) {
    return `结合《${docTitle.slice(0, 22)}》给一个马上能用的实战检查法：\n\n1. 先固定 20~30 条真实难例当回归面板，而不是凭感觉挑好看样本；\n2. 每次改动只动一个变量，同步记录主指标与分项退化情况；\n3. 结论确认后沉淀进本板块的知识脉络，避免下周重踩同一个坑。`;
  }
  if (q.includes('反例') || q.includes('局限') || q.includes('风险')) {
    return `这段结论最容易翻车的边界有两处：\n\n• 数据分布偏移：离线验证器分高，不代表真实线上长尾请求不崩；\n• 过拟合奖励或模板：需要配一条独立的对抗/美学护栏指标，而不是盯死单一标量。`;
  }
  return `针对你选中的这段，抓住三个最实在的判断点：\n\n• 卡点在哪：指出了上一个方法真正受限的工程/数学瓶颈；\n• 改法取舍：新方案换来的收益与引入的新代价是否匹配你的场景；\n• 可迁移点：可以直接对照你目前项目里的实验监控和评测链路做排查。`;
}

export const AiCompanionPanel: React.FC<AiCompanionPanelProps> = ({
  visible,
  isDesktop,
  docId,
  docTitle,
  blockId,
  excerpt,
  onClose,
}) => {
  const { theme, saveAnnotation } = useApp();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [thinking, setThinking] = useState(false);
  const [excerptExpanded, setExcerptExpanded] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  useEffect(() => {
    if (visible) {
      setMessages([]);
      setInput('');
      setThinking(false);
      setExcerptExpanded(false);
    }
  }, [visible, blockId, excerpt]);

  const sendQuestion = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || thinking) return;
    triggerTapHaptic();
    const userMsg: ChatItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 40);

    // 模拟 Claude 思考节拍，避免生硬瞬时吐字
    setTimeout(() => {
      const replyMsg: ChatItem = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: synthesizeCompanionReply(trimmed, excerpt, docTitle),
      };
      setMessages((prev) => [...prev, replyMsg]);
      setThinking(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
    }, 320);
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
