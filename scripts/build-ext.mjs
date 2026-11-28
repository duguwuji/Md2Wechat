import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const pubDir = join(root, 'public');
const extSrcDir = join(root, 'extension');
const distExtDir = join(root, 'dist-ext');
const releaseDir = join(root, 'release');

rmSync(distExtDir, { recursive: true, force: true });
mkdirSync(join(distExtDir, 'lib'), { recursive: true });
mkdirSync(releaseDir, { recursive: true });

// 1. Copy shared web UI & engine files (unhashed clean paths for extension package)
for (const file of ['index.html', 'styles.css', 'hs-styles.js', 'engine.js', 'templates.js', 'editor.js']) {
  cpSync(join(srcDir, file), join(distExtDir, file));
}
for (const lib of ['marked.umd.js', 'highlight.min.js', 'mammoth.browser.min.js', 'turndown.js', 'turndown-plugin-gfm.js']) {
  cpSync(join(srcDir, 'lib', lib), join(distExtDir, 'lib', lib));
}
cpSync(join(pubDir, 'favicon.png'), join(distExtDir, 'favicon.png'));
for (const docFile of ['LICENSE', 'LICENSE-huasheng.txt', 'THIRD_PARTY_NOTICES.md']) {
  const p = join(root, docFile);
  if (existsSync(p)) cpSync(p, join(distExtDir, docFile));
}

// 2. Copy extension-specific files & sync version from package.json
cpSync(extSrcDir, distExtDir, { recursive: true });
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const manifestPath = join(distExtDir, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.version = pkg.version;
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

// 3. Create cross-platform ZIP archive for Chrome Web Store upload
function collectFiles(dir, base = dir, acc = []) {
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) collectFiles(full, base, acc);
    else acc.push({ full, rel: relative(base, full).split(sep).join('/') });
  }
  return acc;
}

function createZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const f of files) {
    const raw = readFileSync(f.full);
    const nameBuf = Buffer.from(f.rel, 'utf8');
    const crc = crc32(raw) >>> 0;
    const comp = deflateRawSync(raw, { level: 9 });

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6);
    localHdr.writeUInt16LE(8, 8);
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(comp.length, 18);
    localHdr.writeUInt32LE(raw.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, comp);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(8, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(dosDate, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(comp.length, 20);
    centralHdr.writeUInt32LE(raw.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + comp.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const extFiles = collectFiles(distExtDir);
const zipPath = join(releaseDir, 'md2wechat-chrome-ext.zip');
const zipBuf = createZipBuffer(extFiles);
writeFileSync(zipPath, zipBuf);

const kb = bytes => `${(bytes / 1024).toFixed(1)} KB`;
console.log(`Built dist-ext/ (${extFiles.length} files) & release/md2wechat-chrome-ext.zip (${kb(zipBuf.length)})`);
