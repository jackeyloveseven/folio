const $ = (id) => document.getElementById(id);
const send = (msg) =>
  new Promise((resolve) => chrome.runtime.sendMessage(msg, (r) => resolve(r || { error: '扩展无响应' })));

let clip = null;
let pollTimer = null;

function setStatus(text, isError = false) {
  const el = $('status');
  el.textContent = text;
  el.className = isError ? 'status err' : 'status';
}

function render() {
  if (!clip) return;
  if (clip.suggestedCollectionId && !$('collectionId').value) {
    $('collectionId').value = clip.suggestedCollectionId;
  }
  $('clipTitle').textContent = clip.title || '（列表 / 收藏页）';
  const chars = (clip.text || '').length;
  const itemCount = (clip.items || []).length;
  const linkCount = (clip.links || []).length;
  $('clipMeta').textContent =
    `来源 ${clip.platform} · 当前页可见 ${Math.max(itemCount, linkCount)} 条 · 正文 ${chars} 字 · 图片 ${(clip.images || []).length} 张`;
  $('clip').disabled = !!clip.diagnostic || (chars < 20 && (clip.images || []).length === 0);
  const canScrollSync = clip.platform === 'xiaohongshu' || clip.platform === 'x_thread';
  $('syncInc').disabled = !canScrollSync;
  $('syncFull').disabled = !canScrollSync;
}

function updateSyncUi(state) {
  if (!state) return;
  const running = Boolean(state.running);
  $('syncInc').disabled = running;
  $('syncFull').disabled = running;
  $('stopSync').style.display = running ? 'block' : 'none';
  $('progressWrap').style.display = running || state.imported > 0 ? 'block' : 'none';

  const pct =
    state.stage === 'done'
      ? 100
      : state.scanned > 0
      ? Math.min(95, Math.max(15, Math.round(((state.skipped + state.imported + state.hydrated) / Math.max(1, state.scanned * 2)) * 100)))
      : 20;
  $('progressBar').style.width = `${pct}%`;

  if (running || state.stage === 'done' || state.stage === 'stopped' || state.stage === 'error') {
    const stats = `扫描 ${state.scanned} · 跳过已有 ${state.skipped} · 新入库 ${state.imported}${
      state.failed ? ` · 失败 ${state.failed}` : ''
    }`;
    setStatus(`${state.message}\n${stats}`, state.stage === 'error');
  }

  if (!running && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    const r = await send({ type: 'folio:syncStatus' });
    if (r?.state) updateSyncUi(r.state);
  }, 800);
}

async function refresh() {
  setStatus('正在读取当前页面…');
  const r = await send({ type: 'folio:preview' });
  if (r.error) {
    clip = null;
    $('clipTitle').textContent = '读取失败';
    $('clipMeta').textContent = r.error;
    $('clip').disabled = true;
    $('syncInc').disabled = true;
    $('syncFull').disabled = true;
    setStatus(r.error, true);
    return;
  }
  clip = r.clip;
  $('endpoint').value = r.endpoint;
  setStatus(clip.diagnostic || '', !!clip.diagnostic);
  render();

  const st = await send({ type: 'folio:syncStatus' });
  if (st?.state?.running) {
    updateSyncUi(st.state);
    startPolling();
  }
}

$('save').addEventListener('click', async () => {
  const r = await send({ type: 'folio:setEndpoint', endpoint: $('endpoint').value });
  if (r.error) return setStatus(r.error, true);
  setStatus('引擎地址已保存');
});

$('clip').addEventListener('click', async () => {
  if (!clip) return;
  setStatus('正在收录当前详情页…');
  const r = await send({
    type: 'folio:clip',
    payload: {
      url: clip.url,
      platform: clip.platform,
      title: clip.title,
      subtitle: clip.subtitle,
      author: clip.author,
      authorHandle: clip.authorHandle,
      text: clip.text,
      html: clip.html,
      images: clip.images,
      collectionId: $('collectionId').value || undefined,
    },
  });
  if (r.error) return setStatus(`收录失败：${r.error}`, true);
  setStatus(`已入库：《${r.document?.title || clip.title}》（${r.document?.blocks?.length || 0} 个内容块）`);
});

async function triggerSync(mode) {
  setStatus(mode === 'incremental' ? '正在启动增量同步…' : '正在启动全量滚动导入…');
  const r = await send({
    type: 'folio:startSync',
    mode,
    collectionId: $('collectionId').value || undefined,
  });
  if (r.error) return setStatus(`启动同步失败：${r.error}`, true);
  updateSyncUi(r.state);
  startPolling();
}

$('syncInc').addEventListener('click', () => triggerSync('incremental'));
$('syncFull').addEventListener('click', () => triggerSync('full'));
$('stopSync').addEventListener('click', async () => {
  const r = await send({ type: 'folio:stopSync' });
  if (r.state) updateSyncUi(r.state);
});

refresh();
