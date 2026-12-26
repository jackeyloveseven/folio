import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_FILE = path.resolve(__dirname, '..', 'server', 'data', 'documents.json');
const ENGINE_URL = process.env.FOLIO_ENGINE_URL || 'http://127.0.0.1:8787';

function needsBilingual(doc) {
  if (doc.hasBilingual) return false;
  const fullText = (doc.blocks || []).map((b) => b.text || b.en || b.zh || '').join('\n').trim();
  const ascii = (fullText.match(/[A-Za-z]/g) || []).length;
  const cjk = (fullText.match(/[\u4e00-\u9fff]/g) || []).length;
  return ascii > 80 && ascii / Math.max(1, ascii + cjk * 2) > 0.55;
}

async function main() {
  const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const targets = docs.filter(needsBilingual);
  console.log(`发现 ${targets.length} 篇英文为主且尚未生成双语对照的文章，开始调用 ${ENGINE_URL} 翻译...`);

  let ok = 0;
  let fail = 0;
  for (const doc of targets) {
    try {
      const res = await fetch(`${ENGINE_URL}/api/documents/${encodeURIComponent(doc.id)}/translate`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      ok += 1;
      console.log(`  [${ok}/${targets.length}] OK: ${doc.title.slice(0, 46)}`);
    } catch (err) {
      fail += 1;
      console.log(`  [FAIL] ${doc.title.slice(0, 42)}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(`双语翻译完成：成功 ${ok} 篇，失败 ${fail} 篇。`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
