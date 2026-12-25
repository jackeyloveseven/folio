import { Platform } from 'react-native';
import {
  KnowledgeDocument,
  PlatformAccountId,
  SourcePlatform,
  SourcesOverview,
} from '@/domain/types';

function resolveDefaultServerUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const host = window.location.hostname || 'localhost';
    return `http://${host}:8787`;
  }
  return 'http://localhost:8787';
}

export const DEFAULT_INGEST_SERVER = resolveDefaultServerUrl();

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
    };
    return {
      online: !!data.ok,
      count: data.count ?? 0,
      sources: data.sources,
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
  errors: Array<{ url: string; message: string }>;
}> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      urls: params.urls,
      collectionId: params.collectionId || undefined,
    }),
  });
  const data = (await res.json()) as {
    documents?: KnowledgeDocument[];
    errors?: Array<{ url: string; message: string }>;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `抓取失败（HTTP ${res.status}）`);
  }
  return {
    documents: data.documents ?? [],
    errors: data.errors ?? [],
  };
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
  const res = await fetch(`${base}/api/ingest-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    document?: KnowledgeDocument;
    error?: string;
  };
  if (!res.ok || !data.document) {
    throw new Error(data.error || '文本快录失败');
  }
  return data.document;
}

export async function ingestPdfViaServer(params: {
  fileName: string;
  base64Data: string;
  title?: string;
  collectionId?: string;
  serverUrl?: string;
}): Promise<KnowledgeDocument> {
  const base = params.serverUrl || DEFAULT_INGEST_SERVER;
  const res = await fetch(`${base}/api/ingest-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    document?: KnowledgeDocument;
    error?: string;
  };
  if (!res.ok || !data.document) {
    throw new Error(data.error || 'PDF 解析入库失败');
  }
  return data.document;
}
