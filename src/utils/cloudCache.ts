import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DocStatus, HighlightNote, KnowledgeDocument } from '@/domain/types';

// Android SQLite AsyncStorage 单行读取有 2 MB CursorWindow 硬上限。
// feed.json 约 2.35 MB，直接单键写入会在重启读取时抛 SQLiteBlobTooBigException。
// 按每片 35 篇拆分为约 180 KB 的分片，可稳定秒开离线缓存。
const CHUNK_SIZE = 35;
const LEGACY_CLOUD_DOCS_KEY = '@folio/cloud_docs_v1';
const META_KEY = '@folio/cloud_docs_v2_meta';
const CHUNK_PREFIX = '@folio/cloud_docs_v2_c';
const LOCAL_STATE_KEY = '@folio/local_state_v1';

interface CloudDocsMeta {
  updatedAt: string;
  etag: string;
  chunkCount: number;
  totalCount: number;
}

export interface LocalAppStateSnapshot {
  notes?: HighlightNote[];
  progress?: Record<string, { progress: number; status: DocStatus }>;
}

export async function loadCloudDocsCache(): Promise<{
  updatedAt: string;
  etag: string;
  documents: KnowledgeDocument[];
} | null> {
  // 顺手清理会导致 CursorWindow 异常的旧单键缓存
  AsyncStorage.removeItem(LEGACY_CLOUD_DOCS_KEY).catch(() => {});

  try {
    const rawMeta = await AsyncStorage.getItem(META_KEY);
    if (!rawMeta) return null;
    const meta = JSON.parse(rawMeta) as CloudDocsMeta;
    if (!meta || !Number.isInteger(meta.chunkCount) || meta.chunkCount <= 0) {
      return null;
    }
    const keys = Array.from({ length: meta.chunkCount }, (_, i) => `${CHUNK_PREFIX}${i}`);
    const entries = await AsyncStorage.multiGet(keys);
    const documents: KnowledgeDocument[] = [];
    for (const [, value] of entries) {
      if (!value) continue;
      const chunk = JSON.parse(value) as KnowledgeDocument[];
      if (Array.isArray(chunk)) {
        documents.push(...chunk);
      }
    }
    if (documents.length === 0) return null;
    return {
      updatedAt: meta.updatedAt || '',
      etag: meta.etag || '',
      documents,
    };
  } catch {
    return null;
  }
}

export async function saveCloudDocsCache(payload: {
  updatedAt: string;
  etag?: string;
  documents: KnowledgeDocument[];
}): Promise<void> {
  try {
    const docs = Array.isArray(payload.documents) ? payload.documents : [];
    const chunkCount = Math.ceil(docs.length / CHUNK_SIZE);

    let prevChunkCount = 0;
    try {
      const prevRaw = await AsyncStorage.getItem(META_KEY);
      if (prevRaw) {
        const prevMeta = JSON.parse(prevRaw) as Partial<CloudDocsMeta>;
        prevChunkCount = Number(prevMeta.chunkCount) || 0;
      }
    } catch {
      prevChunkCount = 0;
    }

    const pairs: [string, string][] = [];
    for (let i = 0; i < chunkCount; i++) {
      const slice = docs.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      pairs.push([`${CHUNK_PREFIX}${i}`, JSON.stringify(slice)]);
    }
    const meta: CloudDocsMeta = {
      updatedAt: payload.updatedAt || '',
      etag: payload.etag || '',
      chunkCount,
      totalCount: docs.length,
    };
    pairs.push([META_KEY, JSON.stringify(meta)]);

    await AsyncStorage.multiSet(pairs);

    if (prevChunkCount > chunkCount) {
      const staleKeys = Array.from(
        { length: prevChunkCount - chunkCount },
        (_, i) => `${CHUNK_PREFIX}${chunkCount + i}`
      );
      AsyncStorage.multiRemove(staleKeys).catch(() => {});
    }
    AsyncStorage.removeItem(LEGACY_CLOUD_DOCS_KEY).catch(() => {});
  } catch {
    // 忽略磁盘写入异常，避免影响主流程
  }
}

export async function loadLocalAppState(): Promise<LocalAppStateSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalAppStateSnapshot;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveLocalAppState(state: {
  notes: HighlightNote[];
  progress: Record<string, { progress: number; status: DocStatus }>;
}): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
  } catch {
    // 忽略写入异常
  }
}
