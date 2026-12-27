export type SourcePlatform =
  | 'xiaohongshu'
  | 'x_thread'
  | 'wechat'
  | 'blog'
  | 'arxiv';

export type MediaType =
  | 'gallery_post'
  | 'thread'
  | 'essay'
  | 'paper'
  | 'video'; // 为二期视频内容优化预留

export type BilingualMode = 'bilingual' | 'zh' | 'en' | 'split';

export type FigureKey =
  | 'xhs_context_cover'
  | 'xhs_context_funnel'
  | 'xhs_context_checklist'
  | 'x_agent_loop'
  | 'wechat_rl_paradigm'
  | 'blog_agent_patterns'
  | 'arxiv_test_time'
  | 'diffusion_rl_lineage'
  | 'sync_xhs_mcp'
  | 'sync_x_memory'
  | 'sync_wechat_eval';

export interface GallerySlide {
  id: string;
  figureKey?: FigureKey;
  imageUrl?: string;
  title: string;
  caption: string;
}

export type ContentBlock =
  | {
      id: string;
      type: 'hero_gallery';
      slides: GallerySlide[];
    }
  | {
      id: string;
      type: 'heading';
      level: 2 | 3;
      text: string;
      enText?: string;
    }
  | {
      id: string;
      type: 'paragraph';
      text: string;
    }
  | {
      id: string;
      type: 'bilingual';
      en: string;
      zh: string;
      note?: string;
    }
  | {
      id: string;
      type: 'thread_step';
      index: number;
      total: number;
      text: string;
      enText?: string;
      timestamp: string;
      quoteRef?: string;
    }
  | {
      id: string;
      type: 'quote';
      text: string;
      attribution?: string;
    }
  | {
      id: string;
      type: 'callout';
      title: string;
      items: string[];
    }
  | {
      id: string;
      type: 'figure';
      figureKey?: FigureKey;
      imageUrl?: string;
      caption: string;
      aspectRatio?: number;
    }
  | {
      id: string;
      type: 'code';
      language: string;
      filename?: string;
      code: string;
    }
  | {
      id: string;
      type: 'formula';
      latex: string;
      explanation: string;
    }
  | {
      id: string;
      type: 'key_table';
      headers: string[];
      rows: string[][];
    };

export type DocStatus = 'unread' | 'reading' | 'digested';

export type CollectionGroup = 'study' | 'life';

export interface CollectionCategory {
  id: string;
  name: string;
  group: CollectionGroup;
  description: string;
  locked: boolean;
  /** 对应原小红书收藏夹历史存量参考 */
  xhsCountHint: number;
  accentHex: string;
  previewTitles: string[];
}

export interface SynthesisPillar {
  id: string;
  stageTag?: string;
  title: string;
  summary: string;
  keyPoints: string[];
  citedDocIds: string[];
}

export interface KnowledgeSynthesis {
  collectionId: string;
  version: string;
  updatedAt: string;
  modelLabel: string;
  synthesizedDocCount: number;
  coreMentalModel: string;
  architectureFigureKey?: FigureKey;
  architectureCaption?: string;
  pillars: SynthesisPillar[];
  pitfalls: string[];
  openQuestions: string[];
}

export interface KnowledgeDocument {
  id: string;
  collectionId: string;
  title: string;
  subtitle: string;
  source: SourcePlatform;
  sourceAccountLabel: string;
  originalUrl: string;
  author: string;
  authorHandle: string;
  savedAt: string;
  readingMinutes: number;
  topic: string;
  tags: string[];
  mediaType: MediaType;
  coverFigureKey: FigureKey;
  coverImageUrl?: string;
  tldr: string[];
  hasBilingual: boolean;
  blocks: ContentBlock[];
  progress: number; // 0 - 100
  status: DocStatus;
  isTodayPick: boolean;
  // 为二期视频优化预留
  videoMeta?: {
    durationSeconds: number;
    streamUrl?: string;
    transcriptStatus?: 'pending' | 'ready';
    chapters?: { time: string; title: string }[];
  };
}

export interface HighlightNote {
  id: string;
  docId: string;
  docTitle: string;
  source: SourcePlatform;
  blockId: string;
  excerpt: string;
  note?: string;
  aiAnswer?: string;
  createdAt: string;
}

export interface ConnectedAccount {
  id: 'xiaohongshu' | 'x_thread' | 'wechat';
  name: string;
  handle: string;
  pendingCount: number;
  lastSynced: string;
}

export type FeedLayoutMode = 'editorial' | 'compact' | 'minimal';

export interface ReaderPreferences {
  themeId: 'paper' | 'sepia' | 'charcoal';
  fontStyle: 'serif' | 'sans';
  fontSize: number; // 14 - 20
  lineHeightScale: number; // 1.48 - 1.95
  bilingualMode: BilingualMode;
  hideSeedDocs?: boolean;
  feedLayout?: FeedLayoutMode;
  showHeroCover?: boolean;
  hideIncompleteCards?: boolean;
  enableLaunchSplash?: boolean;
}

export type PlatformAccountId = 'xiaohongshu' | 'x_thread' | 'wechat';

export interface PlatformSourceStatus {
  id: PlatformAccountId;
  connected: boolean;
  mode: string;
  accountHint: string;
  hasCredential: boolean;
  hasRss?: boolean;
  rssCount?: number;
  userId?: string;
  updatedAt: string;
}

export interface EngineHealthSnapshot {
  ai?: {
    baseUrl?: string;
    model?: string;
    hasKey?: boolean;
    configured?: boolean;
    workingModel?: string | null;
  };
  reader?: {
    enabled?: boolean;
    baseUrl?: string;
    hasKey?: boolean;
    lastError?: string | null;
  };
  imageCache?: {
    count: number;
    bytes: number;
    limitBytes: number;
  };
}

export interface McpBridgeStatus {
  enabled: boolean;
  providerName: string;
  endpointUrl: string;
  preferMcpForWeb: boolean;
  updatedAt: string;
}

export interface SourcesOverview {
  xiaohongshu: PlatformSourceStatus;
  x_thread: PlatformSourceStatus;
  wechat: PlatformSourceStatus;
  mcp: McpBridgeStatus;
}

export type CaptureSheetMode =
  | 'closed'
  | 'launcher'
  | 'batch_url'
  | 'pdf_arxiv'
  | 'quick_text'
  | 'platform_connect'
  | 'mcp_config';

export interface IngestLogEntry {
  id: string;
  kind: 'url' | 'pdf' | 'text' | 'sync';
  title: string;
  target: string;
  status: 'success' | 'error';
  detail: string;
  docId?: string;
  createdAt: string;
}
