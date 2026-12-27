import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BilingualMode,
  CaptureSheetMode,
  CollectionCategory,
  ConnectedAccount,
  EngineHealthSnapshot,
  HighlightNote,
  IngestLogEntry,
  KnowledgeDocument,
  KnowledgeSynthesis,
  PlatformAccountId,
  ReaderPreferences,
  SourcesOverview,
} from '@/domain/types';
import {
  INITIAL_ACCOUNTS,
  INITIAL_NOTES,
  SEED_DOCUMENTS,
} from '@/data/seedDocuments';
import { INITIAL_SYNTHESES, USER_COLLECTIONS } from '@/data/collections';
import {
  checkIngestServer,
  DEFAULT_CLOUD_FEED_URL,
  DEFAULT_INGEST_SERVER,
  DEFAULT_SOURCES_OVERVIEW,
  deleteDocumentViaServer,
  fetchAppState,
  fetchCloudFeed,
  fetchIngestLogs,
  fetchPersistedDocuments,
  ocrDocumentImagesViaServer,
  publishToCloudR2,
  saveAppState,
  saveIngestLog,
  syncPlatformViaServer,
  synthesizeCollectionViaServer,
  translateDocumentViaServer,
  updateDocumentViaServer,
} from '@/services/ingestClient';
import type { PersistedAppState, SynthesisVersion } from '@/services/ingestClient';
import {
  loadCloudDocsCache,
  loadLocalAppState,
  saveCloudDocsCache,
  saveLocalAppState,
} from '@/utils/cloudCache';
import { FontStyleId, ThemeId, ThemePalette, THEMES } from '@/theme/tokens';

const STORAGE_KEY_PREFS = '@folio/prefs_v1';
const STORAGE_KEY_SERVER = '@folio/ingest_server_v1';
const STORAGE_KEY_CLOUD_FEED = '@folio/cloud_feed_url_v1';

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
  engineHealth: EngineHealthSnapshot | null;
  cloudFeedUrl: string;
  cloudUpdatedAt: string;
  sourcesOverview: SourcesOverview;
  ingestLogs: IngestLogEntry[];
  setIngestServerUrl: (url: string) => void;
  setCloudFeedUrl: (url: string) => void;
  syncFromCloudFeed: (overrideUrl?: string) => Promise<{ count: number; updatedAt: string }>;
  publishToCloudFeed: () => Promise<{ url: string; count: number; bucketUsedMB?: number }>;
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
  resynthesizeCollection: (collectionId: string) => Promise<SynthesisVersion[]>;
  updateProgress: (docId: string, progress: number) => void;
  toggleDigested: (docId: string) => void;
  addDocument: (doc: KnowledgeDocument) => void;
  addDocuments: (docs: KnowledgeDocument[]) => void;
  deleteDocument: (docId: string) => Promise<void>;
  updateDocumentCollection: (docId: string, collectionId: string) => Promise<void>;
  ocrDocumentImages: (docId: string) => Promise<KnowledgeDocument>;
  translateDocument: (docId: string) => Promise<KnowledgeDocument>;
  syncAccount: (accountId: PlatformAccountId) => Promise<{
    online: boolean;
    added: number;
    fetched?: number;
    skipped?: number;
    serverCount: number;
    connected: boolean;
    message?: string;
  }>;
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
}

const DEFAULT_PREFS: ReaderPreferences = {
  themeId: 'paper',
  fontStyle: 'sans',
  fontSize: 15,
  lineHeightScale: 1.52,
  bilingualMode: 'bilingual',
  feedLayout: 'editorial',
  showHeroCover: true,
  hideIncompleteCards: false,
  enableLaunchSplash: true,
};

const AppContext = createContext<AppContextValue | null>(null);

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
  const [engineHealth, setEngineHealth] = useState<EngineHealthSnapshot | null>(null);
  const [cloudFeedUrl, setCloudFeedUrlState] = useState(DEFAULT_CLOUD_FEED_URL);
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState('');
  const [sourcesOverview, setSourcesOverview] = useState<SourcesOverview>(DEFAULT_SOURCES_OVERVIEW);
  const [ingestLogs, setIngestLogs] = useState<IngestLogEntry[]>([]);
  // 启动恢复完成前禁止自动回写，避免用初始状态覆盖服务端或本地已保存的笔记/进度。
  const stateReadyRef = useRef(false);
  const cloudEtagRef = useRef('');

  const ingestOpen = captureMode !== 'closed';

  const openCapture = useCallback((
    mode: Exclude<CaptureSheetMode, 'closed'>,
    platformId?: PlatformAccountId
  ) => {
    if (platformId) setActivePlatformId(platformId);
    setCaptureMode(mode);
  }, []);

  const recordIngestLog = useCallback((entry: Omit<IngestLogEntry, 'id' | 'createdAt'>) => {
    const now = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const log: IngestLogEntry = {
      ...entry,
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: now,
    };
    setIngestLogs((prev) => [log, ...prev.slice(0, 29)]);
    // 落盘失败不影响本地日志展示（引擎离线时静默降级）。
    saveIngestLog(log, ingestServerUrl).catch(() => {});
  }, [ingestServerUrl]);

  const mergePersistedDocs = useCallback((persisted: KnowledgeDocument[]) => {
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
  }, []);

  const setIngestServerUrl = useCallback((url: string) => {
    const cleaned = url.trim().replace(/\/+$/, '') || DEFAULT_INGEST_SERVER;
    setIngestServerUrlState(cleaned);
    AsyncStorage.setItem(STORAGE_KEY_SERVER, cleaned).catch(() => {});
  }, []);

  const setCloudFeedUrl = useCallback((url: string) => {
    const cleaned = url.trim() || DEFAULT_CLOUD_FEED_URL;
    setCloudFeedUrlState(cleaned);
    AsyncStorage.setItem(STORAGE_KEY_CLOUD_FEED, cleaned).catch(() => {});
  }, []);

  const syncFromCloudFeed = useCallback(async (overrideUrl?: string) => {
    const target = overrideUrl || cloudFeedUrl;
    const res = await fetchCloudFeed(target, { force: true });
    if (res.etag) cloudEtagRef.current = res.etag;
    if (res.documents.length > 0) {
      mergePersistedDocs(res.documents);
      saveCloudDocsCache({
        updatedAt: res.updatedAt,
        etag: res.etag,
        documents: res.documents,
      }).catch(() => {});
    }
    if (res.updatedAt) setCloudUpdatedAt(res.updatedAt);
    return { count: res.documents.length, updatedAt: res.updatedAt };
  }, [cloudFeedUrl, mergePersistedDocs]);

  const publishToCloudFeed = useCallback(async () => {
    const res = await publishToCloudR2(ingestServerUrl);
    setCloudUpdatedAt(new Date().toISOString());
    return { url: res.url, count: res.count, bucketUsedMB: res.bucketUsedMB };
  }, [ingestServerUrl]);

  const refreshPersistedDocs = useCallback(async (overrideUrl?: string) => {
    const target = overrideUrl || ingestServerUrl;
    const persisted = await fetchPersistedDocuments(target);
    mergePersistedDocs(persisted);
    return persisted.length;
  }, [ingestServerUrl, mergePersistedDocs]);

  const refreshEngineStatus = useCallback(async (overrideUrl?: string) => {
    const target = overrideUrl || ingestServerUrl;
    const health = await checkIngestServer(target);
    setIngestServerOnline(health.online);
    setServerDocCount(health.count);
    if (health.health) setEngineHealth(health.health);
    if (health.sources) {
      setSourcesOverview(health.sources);
    }
    if (health.online) {
      await refreshPersistedDocs(target);
    }
    return health.online;
  }, [ingestServerUrl, refreshPersistedDocs]);

  const restoreAppState = useCallback(async (serverUrl: string) => {
    const state = await fetchAppState(serverUrl);
    if (state.initialized) {
      setNotes(state.notes);
      setDocuments((prev) =>
        prev.map((d) => {
          const saved = state.progress[d.id];
          return saved ? { ...d, progress: saved.progress, status: saved.status } : d;
        })
      );
    }
    stateReadyRef.current = true;
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY_PREFS)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
        setPrefs((prev) => ({ ...prev, ...parsed }));
      })
      .catch(() => {});

    Promise.all([
      AsyncStorage.getItem(STORAGE_KEY_SERVER).catch(() => null),
      AsyncStorage.getItem(STORAGE_KEY_CLOUD_FEED).catch(() => null),
      loadCloudDocsCache().catch(() => null),
      loadLocalAppState().catch(() => null),
    ])
      .then(async ([savedServer, savedFeed, cachedCloud, cachedState]) => {
        if (!active) return;

        // 1. 先立即从分片缓存与本地状态恢复，确保 Android/Web 无网秒开
        if (cachedCloud && cachedCloud.documents.length > 0) {
          cloudEtagRef.current = cachedCloud.etag || '';
          mergePersistedDocs(cachedCloud.documents);
          if (cachedCloud.updatedAt) setCloudUpdatedAt(cachedCloud.updatedAt);
        }
        if (cachedState) {
          if (Array.isArray(cachedState.notes)) {
            setNotes(cachedState.notes);
          }
          if (cachedState.progress && Object.keys(cachedState.progress).length > 0) {
            const savedProgress = cachedState.progress;
            setDocuments((prev) =>
              prev.map((d) => {
                const s = savedProgress[d.id];
                return s ? { ...d, progress: s.progress, status: s.status } : d;
              })
            );
          }
        }
        stateReadyRef.current = true;

        const resolved = savedServer || DEFAULT_INGEST_SERVER;
        const resolvedFeed = savedFeed || DEFAULT_CLOUD_FEED_URL;
        if (savedServer) setIngestServerUrlState(savedServer);
        if (savedFeed) setCloudFeedUrlState(savedFeed);

        // 2. 后台并发检查本地引擎与 R2 ETag 校验（未变更返回 304，0 字节零重绘）
        const [health, cloud] = await Promise.all([
          checkIngestServer(resolved),
          fetchCloudFeed(resolvedFeed, { etag: cloudEtagRef.current || undefined }).catch(
            () => null
          ),
        ]);
        if (!active) return;
        setIngestServerOnline(health.online);
        setServerDocCount(health.count);
        if (health.health) setEngineHealth(health.health);
        if (health.sources) setSourcesOverview(health.sources);
        if (health.online) {
          const persisted = await fetchPersistedDocuments(resolved);
          if (active && persisted.length > 0) mergePersistedDocs(persisted);
          const logs = await fetchIngestLogs(resolved);
          if (active && logs.length > 0) setIngestLogs(logs);
          await restoreAppState(resolved);
        } else if (cloud && !cloud.notModified && cloud.documents.length > 0) {
          cloudEtagRef.current = cloud.etag || '';
          mergePersistedDocs(cloud.documents);
          if (cloud.updatedAt) setCloudUpdatedAt(cloud.updatedAt);
          saveCloudDocsCache({
            updatedAt: cloud.updatedAt,
            etag: cloud.etag,
            documents: cloud.documents,
          }).catch(() => {});
        }
      })
      .catch(() => {
        stateReadyRef.current = true;
        if (active) setIngestServerOnline(false);
      });

    return () => {
      active = false;
    };
  }, [mergePersistedDocs, restoreAppState]);

  // 高亮批注与阅读进度自动落盘：手机端始终写入本地 AsyncStorage；引擎在线时同步落盘到电脑端。
  useEffect(() => {
    if (!stateReadyRef.current) return;
    const timer = setTimeout(() => {
      const progress: PersistedAppState['progress'] = {};
      documents.forEach((d) => {
        if (d.progress > 0 || d.status !== 'unread') {
          progress[d.id] = { progress: d.progress, status: d.status };
        }
      });
      saveLocalAppState({ notes, progress }).catch(() => {});
      if (ingestServerOnline === true) {
        saveAppState({ notes, progress }, ingestServerUrl).catch(() => {});
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [notes, documents, ingestServerOnline, ingestServerUrl]);

  const updatePrefs = useCallback((patch: Partial<ReaderPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const theme = THEMES[prefs.themeId];

  const getDocumentById = useCallback((id: string) => documents.find((d) => d.id === id), [documents]);
  const getCollectionById = useCallback((id: string) => collections.find((c) => c.id === id), [collections]);
  const getSynthesisByCollectionId = useCallback((id: string) => syntheses[id], [syntheses]);

  const resynthesizeCollection = useCallback(async (collectionId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return [];
    const colDocs = documents.filter((d) => d.collectionId === collectionId);
    const colNotes = notes.filter((n) => colDocs.some((d) => d.id === n.docId));
    const prev = syntheses[collectionId];

    const { synthesis, model, versions } = await synthesizeCollectionViaServer({
      collectionId,
      collectionName: col.name,
      collectionDescription: col.description,
      previousVersion: prev?.version,
      documents: colDocs.map((d) => ({
        id: d.id,
        title: d.title,
        subtitle: d.subtitle,
        tldr: d.tldr,
      })),
      notes: colNotes.map((n) => ({ excerpt: n.excerpt, note: n.note })),
      serverUrl: ingestServerUrl,
    });

    // 架构图由前端主题色矢量图渲染，服务端只产出文字脉络，故合并沿用旧图。
    const merged: KnowledgeSynthesis = {
      ...synthesis,
      architectureFigureKey: prev?.architectureFigureKey,
      architectureCaption: prev?.architectureCaption || synthesis.architectureCaption,
      coreMentalModel: synthesis.coreMentalModel || prev?.coreMentalModel || '',
      pitfalls: synthesis.pitfalls.length ? synthesis.pitfalls : prev?.pitfalls || [],
      openQuestions: synthesis.openQuestions.length
        ? synthesis.openQuestions
        : prev?.openQuestions || [],
    };
    setSyntheses((curr) => ({ ...curr, [collectionId]: merged }));
    recordIngestLog({
      kind: 'sync',
      title: `「${col.name}」${merged.version} 增量提炼`,
      target: model || 'AI 提炼引擎',
      status: 'success',
      detail: `纳入 ${colDocs.length} 篇全文与 ${colNotes.length} 条批注，生成 ${merged.pillars.length} 条演进脉络`,
    });
    return versions || [];
  }, [collections, documents, notes, syntheses, ingestServerUrl, recordIngestLog]);

  const updateProgress = useCallback((docId: string, progress: number) => {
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
  }, []);

  const toggleDigested = useCallback((docId: string) => {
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
  }, []);

  const addDocument = useCallback((doc: KnowledgeDocument) => {
    setDocuments((prev) => {
      const filtered = prev.filter(
        (item) =>
          item.id !== doc.id &&
          !(item.id.startsWith('live-') && item.originalUrl === doc.originalUrl)
      );
      return [doc, ...filtered];
    });
  }, []);

  const addDocuments = useCallback((docs: KnowledgeDocument[]) => {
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
  }, []);

  const deleteDocument = useCallback(async (docId: string) => {
    if (docId.startsWith('live-') && ingestServerOnline) {
      const res = await deleteDocumentViaServer({ docId, serverUrl: ingestServerUrl });
      setServerDocCount(res.count);
    }
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    setNotes((prev) => prev.filter((n) => n.docId !== docId));
  }, [ingestServerOnline, ingestServerUrl]);

  const updateDocumentCollection = useCallback(async (docId: string, collectionId: string) => {
    const colName = collections.find((c) => c.id === collectionId)?.name;
    if (docId.startsWith('live-') && ingestServerOnline) {
      const updated = await updateDocumentViaServer({
        docId,
        collectionId,
        serverUrl: ingestServerUrl,
      });
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      return;
    }
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId
          ? { ...d, collectionId, topic: colName || d.topic }
          : d
      )
    );
  }, [collections, ingestServerOnline, ingestServerUrl]);

  const ocrDocumentImages = useCallback(async (docId: string) => {
    const res = await ocrDocumentImagesViaServer({ docId, serverUrl: ingestServerUrl });
    setDocuments((prev) => prev.map((d) => (d.id === docId ? res.document : d)));
    return res.document;
  }, [ingestServerUrl]);

  const translateDocument = useCallback(async (docId: string) => {
    const updated = await translateDocumentViaServer({ docId, serverUrl: ingestServerUrl });
    setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    return updated;
  }, [ingestServerUrl]);

  // 真实同步：调用 /api/sources/sync 从本人平台收藏/书签/RSS 拉取新内容并合并到本地。
  const syncAccount = useCallback(async (accountId: PlatformAccountId) => {
    const health = await checkIngestServer(ingestServerUrl);
    if (!health.online) {
      return {
        online: false,
        added: 0,
        serverCount: 0,
        connected: false,
        message: '本地引擎未连接，请先运行 npm run ingest-server',
      };
    }
    setIngestServerOnline(true);
    setServerDocCount(health.count);
    if (health.health) setEngineHealth(health.health);
    if (health.sources) setSourcesOverview(health.sources);
    if (!stateReadyRef.current) await restoreAppState(ingestServerUrl);

    const syncRes = await syncPlatformViaServer({
      platform: accountId,
      limit: 10,
      serverUrl: ingestServerUrl,
    });
    if (syncRes.documents.length > 0) {
      addDocuments(syncRes.documents);
    }
    const persisted = await fetchPersistedDocuments(ingestServerUrl);
    mergePersistedDocs(persisted);
    setServerDocCount(persisted.length || health.count + syncRes.added);

    const connected = Boolean(health.sources?.[accountId]?.connected);
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === accountId
          ? {
              ...acc,
              pendingCount: 0,
              lastSynced: '刚刚',
            }
          : acc
      )
    );
    return {
      online: true,
      added: syncRes.added,
      fetched: syncRes.fetched,
      skipped: syncRes.skipped,
      serverCount: persisted.length || health.count,
      connected,
      message: syncRes.message,
    };
  }, [ingestServerUrl, restoreAppState, addDocuments, mergePersistedDocs]);

  const isBlockHighlighted = useCallback((docId: string, blockId: string) =>
    notes.some((n) => n.docId === docId && n.blockId === blockId), [notes]);

  const getNotesForBlock = useCallback((docId: string, blockId: string) =>
    notes.filter((n) => n.docId === docId && n.blockId === blockId), [notes]);

  const toggleHighlight: AppContextValue['toggleHighlight'] = useCallback(({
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
  }, [notes, documents]);

  const saveAnnotation: AppContextValue['saveAnnotation'] = useCallback(({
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
  }, [documents]);

  const deleteNote = useCallback((noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  }, []);

  const openIngest = useCallback(() => setCaptureMode('launcher'), []);
  const closeIngest = useCallback(() => setCaptureMode('closed'), []);
  const setThemeId = useCallback((themeId: ThemeId) => updatePrefs({ themeId }), [updatePrefs]);
  const setFontStyle = useCallback((fontStyle: FontStyleId) => updatePrefs({ fontStyle }), [updatePrefs]);
  const setBilingualMode = useCallback((bilingualMode: BilingualMode) => updatePrefs({ bilingualMode }), [updatePrefs]);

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
      engineHealth,
      cloudFeedUrl,
      cloudUpdatedAt,
      sourcesOverview,
      ingestLogs,
      setIngestServerUrl,
      setCloudFeedUrl,
      syncFromCloudFeed,
      publishToCloudFeed,
      refreshEngineStatus,
      setSourcesOverview,
      recordIngestLog,
      refreshPersistedDocs,
      openIngest,
      openCapture,
      closeIngest,
      updatePrefs,
      setThemeId,
      setFontStyle,
      setBilingualMode,
      getDocumentById,
      getCollectionById,
      getSynthesisByCollectionId,
      resynthesizeCollection,
      updateProgress,
      toggleDigested,
      addDocument,
      addDocuments,
      deleteDocument,
      updateDocumentCollection,
      ocrDocumentImages,
      translateDocument,
      syncAccount,
      toggleHighlight,
      saveAnnotation,
      deleteNote,
      isBlockHighlighted,
      getNotesForBlock,
    }),
    [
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
      engineHealth,
      cloudFeedUrl,
      cloudUpdatedAt,
      sourcesOverview,
      ingestLogs,
      setIngestServerUrl,
      setCloudFeedUrl,
      syncFromCloudFeed,
      publishToCloudFeed,
      refreshEngineStatus,
      recordIngestLog,
      refreshPersistedDocs,
      openIngest,
      openCapture,
      closeIngest,
      updatePrefs,
      setThemeId,
      setFontStyle,
      setBilingualMode,
      getDocumentById,
      getCollectionById,
      getSynthesisByCollectionId,
      resynthesizeCollection,
      updateProgress,
      toggleDigested,
      addDocument,
      addDocuments,
      deleteDocument,
      updateDocumentCollection,
      ocrDocumentImages,
      translateDocument,
      syncAccount,
      toggleHighlight,
      saveAnnotation,
      deleteNote,
      isBlockHighlighted,
      getNotesForBlock,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
