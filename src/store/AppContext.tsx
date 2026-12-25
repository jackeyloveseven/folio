import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BilingualMode,
  CaptureSheetMode,
  CollectionCategory,
  ConnectedAccount,
  HighlightNote,
  IngestLogEntry,
  KnowledgeDocument,
  KnowledgeSynthesis,
  PlatformAccountId,
  ReaderPreferences,
  SourcePlatform,
  SourcesOverview,
} from '@/domain/types';
import {
  INITIAL_ACCOUNTS,
  INITIAL_NOTES,
  SEED_DOCUMENTS,
  SYNCABLE_NEW_DOCUMENTS,
} from '@/data/seedDocuments';
import { INITIAL_SYNTHESES, USER_COLLECTIONS } from '@/data/collections';
import {
  checkIngestServer,
  DEFAULT_INGEST_SERVER,
  DEFAULT_SOURCES_OVERVIEW,
  fetchPersistedDocuments,
} from '@/services/ingestClient';
import { FontStyleId, ThemeId, ThemePalette, THEMES } from '@/theme/tokens';

const STORAGE_KEY_PREFS = '@folio/prefs_v1';
const STORAGE_KEY_SERVER = '@folio/ingest_server_v1';

interface AppContextValue {
  documents: KnowledgeDocument[];
  collections: CollectionCategory[];
  syntheses: Record<string, KnowledgeSynthesis>;
  notes: HighlightNote[];
  accounts: ConnectedAccount[];
  prefs: ReaderPreferences;
  theme: ThemePalette;
  ingestOpen: boolean;
  captureMode: CaptureSheetMode;
  activePlatformId: PlatformAccountId;
  ingestServerUrl: string;
  ingestServerOnline: boolean | null;
  serverDocCount: number;
  sourcesOverview: SourcesOverview;
  ingestLogs: IngestLogEntry[];
  setIngestServerUrl: (url: string) => void;
  refreshEngineStatus: (overrideUrl?: string) => Promise<boolean>;
  setSourcesOverview: (next: SourcesOverview) => void;
  recordIngestLog: (entry: Omit<IngestLogEntry, 'id' | 'createdAt'>) => void;
  refreshPersistedDocs: (overrideUrl?: string) => Promise<number>;
  openIngest: () => void;
  openCapture: (mode: Exclude<CaptureSheetMode, 'closed'>, platformId?: PlatformAccountId) => void;
  closeIngest: () => void;
  updatePrefs: (patch: Partial<ReaderPreferences>) => void;
  setThemeId: (id: ThemeId) => void;
  setFontStyle: (style: FontStyleId) => void;
  setBilingualMode: (mode: BilingualMode) => void;
  getDocumentById: (id: string) => KnowledgeDocument | undefined;
  getCollectionById: (id: string) => CollectionCategory | undefined;
  getSynthesisByCollectionId: (id: string) => KnowledgeSynthesis | undefined;
  resynthesizeCollection: (collectionId: string) => void;
  updateProgress: (docId: string, progress: number) => void;
  toggleDigested: (docId: string) => void;
  addDocument: (doc: KnowledgeDocument) => void;
  addDocuments: (docs: KnowledgeDocument[]) => void;
  syncAccount: (accountId: 'xiaohongshu' | 'x_thread' | 'wechat') => KnowledgeDocument | null;
  toggleHighlight: (params: {
    docId: string;
    blockId: string;
    excerpt: string;
    note?: string;
    aiAnswer?: string;
  }) => void;
  saveAnnotation: (params: {
    docId: string;
    blockId: string;
    excerpt: string;
    note?: string;
    aiAnswer?: string;
  }) => void;
  deleteNote: (noteId: string) => void;
  isBlockHighlighted: (docId: string, blockId: string) => boolean;
  getNotesForBlock: (docId: string, blockId: string) => HighlightNote[];
  createDocFromUrl: (rawUrl: string) => KnowledgeDocument;
}

const DEFAULT_PREFS: ReaderPreferences = {
  themeId: 'paper',
  fontStyle: 'serif',
  fontSize: 17,
  lineHeightScale: 1.78,
  bilingualMode: 'bilingual',
};

const AppContext = createContext<AppContextValue | null>(null);

function detectSourceFromUrl(rawUrl: string): SourcePlatform {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('xiaohongshu') || lower.includes('xhslink')) return 'xiaohongshu';
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'x_thread';
  if (lower.includes('mp.weixin.qq.com') || lower.includes('weixin')) return 'wechat';
  if (lower.includes('arxiv.org')) return 'arxiv';
  return 'blog';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>(SEED_DOCUMENTS);
  const [collections] = useState<CollectionCategory[]>(USER_COLLECTIONS);
  const [syntheses, setSyntheses] =
    useState<Record<string, KnowledgeSynthesis>>(INITIAL_SYNTHESES);
  const [notes, setNotes] = useState<HighlightNote[]>(INITIAL_NOTES);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>(INITIAL_ACCOUNTS);
  const [prefs, setPrefs] = useState<ReaderPreferences>(DEFAULT_PREFS);
  const [captureMode, setCaptureMode] = useState<CaptureSheetMode>('closed');
  const [activePlatformId, setActivePlatformId] = useState<PlatformAccountId>('xiaohongshu');
  const [ingestServerUrl, setIngestServerUrlState] = useState(DEFAULT_INGEST_SERVER);
  const [ingestServerOnline, setIngestServerOnline] = useState<boolean | null>(null);
  const [serverDocCount, setServerDocCount] = useState(0);
  const [sourcesOverview, setSourcesOverview] = useState<SourcesOverview>(DEFAULT_SOURCES_OVERVIEW);
  const [ingestLogs, setIngestLogs] = useState<IngestLogEntry[]>([]);

  const ingestOpen = captureMode !== 'closed';

  const openCapture = (
    mode: Exclude<CaptureSheetMode, 'closed'>,
    platformId?: PlatformAccountId
  ) => {
    if (platformId) setActivePlatformId(platformId);
    setCaptureMode(mode);
  };

  const recordIngestLog = (entry: Omit<IngestLogEntry, 'id' | 'createdAt'>) => {
    const now = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    setIngestLogs((prev) => [
      {
        ...entry,
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        createdAt: now,
      },
      ...prev.slice(0, 29),
    ]);
  };

  const mergePersistedDocs = (persisted: KnowledgeDocument[]) => {
    if (persisted.length === 0) return;
    setDocuments((prev) => {
      const existingIds = new Set(prev.map((d) => d.id));
      const existingUrls = new Set(
        prev.filter((d) => d.id.startsWith('live-')).map((d) => d.originalUrl)
      );
      const fresh = persisted.filter(
        (d) => !existingIds.has(d.id) && !existingUrls.has(d.originalUrl)
      );
      return fresh.length > 0 ? [...fresh, ...prev] : prev;
    });
  };

  const setIngestServerUrl = (url: string) => {
    const cleaned = url.trim().replace(/\/+$/, '') || DEFAULT_INGEST_SERVER;
    setIngestServerUrlState(cleaned);
    AsyncStorage.setItem(STORAGE_KEY_SERVER, cleaned).catch(() => {});
  };

  const refreshPersistedDocs = async (overrideUrl?: string) => {
    const target = overrideUrl || ingestServerUrl;
    const persisted = await fetchPersistedDocuments(target);
    mergePersistedDocs(persisted);
    return persisted.length;
  };

  const refreshEngineStatus = async (overrideUrl?: string) => {
    const target = overrideUrl || ingestServerUrl;
    const health = await checkIngestServer(target);
    setIngestServerOnline(health.online);
    setServerDocCount(health.count);
    if (health.sources) {
      setSourcesOverview(health.sources);
    }
    if (health.online) {
      await refreshPersistedDocs(target);
    }
    return health.online;
  };

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY_PREFS)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
        setPrefs((prev) => ({ ...prev, ...parsed }));
      })
      .catch(() => {});

    AsyncStorage.getItem(STORAGE_KEY_SERVER)
      .then(async (savedServer) => {
        const resolved = savedServer || DEFAULT_INGEST_SERVER;
        if (active && savedServer) setIngestServerUrlState(savedServer);
        const health = await checkIngestServer(resolved);
        if (!active) return;
        setIngestServerOnline(health.online);
        setServerDocCount(health.count);
        if (health.sources) setSourcesOverview(health.sources);
        if (health.online) {
          const persisted = await fetchPersistedDocuments(resolved);
          if (active && persisted.length > 0) mergePersistedDocs(persisted);
        }
      })
      .catch(() => {
        if (active) setIngestServerOnline(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const updatePrefs = (patch: Partial<ReaderPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const theme = THEMES[prefs.themeId];

  const getDocumentById = (id: string) => documents.find((d) => d.id === id);
  const getCollectionById = (id: string) => collections.find((c) => c.id === id);
  const getSynthesisByCollectionId = (id: string) => syntheses[id];

  const resynthesizeCollection = (collectionId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    const colDocs = documents.filter((d) => d.collectionId === collectionId);
    const colNotes = notes.filter((n) =>
      colDocs.some((d) => d.id === n.docId)
    );
    const prev = syntheses[collectionId];
    const nextMinor = prev
      ? Number((prev.version.split('.')[1] ?? '0')) + 1
      : 0;
    const nextVersion = prev ? `v1.${nextMinor}` : 'v1.0';

    const synthesized: KnowledgeSynthesis = prev
      ? {
          ...prev,
          version: nextVersion,
          updatedAt: '刚刚 · PC 端 folio-synthesize skill 增量更新',
          synthesizedDocCount: colDocs.length,
          pillars: [
            ...prev.pillars,
            {
              id: `p-inc-${Date.now()}`,
              title: `${prev.pillars.length + 1}. 增量融合洞察（纳入最新 ${colDocs.length} 篇与 ${colNotes.length} 条批注）`,
              summary: `PC 端模型交叉比对了「${col.name}」下的多来源收藏，将跨平台共识与你的高亮批注并入同一条认知主线。`,
              keyPoints: [
                colNotes[0]
                  ? `吸收了你的个人摘录：「${colNotes[0].excerpt.slice(0, 42)}…」`
                  : `已完成本板块 ${colDocs.length} 篇全文的交叉去重与概念对齐。`,
                '已保留每条结论对应的原链接溯源，避免二次总结丢失细节。',
              ],
              citedDocIds: colDocs.slice(0, 2).map((d) => d.id),
            },
          ],
        }
      : {
          collectionId,
          version: 'v1.0',
          updatedAt: '刚刚 · PC 端 folio-synthesize skill 首次提炼',
          modelLabel: 'Claude Opus · folio-synthesize skill',
          synthesizedDocCount: colDocs.length,
          coreMentalModel: `「${col.name}」板块的核心认知框架已基于当前收录与标签自动初始化，随着后续小红书、X 与微信文章持续同步，PC 端 Skill 会按增量持续演化这份知识树。`,
          pillars: [
            {
              id: `p-init-${Date.now()}`,
              title: `1. ${col.name} 的基础概念脉络`,
              summary: col.description,
              keyPoints: col.previewTitles.map((t) => `已纳入主题线索：${t}`),
              citedDocIds: colDocs.map((d) => d.id),
            },
          ],
          pitfalls: ['单篇碎片收藏容易只记结论不记前提，后续新增文章时将自动对比前提差异。'],
          openQuestions: [`在「${col.name}」中，哪一篇最值得本周安排 15 分钟精读并沉淀实战笔记？`],
        };

    setSyntheses((curr) => ({ ...curr, [collectionId]: synthesized }));
  };

  const updateProgress = (docId: string, progress: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id !== docId) return doc;
        const nextProgress = Math.max(doc.progress, clamped);
        const nextStatus =
          doc.status === 'digested'
            ? 'digested'
            : nextProgress >= 92
            ? 'digested'
            : nextProgress > 5
            ? 'reading'
            : doc.status;
        return { ...doc, progress: nextProgress, status: nextStatus };
      })
    );
  };

  const toggleDigested = (docId: string) => {
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id !== docId) return doc;
        const becomingDigested = doc.status !== 'digested';
        return {
          ...doc,
          status: becomingDigested ? 'digested' : 'reading',
          progress: becomingDigested ? 100 : Math.min(doc.progress, 80),
        };
      })
    );
  };

  const addDocument = (doc: KnowledgeDocument) => {
    setDocuments((prev) => {
      const filtered = prev.filter(
        (item) =>
          item.id !== doc.id &&
          !(item.id.startsWith('live-') && item.originalUrl === doc.originalUrl)
      );
      return [doc, ...filtered];
    });
  };

  const addDocuments = (docs: KnowledgeDocument[]) => {
    if (docs.length === 0) return;
    setDocuments((prev) => {
      const incomingIds = new Set(docs.map((d) => d.id));
      const incomingUrls = new Set(docs.map((d) => d.originalUrl));
      const filtered = prev.filter(
        (item) =>
          !incomingIds.has(item.id) &&
          !(item.id.startsWith('live-') && incomingUrls.has(item.originalUrl))
      );
      return [...docs, ...filtered];
    });
  };

  const syncAccount = (accountId: 'xiaohongshu' | 'x_thread' | 'wechat') => {
    const template = SYNCABLE_NEW_DOCUMENTS[accountId];
    const alreadyExists = documents.some((d) => d.id === template.id);
    const nextDoc: KnowledgeDocument = alreadyExists
      ? {
          ...template,
          id: `${template.id}-${Date.now()}`,
          savedAt: '刚刚同步',
        }
      : template;

    setDocuments((prev) => [nextDoc, ...prev]);
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === accountId
          ? { ...acc, pendingCount: 0, lastSynced: '刚刚' }
          : acc
      )
    );
    return nextDoc;
  };

  const createDocFromUrl = (rawUrl: string): KnowledgeDocument => {
    const cleaned = rawUrl.trim();
    const source = detectSourceFromUrl(cleaned);
    const id = `doc-url-${Date.now()}`;

    if (source === 'xiaohongshu') {
      return {
        ...SYNCABLE_NEW_DOCUMENTS.xiaohongshu,
        id,
        originalUrl: cleaned || SYNCABLE_NEW_DOCUMENTS.xiaohongshu.originalUrl,
        savedAt: '刚刚导入',
      };
    }
    if (source === 'x_thread') {
      return {
        ...SYNCABLE_NEW_DOCUMENTS.x_thread,
        id,
        originalUrl: cleaned || SYNCABLE_NEW_DOCUMENTS.x_thread.originalUrl,
        savedAt: '刚刚导入',
      };
    }
    if (source === 'wechat') {
      return {
        ...SYNCABLE_NEW_DOCUMENTS.wechat,
        id,
        originalUrl: cleaned || SYNCABLE_NEW_DOCUMENTS.wechat.originalUrl,
        savedAt: '刚刚导入',
      };
    }

    const isArxiv = source === 'arxiv';
    let parsedHost = 'web-article';
    try {
      parsedHost = new URL(
        cleaned.startsWith('http') ? cleaned : `https://${cleaned}`
      ).hostname;
    } catch {
      parsedHost = 'web-article';
    }
    return {
      id,
      collectionId: isArxiv ? 'col-rl-reward' : 'col-ideas-tools',
      title: isArxiv
        ? 'Reasoning Models & Tool-Augmented Search：论文核心方法速读'
        : '从零设计优雅的个人 AI 知识工作流：如何让收藏真正被吸收',
      subtitle: isArxiv
        ? '已自动拉取 arXiv 原文并完成结构化双语重排，摆脱手机双栏 PDF 缩放困扰。'
        : '已从原始网页提取完整正文与配图，剔除侧栏广告并重排为暖纸专栏格式。',
      source,
      sourceAccountLabel: isArxiv ? '论文阅读清单 · 刚刚导入' : '网页收藏链接 · 刚刚导入',
      originalUrl: cleaned || 'https://example.com/ai-reading-workflow',
      author: isArxiv ? 'arXiv Preprint' : '独立技术博客',
      authorHandle: isArxiv ? 'arXiv.org' : parsedHost,
      savedAt: '刚刚导入',
      readingMinutes: 4,
      topic: isArxiv ? 'RL & Reward' : '小想法新工具',
      tags: isArxiv ? ['arXiv', '中英对照', '新导入'] : ['知识工作流', '阅读体验', '新导入'],
      mediaType: isArxiv ? 'paper' : 'essay',
      coverFigureKey: isArxiv ? 'arxiv_test_time' : 'sync_xhs_mcp',
      tldr: [
        '原始链接已完整抓取并转存正文结构，不再受平台登录墙或防盗链影响。',
        '你可以直接点击任意段落高亮、写批注，或在阅读中唤出 Claude 伴读追问细节。',
      ],
      hasBilingual: isArxiv,
      progress: 0,
      status: 'unread',
      isTodayPick: true,
      blocks: isArxiv
        ? [
            {
              id: `${id}-1`,
              type: 'bilingual',
              en: 'Interleaving chain-of-thought reasoning with external retrieval allows compact models to verify intermediate hypotheses before committing to a final answer.',
              zh: '将思维链推理与外部检索交错执行，使轻量模型能够在给出最终结论前主动验证中间假设，显著减少幻觉。',
            },
            {
              id: `${id}-2`,
              type: 'figure',
              figureKey: 'arxiv_test_time',
              caption: '已自动提取论文图表并适配当前暖纸主题色板',
            },
          ]
        : [
            {
              id: `${id}-1`,
              type: 'figure',
              figureKey: 'sync_xhs_mcp',
              caption: '网页主图已本地转存并完成暖纸边框精排',
            },
            {
              id: `${id}-2`,
              type: 'paragraph',
              text: '当你把分散在小红书收藏、X 书签与微信里的现成链接汇聚到一个统一的阅读空间，真正的门槛就从“找不找得到”变成了“打不打得开、看不看得下去”。',
            },
            {
              id: `${id}-3`,
              type: 'quote',
              text: '最好的知识管理不是把 1000 篇文章塞进文件夹，而是把今天值得读的那 3 篇排得让你忍不住一口气读完。',
              attribution: '摘自刚刚导入的全文',
            },
          ],
    };
  };

  const isBlockHighlighted = (docId: string, blockId: string) =>
    notes.some((n) => n.docId === docId && n.blockId === blockId);

  const getNotesForBlock = (docId: string, blockId: string) =>
    notes.filter((n) => n.docId === docId && n.blockId === blockId);

  const toggleHighlight: AppContextValue['toggleHighlight'] = ({
    docId,
    blockId,
    excerpt,
  }) => {
    const existing = notes.find(
      (n) => n.docId === docId && n.blockId === blockId && !n.note && !n.aiAnswer
    );
    if (existing) {
      setNotes((prev) => prev.filter((n) => n.id !== existing.id));
      return;
    }
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;
    setNotes((prev) => [
      {
        id: `note-${Date.now()}`,
        docId,
        docTitle: doc.title,
        source: doc.source,
        blockId,
        excerpt,
        createdAt: '刚刚',
      },
      ...prev,
    ]);
  };

  const saveAnnotation: AppContextValue['saveAnnotation'] = ({
    docId,
    blockId,
    excerpt,
    note,
    aiAnswer,
  }) => {
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;
    setNotes((prev) => [
      {
        id: `note-${Date.now()}`,
        docId,
        docTitle: doc.title,
        source: doc.source,
        blockId,
        excerpt,
        note,
        aiAnswer,
        createdAt: '刚刚',
      },
      ...prev,
    ]);
  };

  const deleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const value = useMemo<AppContextValue>(
    () => ({
      documents,
      collections,
      syntheses,
      notes,
      accounts,
      prefs,
      theme,
      ingestOpen,
      captureMode,
      activePlatformId,
      ingestServerUrl,
      ingestServerOnline,
      serverDocCount,
      sourcesOverview,
      ingestLogs,
      setIngestServerUrl,
      refreshEngineStatus,
      setSourcesOverview,
      recordIngestLog,
      refreshPersistedDocs,
      openIngest: () => setCaptureMode('launcher'),
      openCapture,
      closeIngest: () => setCaptureMode('closed'),
      updatePrefs,
      setThemeId: (themeId) => updatePrefs({ themeId }),
      setFontStyle: (fontStyle) => updatePrefs({ fontStyle }),
      setBilingualMode: (bilingualMode) => updatePrefs({ bilingualMode }),
      getDocumentById,
      getCollectionById,
      getSynthesisByCollectionId,
      resynthesizeCollection,
      updateProgress,
      toggleDigested,
      addDocument,
      addDocuments,
      syncAccount,
      toggleHighlight,
      saveAnnotation,
      deleteNote,
      isBlockHighlighted,
      getNotesForBlock,
      createDocFromUrl,
    }),
    [
      documents,
      collections,
      syntheses,
      notes,
      accounts,
      prefs,
      theme,
      captureMode,
      activePlatformId,
      ingestServerUrl,
      ingestServerOnline,
      serverDocCount,
      sourcesOverview,
      ingestLogs,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
