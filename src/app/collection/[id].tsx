import React, { useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  HelpCircle,
  History,
  Lock,
  Maximize2,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { exportCollectionViaServer, fetchSynthesisHistory } from '@/services/ingestClient';
import type { SynthesisVersion } from '@/services/ingestClient';
import { ArticleCard } from '@/components/feed/ArticleCard';
import { PaperFigure } from '@/components/illustrations/PaperFigures';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';
import { triggerSuccessHaptic, triggerTapHaptic } from '@/utils/haptics';
import { FONTS, SOURCE_META } from '@/theme/tokens';

export default function CollectionDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const resolvedId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const {
    theme,
    collections,
    documents,
    getCollectionById,
    getSynthesisByCollectionId,
    getDocumentById,
    resynthesizeCollection,
    ingestServerUrl,
  } = useApp();

  const collection = getCollectionById(resolvedId ?? '') ?? collections[0];
  const synthesis = getSynthesisByCollectionId(collection.id);

  const [activeTab, setActiveTab] = useState<'synthesis' | 'docs'>('synthesis');
  const [synthesizing, setSynthesizing] = useState(false);
  const [skillError, setSkillError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyVersions, setHistoryVersions] = useState<SynthesisVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<{ relativePath: string; url: string } | null>(null);
  const [exportError, setExportError] = useState('');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // 渐进披露：高频踩坑与开放问题默认折叠，聚焦演进架构图与阶段拆解
  const [pitfallsOpen, setPitfallsOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);

  const colDocs = useMemo(
    () => documents.filter((d) => d.collectionId === collection.id),
    [documents, collection.id]
  );

  const handleRunSkill = async () => {
    if (synthesizing) return;
    triggerTapHaptic();
    setSynthesizing(true);
    setSkillError('');
    try {
      const versions = await resynthesizeCollection(collection.id);
      if (versions.length > 0) setHistoryVersions(versions);
      triggerSuccessHaptic();
    } catch (err) {
      setSkillError(err instanceof Error ? err.message : '提炼失败');
    } finally {
      setSynthesizing(false);
    }
  };

  const handleOpenHistory = async () => {
    triggerTapHaptic();
    setHistoryOpen(true);
    setSelectedVersion(null);
    const versions = await fetchSynthesisHistory(collection.id);
    if (versions.length > 0) setHistoryVersions(versions);
  };

  const handleExport = async () => {
    triggerTapHaptic();
    setExporting(true);
    setExportError('');
    setExportResult(null);
    try {
      const result = await exportCollectionViaServer({
        collectionId: collection.id,
        collectionName: collection.name,
        collectionDescription: collection.description,
        synthesis,
        documents: colDocs.map((d) => ({
          id: d.id,
          title: d.title,
          subtitle: d.subtitle,
          author: d.author,
          source: d.source,
          originalUrl: d.originalUrl,
        })),
        serverUrl: ingestServerUrl,
      });
      setExportResult({ relativePath: result.relativePath, url: result.url });
      triggerSuccessHaptic();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '导出失败');
    } finally {
      setExporting(false);
    }
  };

  // 相对上一版新增的脉络标题，用来回答「这一版多了哪些认知」。
  const addedPillarTitles = (version: SynthesisVersion, index: number): string[] => {
    const older = historyVersions[index + 1];
    if (!older) return version.pillars.map((p) => p.title);
    const seen = new Set(older.pillars.map((p) => p.title));
    return version.pillars.map((p) => p.title).filter((t) => !seen.has(t));
  };

  return (
    <SafeAreaView
      edges={isDesktop ? [] : ['top']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      {/* 极净顶栏 */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: theme.bg, borderBottomColor: theme.borderSubtle },
        ]}
      >
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/library')
          }
          style={styles.backBtn}
          hitSlop={8}
        >
          <ArrowLeft size={18} color={theme.text} />
          <Text style={[styles.backText, { color: theme.textSecondary }]}>
            知识体系
          </Text>
        </Pressable>

        <View style={styles.topActions}>
          <Pressable
            onPress={handleExport}
            disabled={exporting}
            style={[
              styles.historyBtn,
              { borderColor: theme.border, backgroundColor: theme.surface },
            ]}
          >
            <Download size={13} color={theme.textSecondary} />
            <Text style={[styles.historyBtnText, { color: theme.textSecondary }]}>
              {exporting ? '导出中…' : '导出网页'}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleOpenHistory}
            style={[
              styles.historyBtn,
              { borderColor: theme.border, backgroundColor: theme.surface },
            ]}
          >
            <History size={13} color={theme.textSecondary} />
            <Text style={[styles.historyBtnText, { color: theme.textSecondary }]}>
              版本历史
            </Text>
          </Pressable>
          <Pressable
            onPress={handleRunSkill}
            disabled={synthesizing}
            style={[
              styles.skillBtn,
              {
                backgroundColor: synthesizing ? theme.surfaceMuted : theme.accentSoft,
              },
            ]}
          >
            <Cpu size={13.5} color={theme.accent} />
            <Text style={[styles.skillBtnText, { color: theme.accentText }]}>
              {synthesizing
                ? '提炼中…'
                : synthesis
                ? '增量提炼'
                : '生成体系'}
            </Text>
          </Pressable>
        </View>
      </View>

      {!!skillError && (
        <View
          style={[
            styles.skillErrorBar,
            { backgroundColor: theme.surfaceMuted, borderBottomColor: theme.borderSubtle },
          ]}
        >
          <Text style={{ fontSize: 12.5, color: theme.accentText }} numberOfLines={2}>
            提炼失败：{skillError}
          </Text>
        </View>
      )}

      {(!!exportResult || !!exportError) && (
        <View
          style={[
            styles.skillErrorBar,
            { backgroundColor: theme.surfaceMuted, borderBottomColor: theme.borderSubtle },
          ]}
        >
          <Text
            style={{
              fontSize: 12.5,
              color: exportError ? theme.accentText : theme.textSecondary,
            }}
          >
            {exportError
              ? `导出失败：${exportError}`
              : `已导出：${exportResult?.relativePath}（单文件静态页，可直接分享）`}
          </Text>
          {!!exportResult && (
            <Pressable
              onPress={() =>
                Linking.openURL(`${ingestServerUrl}${exportResult.url}`).catch(() => {})
              }
              style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.accent }}>
                打开预览 ↗
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktop && styles.desktopScrollContent,
        ]}
      >
        <View style={styles.column}>
          {/* 板块极简抬头 */}
          <View style={styles.headerBlock}>
            <View style={styles.kickerRow}>
              <View
                style={[styles.accentBar, { backgroundColor: collection.accentHex }]}
              />
              <Text style={[styles.kicker, { color: theme.textMuted }]}>
                {collection.group === 'study' ? 'AI 演进知识板块' : '生活灵感专辑'}
              </Text>
              {collection.locked && <Lock size={11.5} color={theme.textMuted} />}
              {synthesis && (
                <Text style={[styles.versionInline, { color: theme.accentText }]}>
                  · {synthesis.version}
                  {synthesis.updatedAt?.includes('示例') || colDocs.some((d) => d.id.startsWith('live-'))
                    ? '（示例脉络 · 可点下方基于真实库生成）'
                    : ''}
                </Text>
              )}
            </View>

            <Text
              style={[
                styles.title,
                { color: theme.text, fontFamily: FONTS.serif },
              ]}
            >
              {collection.name}
            </Text>

            <Text style={[styles.desc, { color: theme.textSecondary }]}>
              {collection.description}
            </Text>
          </View>

          {/* 统一 X / Substack 风格下划线分段 */}
          <View style={[styles.tabBar, { borderBottomColor: theme.borderSubtle }]}>
            <Pressable
              onPress={() => {
                triggerTapHaptic();
                setActiveTab('synthesis');
              }}
              style={styles.tabItem}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color: activeTab === 'synthesis' ? theme.text : theme.textMuted,
                    fontWeight: activeTab === 'synthesis' ? '700' : '500',
                  },
                ]}
              >
                演进脉络
              </Text>
              <View
                style={[
                  styles.tabIndicator,
                  {
                    backgroundColor:
                      activeTab === 'synthesis' ? theme.accent : 'transparent',
                  },
                ]}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                triggerTapHaptic();
                setActiveTab('docs');
              }}
              style={styles.tabItem}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color: activeTab === 'docs' ? theme.text : theme.textMuted,
                    fontWeight: activeTab === 'docs' ? '700' : '500',
                  },
                ]}
              >
                收录全文 ({colDocs.length})
              </Text>
              <View
                style={[
                  styles.tabIndicator,
                  {
                    backgroundColor:
                      activeTab === 'docs' ? theme.accent : 'transparent',
                  },
                ]}
              />
            </Pressable>
          </View>

          {activeTab === 'synthesis' ? (
            synthesis ? (
              <View style={styles.synthesisWrap}>
                {/* 顶层主线判断：无冗余外框，用社论左细边呈现 */}
                <View
                  style={[
                    styles.mentalModelBox,
                    { borderLeftColor: theme.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.mentalModelText,
                      { color: theme.text, fontFamily: FONTS.serif },
                    ]}
                  >
                    {synthesis.coreMentalModel}
                  </Text>
                  <Text style={[styles.metaRight, { color: theme.textMuted }]}>
                    {synthesis.modelLabel} · 更新于 {synthesis.updatedAt}
                  </Text>
                </View>

                {/* 架构演进图 */}
                {synthesis.architectureFigureKey && (
                  <View style={styles.figureSection}>
                    <Pressable
                      onPress={() => {
                        triggerTapHaptic();
                        setLightboxOpen(true);
                      }}
                    >
                      <PaperFigure
                        figureKey={synthesis.architectureFigureKey}
                        theme={theme}
                        aspectRatio={680 / 410}
                        borderRadius={14}
                      />
                      <View style={styles.expandBadge}>
                        <Maximize2 size={11.5} color="#FFFFFF" />
                        <Text style={styles.expandText}>放大</Text>
                      </View>
                    </Pressable>
                    {!!synthesis.architectureCaption && (
                      <Text style={[styles.figureCaption, { color: theme.textMuted }]}>
                        {synthesis.architectureCaption}
                      </Text>
                    )}
                  </View>
                )}

                {/* 分阶段连续拆解（带原文溯源角标） */}
                <View style={styles.pillarsWrap}>
                  {synthesis.pillars.map((pillar) => (
                    <View
                      key={pillar.id}
                      style={[
                        styles.pillarCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      {!!pillar.stageTag && (
                        <Text style={[styles.stageTag, { color: theme.accent }]}>
                          {pillar.stageTag}
                        </Text>
                      )}
                      <Text
                        style={[
                          styles.pillarTitle,
                          { color: theme.text, fontFamily: FONTS.serif },
                        ]}
                      >
                        {pillar.title}
                      </Text>
                      <Text
                        style={[
                          styles.pillarSummary,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {pillar.summary}
                      </Text>

                      <View style={styles.keyPointsList}>
                        {pillar.keyPoints.map((pt, i) => (
                          <View key={i} style={styles.pointRow}>
                            <Text style={{ color: theme.accent, fontWeight: '700' }}>
                              ·
                            </Text>
                            <Text
                              style={[styles.pointText, { color: theme.text }]}
                            >
                              {pt}
                            </Text>
                          </View>
                        ))}
                      </View>

                      {pillar.citedDocIds.length > 0 && (
                        <View
                          style={[
                            styles.citationRow,
                            { borderTopColor: theme.borderSubtle },
                          ]}
                        >
                          {pillar.citedDocIds.map((docId) => {
                            const refDoc = getDocumentById(docId);
                            if (!refDoc) return null;
                            const sMeta = SOURCE_META[refDoc.source];
                            return (
                              <Pressable
                                key={docId}
                                onPress={() =>
                                  router.push({
                                    pathname: '/read/[id]',
                                    params: { id: docId },
                                  })
                                }
                                style={[
                                  styles.citeChip,
                                  {
                                    backgroundColor: theme.surfaceMuted,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.citeChipText,
                                    { color: theme.textSecondary },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {sMeta.short} · {refDoc.title.slice(0, 18)}…
                                </Text>
                                <ArrowUpRight size={12} color={theme.accent} />
                              </Pressable>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  ))}
                </View>

                {/* L2 折叠扩展区：高频踩坑 & 开放问题，按需展开不堆满尾屏 */}
                <View
                  style={[
                    styles.accordionGroup,
                    { borderColor: theme.border, backgroundColor: theme.surface },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      triggerTapHaptic();
                      setPitfallsOpen((v) => !v);
                    }}
                    style={[
                      styles.accordionRow,
                      { borderBottomColor: theme.borderSubtle },
                    ]}
                  >
                    <View style={styles.accordionHeadLeft}>
                      <AlertTriangle size={14.5} color={theme.accent} />
                      <Text style={[styles.accordionTitle, { color: theme.text }]}>
                        高频踩坑与反直觉提醒（{synthesis.pitfalls.length}）
                      </Text>
                    </View>
                    {pitfallsOpen ? (
                      <ChevronUp size={16} color={theme.textMuted} />
                    ) : (
                      <ChevronDown size={16} color={theme.textMuted} />
                    )}
                  </Pressable>
                  {pitfallsOpen && (
                    <View
                      style={[
                        styles.accordionBody,
                        { borderBottomColor: theme.borderSubtle },
                      ]}
                    >
                      {synthesis.pitfalls.map((pit, idx) => (
                        <View key={idx} style={styles.pointRow}>
                          <Text style={{ color: theme.accent, fontWeight: '700' }}>
                            {idx + 1}.
                          </Text>
                          <Text
                            style={[styles.pointText, { color: theme.textSecondary }]}
                          >
                            {pit}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <Pressable
                    onPress={() => {
                      triggerTapHaptic();
                      setQuestionsOpen((v) => !v);
                    }}
                    style={[
                      styles.accordionRow,
                      { borderBottomColor: 'transparent' },
                    ]}
                  >
                    <View style={styles.accordionHeadLeft}>
                      <HelpCircle size={14.5} color={theme.accent} />
                      <Text style={[styles.accordionTitle, { color: theme.text }]}>
                        待补充的开放问题（{synthesis.openQuestions.length}）
                      </Text>
                    </View>
                    {questionsOpen ? (
                      <ChevronUp size={16} color={theme.textMuted} />
                    ) : (
                      <ChevronDown size={16} color={theme.textMuted} />
                    )}
                  </Pressable>
                  {questionsOpen && (
                    <View
                      style={[
                        styles.accordionBody,
                        { borderBottomColor: 'transparent' },
                      ]}
                    >
                      {synthesis.openQuestions.map((q, idx) => (
                        <View key={idx} style={styles.pointRow}>
                          <Text style={{ color: theme.accent, fontWeight: '700' }}>
                            ?
                          </Text>
                          <Text style={[styles.pointText, { color: theme.text }]}>
                            {q}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            ) : (
              <View
                style={[
                  styles.emptySynthesis,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Sparkles size={20} color={theme.accent} />
                <Text
                  style={[
                    styles.emptySynthTitle,
                    { color: theme.text, fontFamily: FONTS.serif },
                  ]}
                >
                  「{collection.name}」尚未生成连续知识体系
                </Text>
                <Text style={[styles.emptySynthSub, { color: theme.textSecondary }]}>
                  运行 PC 端 folio-synthesize Skill，基于该板块已收录全文与个人批注提炼演进脉络。
                </Text>
                <Pressable
                  onPress={handleRunSkill}
                  style={[styles.generateBtn, { backgroundColor: theme.accent }]}
                >
                  <Cpu size={14.5} color="#FFFFFF" />
                  <Text style={styles.generateBtnText}>立即提炼知识体系</Text>
                </Pressable>
              </View>
            )
          ) : (
            <View style={isDesktop ? styles.docsList : styles.editorialDocsList}>
              {colDocs.length === 0 ? (
                <View style={[styles.emptySynthesis, { borderColor: theme.border }]}>
                  <Text style={[styles.emptySynthTitle, { color: theme.text }]}>
                    该板块尚待导入更多收藏（存量 {collection.xhsCountHint} 篇）
                  </Text>
                  <Text style={[styles.emptySynthSub, { color: theme.textSecondary }]}>
                    前往「来源体系」批量粘贴链接后，将自动归入此板块。
                  </Text>
                </View>
              ) : (
                colDocs.map((doc) => (
                  <ArticleCard
                    key={doc.id}
                    doc={doc}
                    theme={theme}
                    editorial={!isDesktop}
                    onPress={() =>
                      router.push({ pathname: '/read/[id]', params: { id: doc.id } })
                    }
                  />
                ))
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* 架构图全屏 Lightbox：点击背板空白处即可关闭 */}
      <Modal
        visible={lightboxOpen && !!synthesis?.architectureFigureKey}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxOpen(false)}
      >
        <Pressable
          style={styles.lightboxBackdrop}
          onPress={() => setLightboxOpen(false)}
        >
          <Pressable
            onPress={() => setLightboxOpen(false)}
            style={styles.lightboxClose}
          >
            <X size={20} color="#FFFFFF" />
          </Pressable>
          {synthesis?.architectureFigureKey && (
            <Pressable
              style={styles.lightboxInner}
              onPress={(e) => e.stopPropagation()}
            >
              <PaperFigure
                figureKey={synthesis.architectureFigureKey}
                theme={theme}
                aspectRatio={680 / 410}
                borderRadius={16}
              />
              {!!synthesis.architectureCaption && (
                <Text style={styles.lightboxCaption}>
                  {synthesis.architectureCaption}
                </Text>
              )}
            </Pressable>
          )}
        </Pressable>
      </Modal>

      {/* 版本历史：每次增量提炼的留档，以及相对上一版新增的认知脉络 */}
      <Modal
        visible={historyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHistoryOpen(false)}
      >
        <Pressable style={styles.historyBackdrop} onPress={() => setHistoryOpen(false)}>
          <Pressable
            style={[styles.historyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.historyHeader}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.historyTitle, { color: theme.text, fontFamily: FONTS.serif }]}
                >
                  版本历史 · {collection.name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 3 }}>
                  共 {historyVersions.length} 版 · 每次增量提炼自动留档
                </Text>
              </View>
              <Pressable onPress={() => setHistoryOpen(false)} hitSlop={8}>
                <X size={18} color={theme.textMuted} />
              </Pressable>
            </View>
            <ScrollView style={styles.historyScroll} contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
              {historyVersions.length === 0 ? (
                <Text style={{ fontSize: 13, color: theme.textMuted, lineHeight: 20 }}>
                  暂无留档版本。点「增量提炼」后，本板块每次 AI 提炼都会自动记录在这里。
                </Text>
              ) : (
                historyVersions.map((v, idx) => {
                  const added = addedPillarTitles(v, idx);
                  const expanded = selectedVersion === v.version;
                  return (
                    <Pressable
                      key={v.version}
                      onPress={() => setSelectedVersion(expanded ? null : v.version)}
                      style={[
                        styles.versionCard,
                        { backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    >
                      <View style={styles.versionHead}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: theme.accentText }}>
                          {v.version}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                          {v.synthesizedDocCount} 篇 · {v.modelLabel.split(' · ')[0]}
                        </Text>
                      </View>
                      <Text
                        style={{ fontSize: 12.5, lineHeight: 19, color: theme.textSecondary }}
                        numberOfLines={expanded ? undefined : 2}
                      >
                        {v.coreMentalModel}
                      </Text>
                      {added.length > 0 && (
                        <View style={styles.addedWrap}>
                          <Text style={{ fontSize: 11, color: theme.accent }}>
                            相对上一版新增 {added.length} 条脉络
                          </Text>
                          {added.map((t) => (
                            <Text key={t} style={{ fontSize: 12, color: theme.text, lineHeight: 18 }}>
                              · {t}
                            </Text>
                          ))}
                        </View>
                      )}
                      {expanded && (
                        <View style={{ gap: 6, marginTop: 6 }}>
                          {v.pillars.map((p) => (
                            <View key={p.title}>
                              <Text style={{ fontSize: 12.5, fontWeight: '600', color: theme.text }}>
                                {p.title}
                              </Text>
                              <Text style={{ fontSize: 12, color: theme.textMuted, lineHeight: 18 }}>
                                {p.summary}
                              </Text>
                            </View>
                          ))}
                          <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                            踩坑 {v.pitfalls.length} 条 · 开放问题 {v.openQuestions.length} 条
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  skillErrorBar: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  historyBtnText: {
    fontSize: 12,
    fontWeight: '500',
  },
  historyBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(20, 18, 16, 0.42)',
    padding: 18,
  },
  historyCard: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '78%',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  historyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  historyScroll: {
    flexGrow: 0,
  },
  versionCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  versionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addedWrap: {
    gap: 3,
    paddingTop: 4,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  backText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  skillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  skillBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 56,
    alignItems: 'center',
  },
  desktopScrollContent: {
    paddingHorizontal: 40,
    paddingTop: 30,
    paddingBottom: 80,
  },
  column: {
    width: '100%',
    maxWidth: 720,
    gap: 16,
  },
  headerBlock: {
    gap: 6,
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accentBar: {
    width: 12,
    height: 3.5,
    borderRadius: 2,
  },
  kicker: {
    fontSize: 12,
    fontWeight: '600',
  },
  versionInline: {
    fontSize: 12,
    fontWeight: '600',
  },
  title: {
    fontSize: 27,
    fontWeight: '700',
    lineHeight: 35,
  },
  desc: {
    fontSize: 14,
    lineHeight: 21,
  },
  tabBar: {
    flexDirection: 'row',
    gap: 24,
    borderBottomWidth: 1,
  },
  tabItem: {
    paddingTop: 4,
    paddingBottom: 10,
    position: 'relative',
  },
  tabText: {
    fontSize: 14.5,
  },
  tabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 2,
    borderRadius: 99,
  },
  synthesisWrap: {
    gap: 18,
  },
  mentalModelBox: {
    borderLeftWidth: 3,
    paddingLeft: 14,
    gap: 6,
  },
  mentalModelText: {
    fontSize: 16.5,
    lineHeight: 27,
  },
  metaRight: {
    fontSize: 11.5,
  },
  figureSection: {
    gap: 8,
  },
  expandBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(26,24,22,0.7)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 99,
  },
  expandText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
  },
  figureCaption: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  pillarsWrap: {
    gap: 14,
  },
  pillarCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    gap: 9,
  },
  stageTag: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  pillarTitle: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 25,
  },
  pillarSummary: {
    fontSize: 14,
    lineHeight: 22.5,
  },
  keyPointsList: {
    gap: 7,
    marginTop: 2,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  pointText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 21.5,
  },
  citationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  citeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    maxWidth: 260,
  },
  citeChipText: {
    fontSize: 12,
    flexShrink: 1,
  },
  accordionGroup: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  accordionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  accordionHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accordionTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  accordionBody: {
    paddingHorizontal: 15,
    paddingBottom: 14,
    gap: 8,
    borderBottomWidth: 1,
  },
  emptySynthesis: {
    borderWidth: 1,
    borderRadius: 15,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptySynthTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySynthSub: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 440,
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 99,
    marginTop: 4,
  },
  generateBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  docsList: {
    gap: 14,
  },
  editorialDocsList: {
    gap: 0,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 14, 12, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  lightboxClose: {
    position: 'absolute',
    top: 28,
    right: 22,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  lightboxInner: {
    width: '100%',
    maxWidth: 940,
    gap: 14,
  },
  lightboxCaption: {
    color: '#E6E0D6',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
});
