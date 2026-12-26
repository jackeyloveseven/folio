const DEFAULT_ENDPOINT = 'http://127.0.0.1:8787';

async function getEndpoint() {
  const { folioEndpoint } = await chrome.storage.local.get('folioEndpoint');
  return String(folioEndpoint || DEFAULT_ENDPOINT).trim().replace(/\/+$/, '');
}

async function getJson(path) {
  const endpoint = await getEndpoint();
  let res;
  try {
    res = await fetch(`${endpoint}${path}`);
  } catch {
    throw new Error(`连不上本地引擎 ${endpoint}，请先运行 npm run ingest-server`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `引擎返回 HTTP ${res.status}`);
  return data;
}

async function postJson(path, body) {
  const endpoint = await getEndpoint();
  let res;
  try {
    res = await fetch(`${endpoint}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`连不上本地引擎 ${endpoint}，请先运行 npm run ingest-server`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `引擎返回 HTTP ${res.status}`);
  return data;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('没有可收录的标签页');
  return tab;
}

async function sendToTab(tabId, payload) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, payload);
    if (res) return res;
  } catch {
    // 尝试动态注入 content.js
  }
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return await chrome.tabs.sendMessage(tabId, payload);
  } catch {
    throw new Error('无法读取当前页面（浏览器保留页面不支持扩展脚本）');
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      case 'folio:preview': {
        const tab = await getActiveTab();
        const reply = await sendToTab(tab.id, { type: 'folio:extract' });
        if (reply?.error) throw new Error(reply.error);
        return { clip: reply.clip, endpoint: await getEndpoint() };
      }
      case 'folio:setEndpoint': {
        const value = String(msg.endpoint || '').trim().replace(/\/+$/, '');
        if (!/^https?:\/\//i.test(value)) throw new Error('引擎地址需以 http:// 或 https:// 开头');
        await chrome.storage.local.set({ folioEndpoint: value });
        return { endpoint: value };
      }
      case 'folio:health': {
        const health = await getJson('/api/health');
        return { health };
      }
      case 'folio:clip': {
        if (msg.payload?.diagnostic) throw new Error(msg.payload.diagnostic);
        const data = await postJson('/api/ingest-clip', msg.payload);
        return { document: data.document };
      }
      case 'folio:ingestBatchClips': {
        const clips = (msg.clips || []).slice(0, 50);
        if (clips.length === 0) return { documents: [], errors: [] };
        const data = await postJson('/api/ingest-clips', {
          clips,
          collectionId: msg.collectionId || undefined,
        });
        return { documents: data.documents || [], errors: data.errors || [] };
      }
      case 'folio:startSync': {
        const tab = await getActiveTab();
        const index = await getJson('/api/documents/urls');
        const reply = await sendToTab(tab.id, {
          type: 'folio:startSync',
          mode: msg.mode || 'incremental',
          collectionId: msg.collectionId || undefined,
          existingUrls: index.urls || [],
          existingXhsIds: index.xhsNoteIds || [],
          existingXIds: index.xStatusIds || [],
        });
        return { state: reply.state };
      }
      case 'folio:stopSync': {
        const tab = await getActiveTab();
        const reply = await sendToTab(tab.id, { type: 'folio:stopSync' });
        return { state: reply.state };
      }
      case 'folio:syncStatus': {
        const tab = await getActiveTab();
        const reply = await sendToTab(tab.id, { type: 'folio:syncStatus' });
        return { state: reply.state };
      }
      default:
        throw new Error('未知指令');
    }
  })()
    .then(sendResponse)
    .catch((err) => sendResponse({ error: err instanceof Error ? err.message : String(err) }));
  return true;
});
