import { Platform } from 'react-native';
import {
  EngineHealthSnapshot,
  KnowledgeDocument,
  PlatformAccountId,
  SourcePlatform,
  SourcesOverview,
} from '@/domain/types';
import type { DocStatus, HighlightNote, IngestLogEntry, KnowledgeSynthesis } from '@/domain/types';

function resolveDefaultServerUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const host = window.location.hostname || 'localhost';
    return `http://${host}:8787`;
  }
  return 'http://localhost:8787';
}

export const DEFAULT_INGEST_SERVER = resolveDefaultServerUrl();
export const DEFAULT_CLOUD_FEED_URL = 'https://img.jackeylove.me/folio/feed.json';
export const DEFAULT_CLOUD_RELEASE_URL = 'https://img.jackeylove.me/folio/release.json';
export const APP_GITHUB_REPO = 'jackeyloveseven/folio';

export interface AppReleaseCheck {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  apkUrl: string;
  releaseUrl: string;
  notes: string;
  assetName: string;
  assetSizeMB?: number;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export async function checkLatestAppRelease(
  currentVersion = '0.3.0'
): Promise<AppReleaseCheck> {
  // 1. 优先从 Cloudflare R2 云端清单检查（国内免梯直连）
  try {
    const r2Ctrl = new AbortController();
    const r2Timer = setTimeout(() => r2Ctrl.abort(), 6000);
    const r2Res = await fetch(`${DEFAULT_CLOUD_RELEASE_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: r2Ctrl.signal,
    });
    clearTimeout(r2Timer);
    if (r2Res.ok) {
      const data = (await r2Res.json()) as {
        version?: string;
        tag?: string;
        apkUrl?: string;
        fallbackApkUrl?: string;
        releaseUrl?: string;
        notes?: string;
        assetName?: string;
        assetSizeMB?: number;
      };
      const latestVersion =
        String(data.version || data.tag || '').replace(/^v/i, '') || currentVersion;
      return {
        currentVersion,
        latestVersion,
        hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
        apkUrl: data.apkUrl || data.fallbackApkUrl || '',
        releaseUrl:
          data.releaseUrl ||
          data.fallbackApkUrl ||
          `https://github.com/${APP_GITHUB_REPO}/releases`,
        notes: String(data.notes || '').trim().slice(0, 320),
        assetName: data.assetName || '',
        assetSizeMB: data.assetSizeMB,
      };
    }
  } catch {
    // R2 清单不可用时自动降级到 GitHub Releases API
  }

  // 2. 兜底回退 GitHub Releases API
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://api.github.com/repos/${APP_GITHUB_REPO}/releases/latest`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      throw new Error(`检查更新失败（R2 暂不可用，GitHub HTTP ${res.status}）`);
    }
    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string; size?: number }[];
    };
    const latestVersion = String(data.tag_name || '').replace(/^v/i, '') || currentVersion;
    const apkAsset = (data.assets || []).find((a) =>
      String(a.name || '').toLowerCase().endsWith('.apk')
    );
    return {
      currentVersion,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      apkUrl: apkAsset?.browser_download_url || '',
      releaseUrl: data.html_url || `https://github.com/${APP_GITHUB_REPO}/releases`,
      notes: String(data.body || data.name || '').trim().slice(0, 320),
      assetName: apkAsset?.name || '',
      assetSizeMB: apkAsset?.size ? Number((apkAsset.size / (1024 * 1024)).toFixed(1)) : undefined,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('检查更新超时（R2 与 GitHub 均不可达），请稍后重试');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const DEFAULT_SOURCES_OVERVIEW: SourcesOverview = {
  xiaohongshu: {
    id: 'xiaohongshu',
    connected: false,
    mode: 'cookie',
    accountHint: '未绑定本机登录态（支持口令快录）',
    hasCredential: false,
    updatedAt: '',
  },
  x_thread: {
    id: 'x_thread',
    connected: true,
    mode: 'fxtwitter_public',
    accountHint: 'FxTwitter 公开推文直抓已就绪',
    hasCredential: false,
    updatedAt: '',
  },
  wechat: {
    id: 'wechat',
    connected: true,
    mode: 'link_proxy',
    accountHint: '公众号直抓 + 防盗链图片代理',
    hasCredential: false,
    updatedAt: '',
  },
  mcp: {
    enabled: false,
    providerName: 'Firecrawl / 自定义 MCP 抓取桥接',
    endpointUrl: '',
    preferMcpForWeb: false,
    updatedAt: '',
  },
};

export async function checkIngestServer(serverUrl = DEFAULT_INGEST_SERVER): Promise<{
  online: boolean;
  count: number;
  sources?: SourcesOverview;
  health?: EngineHealthSnapshot;
}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const res = await fetch(`${serverUrl}/api/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { online: false, count: 0 };
    const data = (await res.json()) as {
      ok?: boolean;
      count?: number;
      sources?: SourcesOverview;
      ai?: EngineHealthSnapshot['ai'];
      reader?: EngineHealthSnapshot['reader'];
      imageCache?: EngineHealthSnapshot['imageCache'];
    };
    return {
      online: !!data.ok,
      count: data.count ?? 0,
      sources: data.sources,
      health: {
        ai: data.ai,
        reader: data.reader,
        imageCache: data.imageCache,
      },
    };
  } catch {
    return { online: false, count: 0 };
  }
}

export async function fetchPersistedDocuments(
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<KnowledgeDocument[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2600);
    const res = await fetch(`${serverUrl}/api/documents`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { documents?: KnowledgeDocument[] };
    return Array.isArray(data.documents) ? data.documents : [];
  } catch {
    return [];
  }
}

export async function savePlatformSourceConfig(params: {
  target: PlatformAccountId;
  mode?: string;
  accountHint?: string;
  cookie?: string;
  bearerToken?: string;
  rssUrls?: string;
  userId?: string;
  disconnect?: boolean;
  serverUrl?: string;
}): Promise<SourcesOverview> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/sources/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { sources?: SourcesOverview; error?: string };
  if (!res.ok || !data.sources) {
    throw new Error(data.error || '保存来源配置失败');
  }
  return data.sources;
}

export async function testPlatformSourceConnection(params: {
  target: PlatformAccountId;
  serverUrl?: string;
}): Promise<{ ok: boolean; message: string; accountHint?: string; sources?: SourcesOverview }> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${base}/api/sources/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: params.target }),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      accountHint?: string;
      sources?: SourcesOverview;
    };
    return {
      ok: Boolean(data.ok),
      message: data.message || (data.ok ? '连通性正常' : '连接测试失败'),
      accountHint: data.accountHint,
      sources: data.sources,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('连通性检查超时，请确认本机网络与引擎状态');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function syncPlatformViaServer(params: {
  platform: PlatformAccountId;
  limit?: number;
  collectionId?: string;
  serverUrl?: string;
}): Promise<{
  ok: boolean;
  fetched: number;
  added: number;
  skipped: number;
  documents: KnowledgeDocument[];
  errors: { url: string; message: string }[];
  message: string;
}> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(`${base}/api/sources/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: params.platform,
        limit: params.limit ?? 10,
        collectionId: params.collectionId,
      }),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      ok?: boolean;
      fetched?: number;
      added?: number;
      skipped?: number;
      documents?: KnowledgeDocument[];
      errors?: { url: string; message: string }[];
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `同步失败（HTTP ${res.status}）`);
    }
    return {
      ok: Boolean(data.ok),
      fetched: data.fetched ?? 0,
      added: data.added ?? 0,
      skipped: data.skipped ?? 0,
      documents: data.documents ?? [],
      errors: data.errors ?? [],
      message: data.message || '同步完成',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('平台同步超时（90s），请减少单次数量或检查网络');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function updateDocumentViaServer(params: {
  docId: string;
  collectionId?: string;
  title?: string;
  status?: DocStatus;
  serverUrl?: string;
}): Promise<KnowledgeDocument> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/documents/${encodeURIComponent(params.docId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collectionId: params.collectionId,
      title: params.title,
      status: params.status,
    }),
  });
  const data = (await res.json()) as { document?: KnowledgeDocument; error?: string };
  if (!res.ok || !data.document) {
    throw new Error(data.error || `更新文档失败（HTTP ${res.status}）`);
  }
  return data.document;
}

export async function deleteDocumentViaServer(params: {
  docId: string;
  serverUrl?: string;
}): Promise<{ count: number }> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/documents/${encodeURIComponent(params.docId)}`, {
    method: 'DELETE',
  });
  const data = (await res.json()) as { count?: number; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `删除文档失败（HTTP ${res.status}）`);
  }
  return { count: data.count ?? 0 };
}

export async function fetchCloudFeed(
  feedUrl = DEFAULT_CLOUD_FEED_URL,
  opts?: { etag?: string; force?: boolean }
): Promise<{
  notModified?: boolean;
  count: number;
  updatedAt: string;
  etag: string;
  documents: KnowledgeDocument[];
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const useConditional = !opts?.force && !!opts?.etag;
    const reqUrl = useConditional
      ? feedUrl
      : `${feedUrl}${feedUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const headers: Record<string, string> = {};
    if (useConditional && opts?.etag) {
      headers['If-None-Match'] = opts.etag;
    }
    const res = await fetch(reqUrl, {
      cache: useConditional ? 'no-cache' : 'no-store',
      headers,
      signal: controller.signal,
    });
    if (res.status === 304) {
      return {
        notModified: true,
        count: 0,
        updatedAt: '',
        etag: opts?.etag || '',
        documents: [],
      };
    }
    if (!res.ok) {
      throw new Error(`云端 Feed 请求失败（HTTP ${res.status}）`);
    }
    const data = (await res.json()) as {
      count?: number;
      updatedAt?: string;
      documents?: KnowledgeDocument[];
    };
    const docs = Array.isArray(data.documents) ? data.documents : [];
    return {
      notModified: false,
      count: data.count ?? docs.length,
      updatedAt: data.updatedAt || '',
      etag: res.headers.get('etag') || '',
      documents: docs,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('拉取 R2 云端内容超时（12s），请检查网络');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function publishToCloudR2(
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<{ ok: boolean; url: string; count: number; bytes: number; bucketUsedMB?: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(`${serverUrl}/api/publish-r2`, {
      method: 'POST',
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      ok?: boolean;
      url?: string;
      count?: number;
      bytes?: number;
      bucketUsedMB?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `推送 R2 失败（HTTP ${res.status}）`);
    }
    return {
      ok: true,
      url: data.url || DEFAULT_CLOUD_FEED_URL,
      count: data.count ?? 0,
      bytes: data.bytes ?? 0,
      bucketUsedMB: data.bucketUsedMB,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('推送 R2 超时（90s）');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function translateDocumentViaServer(params: {
  docId: string;
  serverUrl?: string;
}): Promise<KnowledgeDocument> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(
      `${base}/api/documents/${encodeURIComponent(params.docId)}/translate`,
      { method: 'POST', signal: controller.signal }
    );
    const data = (await res.json()) as { document?: KnowledgeDocument; error?: string };
    if (!res.ok || !data.document) {
      throw new Error(data.error || `双语翻译失败（HTTP ${res.status}）`);
    }
    return data.document;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('双语翻译超时（90s），请稍后重试');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function ocrDocumentImagesViaServer(params: {
  docId: string;
  serverUrl?: string;
}): Promise<{ document: KnowledgeDocument; model?: string }> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    const res = await fetch(`${base}/api/ocr-images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ docId: params.docId }),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      document?: KnowledgeDocument;
      model?: string;
      error?: string;
    };
    if (!res.ok || !data.document) {
      throw new Error(data.error || `识图失败（HTTP ${res.status}）`);
    }
    return { document: data.document, model: data.model };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('AI 识图超时（75s），请稍后重试');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function saveMcpBridgeConfig(params: {
  enabled: boolean;
  providerName: string;
  endpointUrl: string;
  preferMcpForWeb: boolean;
  serverUrl?: string;
}): Promise<SourcesOverview> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/sources/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'mcp', ...params }),
  });
  const data = (await res.json()) as { sources?: SourcesOverview; error?: string };
  if (!res.ok || !data.sources) {
    throw new Error(data.error || '保存 MCP 配置失败');
  }
  return data.sources;
}

export async function ingestUrlsViaServer(params: {
  urls: string[];
  collectionId?: string;
  serverUrl?: string;
}): Promise<{
  documents: KnowledgeDocument[];
  errors: { url: string; message: string }[];
}> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await fetch(`${base}/api/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        urls: params.urls,
        collectionId: params.collectionId || undefined,
      }),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      documents?: KnowledgeDocument[];
      errors?: { url: string; message: string }[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `抓取失败（HTTP ${res.status}）`);
    }
    return {
      documents: data.documents ?? [],
      errors: data.errors ?? [],
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('批量抓取超时（120s），请减少本批链接数或检查引擎网络');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function ingestRawTextViaServer(params: {
  title?: string;
  url?: string;
  rawText: string;
  source?: SourcePlatform;
  collectionId?: string;
  serverUrl?: string;
}): Promise<KnowledgeDocument> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${base}/api/ingest-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      document?: KnowledgeDocument;
      error?: string;
    };
    if (!res.ok || !data.document) {
      throw new Error(data.error || '文本快录失败');
    }
    return data.document;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('文本快录超时（30s），请检查本地引擎是否在线');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function ingestPdfViaServer(params: {
  fileName: string;
  base64Data: string;
  title?: string;
  collectionId?: string;
  serverUrl?: string;
}): Promise<KnowledgeDocument> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${base}/api/ingest-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      document?: KnowledgeDocument;
      error?: string;
    };
    if (!res.ok || !data.document) {
      throw new Error(data.error || 'PDF 解析入库失败');
    }
    return data.document;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('PDF 解析入库超时（60s），请缩小文件或检查本地引擎');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface CompanionChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export async function askCompanionViaServer(params: {
  question: string;
  excerpt: string;
  docTitle: string;
  history?: CompanionChatTurn[];
  serverUrl?: string;
}): Promise<{ answer: string; model: string }> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 70000);
  try {
    const res = await fetch(`${base}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: params.question,
        excerpt: params.excerpt,
        docTitle: params.docTitle,
        history: params.history || [],
      }),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      answer?: string;
      model?: string;
      error?: string;
    };
    if (!res.ok || !data.answer) {
      throw new Error(data.error || `伴读请求失败（HTTP ${res.status}）`);
    }
    return { answer: data.answer, model: data.model || '' };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('伴读请求超时，请检查引擎的 AI 接口配置');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface SynthesisSourceDoc {
  id: string;
  title: string;
  subtitle?: string;
  tldr?: string[];
}

export interface SynthesisSourceNote {
  excerpt: string;
  note?: string;
}

export interface SynthesisVersion {
  version: string;
  modelLabel: string;
  updatedAt: string;
  synthesizedDocCount: number;
  coreMentalModel: string;
  pillars: { title: string; summary: string; keyPoints: string[]; citedDocIds: string[] }[];
  pitfalls: string[];
  openQuestions: string[];
  savedAt: string;
}

export async function synthesizeCollectionViaServer(params: {
  collectionId: string;
  collectionName: string;
  collectionDescription?: string;
  previousVersion?: string;
  documents: SynthesisSourceDoc[];
  notes?: SynthesisSourceNote[];
  serverUrl?: string;
}): Promise<{ synthesis: KnowledgeSynthesis; model: string; versions?: SynthesisVersion[] }> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(`${base}/api/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    const data = (await res.json()) as {
      synthesis?: KnowledgeSynthesis;
      model?: string;
      versions?: SynthesisVersion[];
      error?: string;
    };
    if (!res.ok || !data.synthesis) {
      throw new Error(data.error || `提炼失败（HTTP ${res.status}）`);
    }
    return { synthesis: data.synthesis, model: data.model || '', versions: data.versions };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('提炼超时，请检查引擎的 AI 接口配置');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSynthesisHistory(
  collectionId: string,
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<SynthesisVersion[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `${serverUrl}/api/synthesis-history?collectionId=${encodeURIComponent(collectionId)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { versions?: SynthesisVersion[] };
    return Array.isArray(data.versions) ? data.versions : [];
  } catch {
    return [];
  }
}

export interface ExportSourceDoc {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  source?: string;
  originalUrl: string;
}

export async function exportCollectionViaServer(params: {
  collectionId: string;
  collectionName: string;
  collectionDescription?: string;
  synthesis?: KnowledgeSynthesis | null;
  documents: ExportSourceDoc[];
  serverUrl?: string;
}): Promise<{ filename: string; relativePath: string; url: string }> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    filename?: string;
    relativePath?: string;
    url?: string;
    error?: string;
  };
  if (!res.ok || !data.filename || !data.url) {
    throw new Error(data.error || `导出失败（HTTP ${res.status}）`);
  }
  return { filename: data.filename, relativePath: data.relativePath || '', url: data.url };
}

export interface PersistedAppState {
  initialized: boolean;
  notes: HighlightNote[];
  progress: Record<string, { progress: number; status: DocStatus }>;
}

export async function fetchAppState(
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<PersistedAppState> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${serverUrl}/api/state`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('state unavailable');
    const data = (await res.json()) as Partial<PersistedAppState>;
    return {
      initialized: Boolean(data.initialized),
      notes: Array.isArray(data.notes) ? data.notes : [],
      progress: data.progress && typeof data.progress === 'object' ? data.progress : {},
    };
  } catch {
    return { initialized: false, notes: [], progress: {} };
  }
}

export async function saveAppState(
  state: { notes: HighlightNote[]; progress: PersistedAppState['progress'] },
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<void> {
  const res = await fetch(`${serverUrl}/api/state`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) throw new Error(`阅读状态保存失败（HTTP ${res.status}）`);
}

export async function fetchIngestLogs(
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<IngestLogEntry[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${serverUrl}/api/logs`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { logs?: IngestLogEntry[] };
    return Array.isArray(data.logs) ? data.logs : [];
  } catch {
    return [];
  }
}

export async function saveIngestLog(
  log: IngestLogEntry,
  serverUrl = DEFAULT_INGEST_SERVER
): Promise<void> {
  const res = await fetch(`${serverUrl}/api/logs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(log),
  });
  if (!res.ok) throw new Error(`导入日志保存失败（HTTP ${res.status}）`);
}
