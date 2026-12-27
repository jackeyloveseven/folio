import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PKG_FILE = path.join(ROOT, 'package.json');
const TMP_DIR = path.join(ROOT, '.tmp-test');
const TMP_REL_DIR = path.join(TMP_DIR, 'release');
const R2_BUCKET_PREFIX = 'r2:my-public-assets';
const R2_CDN_BASE = 'https://img.jackeylove.me';
const GITHUB_REPO = 'jackeyloveseven/folio';
const FREE_TIER_CEILING_BYTES = 9 * 1024 * 1024 * 1024;

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return '';
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(PKG_FILE, 'utf8'));
  const version = String(pkg.version || '0.3.0').replace(/^v/i, '');
  const tag = `v${version}`;
  const customApk = parseArg('--apk');
  const notesArg = parseArg('--notes');

  fs.rmSync(TMP_REL_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_REL_DIR, { recursive: true });

  let apkPath = '';
  try {
    if (customApk) {
      apkPath = path.resolve(customApk);
      if (!fs.existsSync(apkPath)) {
        throw new Error(`指定的 APK 不存在：${apkPath}`);
      }
    } else {
      execFileSync(
        'gh',
        ['release', 'download', tag, '-p', '*.apk', '-D', TMP_REL_DIR, '--clobber'],
        { encoding: 'utf8', timeout: 300000 }
      );
      const apks = fs.readdirSync(TMP_REL_DIR).filter((f) => f.toLowerCase().endsWith('.apk'));
      if (apks.length === 0) {
        throw new Error(`GitHub Release ${tag} 中未找到 .apk 文件`);
      }
      apkPath = path.join(TMP_REL_DIR, apks[0]);
    }

    const apkStat = fs.statSync(apkPath);
    const assetName = `Folio-Android-${tag}.apk`;
    const assetSizeMB = Number((apkStat.size / (1024 * 1024)).toFixed(1));

    // 1. 免费额度预检
    const sizeOut = execFileSync('rclone', ['size', R2_BUCKET_PREFIX, '--json'], {
      encoding: 'utf8',
      timeout: 30000,
    });
    const bucketStats = JSON.parse(sizeOut);
    const currentBytes = bucketStats.bytes || 0;
    if (currentBytes + apkStat.size + 4096 >= FREE_TIER_CEILING_BYTES) {
      throw new Error(
        `R2 桶容量接近 10GB 免费上限（当前 ${(currentBytes / 1e9).toFixed(2)} GB），已中止上传`
      );
    }

    // 2. 上传最新版 APK 至 R2
    execFileSync(
      'rclone',
      [
        'copyto',
        apkPath,
        `${R2_BUCKET_PREFIX}/folio/releases/${assetName}`,
        '--header-upload',
        'Content-Type: application/vnd.android.package-archive',
      ],
      { encoding: 'utf8', timeout: 180000 }
    );

    // 3. 清理 folio/releases/ 下其他旧版本 APK（R2 DeleteObject 免费）
    try {
      const lsOut = execFileSync('rclone', ['lsf', `${R2_BUCKET_PREFIX}/folio/releases`], {
        encoding: 'utf8',
        timeout: 20000,
      });
      const files = lsOut
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.endsWith('.apk') && s !== assetName);
      for (const oldFile of files) {
        execFileSync('rclone', ['deletefile', `${R2_BUCKET_PREFIX}/folio/releases/${oldFile}`], {
          encoding: 'utf8',
          timeout: 20000,
        });
      }
    } catch {
      // 目录不存在或列出失败不影响主上传
    }

    // 4. 生成并上传 release.json
    const releaseManifest = {
      version,
      tag,
      assetName,
      apkUrl: `${R2_CDN_BASE}/folio/releases/${assetName}`,
      fallbackApkUrl: `https://github.com/${GITHUB_REPO}/releases/download/${tag}/${assetName}`,
      releaseUrl: `https://github.com/${GITHUB_REPO}/releases/tag/${tag}`,
      assetSizeMB,
      notes:
        notesArg ||
        `Folio 作岩居 ${tag} — Noon Underscore 报刊风、3 种布局、R2 免梯图床与云端更新`,
      publishedAt: new Date().toISOString(),
    };
    const manifestPath = path.join(TMP_REL_DIR, 'release.json');
    fs.writeFileSync(manifestPath, JSON.stringify(releaseManifest, null, 2), 'utf8');

    execFileSync(
      'rclone',
      [
        'copyto',
        manifestPath,
        `${R2_BUCKET_PREFIX}/folio/release.json`,
        '--header-upload',
        'Content-Type: application/json; charset=utf-8',
        '--header-upload',
        'Cache-Control: no-store',
      ],
      { encoding: 'utf8', timeout: 60000 }
    );

    console.log(
      JSON.stringify({
        ok: true,
        ...releaseManifest,
        bucketUsedMB: Number(((currentBytes + apkStat.size) / (1024 * 1024)).toFixed(1)),
      })
    );
  } finally {
    fs.rmSync(TMP_REL_DIR, { recursive: true, force: true });
  }
}

main();
