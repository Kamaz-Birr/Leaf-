import type { DocumentFormat } from '../types/pdf';

export interface EpubCoverCandidate {
  path: string;
  mediaType: string;
  isHtml: boolean;
}

const IMAGE_EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

const MAX_AUTO_PDF_BYTES = 25 * 1024 * 1024;
const MAX_AUTO_EBOOK_BYTES = 50 * 1024 * 1024;

export function yieldForBackgroundWork(delayMs = 120): Promise<void> {
  return new Promise((resolve) => {
    const ric = (
      globalThis as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    setTimeout(() => {
      if (typeof ric === 'function') {
        ric(() => resolve(), { timeout: 250 });
      } else {
        resolve();
      }
    }, delayMs);
  });
}

export function getDirectoryPath(archivePath: string): string {
  const normalized = archivePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? '' : normalized.slice(0, idx);
}

export function normalizeZipPath(baseDir: string, relativeHref: string): string {
  const withoutHash = relativeHref.split('#')[0]?.split('?')[0] ?? '';
  let decoded = withoutHash;
  try {
    decoded = decodeURIComponent(withoutHash);
  } catch {
    // Keep raw path if URI encoding is malformed
  }
  const cleaned = decoded.replace(/\\/g, '/').trim();
  if (!cleaned) return '';

  const combined = cleaned.startsWith('/')
    ? cleaned.slice(1)
    : baseDir
      ? `${baseDir.replace(/\\/g, '/')}/${cleaned}`
      : cleaned;

  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

export function guessImageMimeFromPath(archivePath: string): string {
  const ext = archivePath.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXT_MIME[ext] ?? 'image/jpeg';
}

function parseTagAttributes(tagText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(tagText)) !== null) {
    const key = match[1].toLowerCase();
    attrs[key] = match[2] ?? match[3] ?? '';
  }
  return attrs;
}

export function extractOpfPathFromContainerXml(containerXml: string): string | null {
  const rootfileRe = /<(?:[\w-]+:)?rootfile\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = rootfileRe.exec(containerXml)) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const fullPath = attrs['full-path'];
    if (fullPath && fullPath.trim()) {
      return normalizeZipPath('', fullPath);
    }
  }
  return null;
}

function isImageMediaTypeOrExt(mediaType: string, href: string): boolean {
  if (mediaType.toLowerCase().startsWith('image/')) return true;
  const ext = href.split('?')[0]?.split('#')[0]?.split('.').pop()?.toLowerCase() ?? '';
  return ext in IMAGE_EXT_MIME;
}

function isHtmlMediaTypeOrExt(mediaType: string, href: string): boolean {
  const lowerType = mediaType.toLowerCase();
  if (lowerType.includes('html') || lowerType.includes('xml')) {
    return !lowerType.startsWith('image/');
  }
  return /\.(x?html?|xml)$/i.test(href.split('?')[0]?.split('#')[0] ?? '');
}

/**
 * Pure OPF parser that returns ordered cover candidates covering EPUB 3
 * (`properties="cover-image"`), EPUB 2 (`<meta name="cover" content="id">`),
 * `<guide type="cover">`, and cover-named manifest images.
 */
export function findEpubCoverCandidates(
  opfXml: string,
  opfDir: string
): EpubCoverCandidate[] {
  interface ManifestEntry {
    id: string;
    href: string;
    path: string;
    mediaType: string;
    properties: string[];
  }

  const manifestById = new Map<string, ManifestEntry>();
  const manifestList: ManifestEntry[] = [];

  const itemRe = /<(?:[\w-]+:)?item\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(opfXml)) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const id = attrs.id?.trim() ?? '';
    const href = attrs.href?.trim() ?? '';
    if (!href) continue;
    const path = normalizeZipPath(opfDir, href);
    if (!path) continue;
    const entry: ManifestEntry = {
      id,
      href,
      path,
      mediaType: (attrs['media-type'] ?? '').trim().toLowerCase(),
      properties: (attrs.properties ?? '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    };
    manifestList.push(entry);
    if (id) manifestById.set(id, entry);
  }

  const candidates: EpubCoverCandidate[] = [];
  const seen = new Set<string>();
  const pushCandidate = (path: string, mediaType: string) => {
    if (!path || seen.has(path)) return;
    const isImage = isImageMediaTypeOrExt(mediaType, path);
    const isHtml = !isImage && isHtmlMediaTypeOrExt(mediaType, path);
    if (!isImage && !isHtml) return;
    seen.add(path);
    candidates.push({
      path,
      mediaType: isImage ? mediaType || guessImageMimeFromPath(path) : mediaType,
      isHtml,
    });
  };

  // 1. EPUB 3 cover-image manifest property
  for (const item of manifestList) {
    if (item.properties.includes('cover-image')) {
      pushCandidate(item.path, item.mediaType);
    }
  }

  // 2. EPUB 2 <meta name="cover" content="itemIdOrPath" />
  const metaRe = /<(?:[\w-]+:)?meta\b[^>]*>/gi;
  while ((match = metaRe.exec(opfXml)) !== null) {
    const attrs = parseTagAttributes(match[0]);
    if (attrs.name?.trim().toLowerCase() !== 'cover') continue;
    const content = attrs.content?.trim();
    if (!content) continue;
    const byId = manifestById.get(content);
    if (byId) {
      pushCandidate(byId.path, byId.mediaType);
    } else {
      const byHref = manifestList.find(
        (m) => m.href === content || m.path === normalizeZipPath(opfDir, content)
      );
      if (byHref) {
        pushCandidate(byHref.path, byHref.mediaType);
      } else {
        pushCandidate(normalizeZipPath(opfDir, content), '');
      }
    }
  }

  // 3. EPUB 2 <guide><reference type="cover" href="..."/></guide>
  const refRe = /<(?:[\w-]+:)?reference\b[^>]*>/gi;
  while ((match = refRe.exec(opfXml)) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const refType = (attrs.type ?? '').toLowerCase();
    const refHref = attrs.href?.trim() ?? '';
    if (!refHref || !refType.includes('cover')) continue;
    const resolved = normalizeZipPath(opfDir, refHref);
    const entry = manifestList.find((m) => m.path === resolved);
    pushCandidate(resolved, entry?.mediaType ?? '');
  }

  // 4. Fallback: manifest image whose id or basename mentions "cover"
  for (const item of manifestList) {
    if (!isImageMediaTypeOrExt(item.mediaType, item.path)) continue;
    const baseName = item.path.split('/').pop()?.toLowerCase() ?? '';
    if (
      item.id.toLowerCase().includes('cover') ||
      baseName.includes('cover')
    ) {
      pushCandidate(item.path, item.mediaType);
    }
  }

  return candidates;
}

/**
 * Extracts image paths referenced by an XHTML cover page (`<img>`, `<image>`).
 */
export function findImageHrefsInXhtml(xhtml: string, xhtmlDir: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const tagRe = /<(?:[\w-]+:)?(?:img|image)\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(xhtml)) !== null) {
    const attrs = parseTagAttributes(match[0]);
    const rawHref = attrs.src || attrs['xlink:href'] || attrs.href || '';
    if (!rawHref || rawHref.startsWith('data:') || /^https?:/i.test(rawHref)) {
      continue;
    }
    const resolved = normalizeZipPath(xhtmlDir, rawHref);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      results.push(resolved);
    }
  }
  return results;
}

async function blobToDataUrl(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(blob);
  });
}

async function resizeImageBlobToJpegDataUrl(
  blob: Blob,
  maxWidth = 320,
  quality = 0.78
): Promise<string | undefined> {
  if (typeof document === 'undefined') {
    return blobToDataUrl(blob);
  }

  // Prefer off-main-thread decoding via createImageBitmap when supported.
  if (typeof createImageBitmap === 'function' && blob.type !== 'image/svg+xml') {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        const w = bitmap.width;
        const h = bitmap.height;
        if (!w || !h) return blobToDataUrl(blob);
        const scale = w > maxWidth ? maxWidth / w : 1;
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return blobToDataUrl(blob);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(bitmap, 0, 0, targetW, targetH);
        return canvas.toDataURL('image/jpeg', quality);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTMLImageElement decoder
    }
  }

  const rawDataUrl = await blobToDataUrl(blob);
  if (!rawDataUrl || !rawDataUrl.startsWith('data:image/')) return undefined;
  if (typeof Image === 'undefined') return rawDataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(rawDataUrl);
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(rawDataUrl);
          return;
        }
        const scale = w > maxWidth ? maxWidth / w : 1;
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.src = rawDataUrl;
  });
}

function findZipEntry(
  zip: import('jszip'),
  targetPath: string
): import('jszip').JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const lowerTarget = targetPath.toLowerCase();
  const entryName = Object.keys(zip.files).find(
    (name) => !zip.files[name].dir && name.replace(/\\/g, '/').toLowerCase() === lowerTarget
  );
  return entryName ? zip.file(entryName) : null;
}

export async function extractEpubCoverDataUrl(
  file: File
): Promise<string | undefined> {
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(file);

    let opfPath: string | null = null;
    const containerEntry = findZipEntry(zip, 'META-INF/container.xml');
    if (containerEntry) {
      const containerXml = await containerEntry.async('text');
      opfPath = extractOpfPathFromContainerXml(containerXml);
    }
    if (!opfPath) {
      const fallbackOpf = Object.keys(zip.files).find(
        (name) => !zip.files[name].dir && /\.opf$/i.test(name)
      );
      if (fallbackOpf) opfPath = fallbackOpf;
    }
    if (!opfPath) return undefined;

    const opfEntry = findZipEntry(zip, opfPath);
    if (!opfEntry) return undefined;

    const opfXml = await opfEntry.async('text');
    const opfDir = getDirectoryPath(opfPath);
    const candidates = findEpubCoverCandidates(opfXml, opfDir);

    const tryImagePath = async (
      imagePath: string,
      mimeType?: string
    ): Promise<string | undefined> => {
      const entry = findZipEntry(zip, imagePath);
      if (!entry) return undefined;
      const bytes = await entry.async('uint8array');
      if (bytes.byteLength === 0) return undefined;
      const blob = new Blob([bytes.slice()], {
        type: mimeType && mimeType.startsWith('image/')
          ? mimeType
          : guessImageMimeFromPath(imagePath),
      });
      return resizeImageBlobToJpegDataUrl(blob);
    };

    for (const candidate of candidates) {
      if (!candidate.isHtml) {
        const result = await tryImagePath(candidate.path, candidate.mediaType);
        if (result) return result;
      } else {
        const htmlEntry = findZipEntry(zip, candidate.path);
        if (!htmlEntry) continue;
        const xhtml = await htmlEntry.async('text');
        const imgPaths = findImageHrefsInXhtml(xhtml, getDirectoryPath(candidate.path));
        for (const imgPath of imgPaths) {
          const result = await tryImagePath(imgPath);
          if (result) return result;
        }
      }
    }

    return undefined;
  } catch {
    return undefined;
  }
}

export async function extractKindleCoverDataUrl(
  file: File,
  format: 'mobi' | 'azw' | 'azw3'
): Promise<string | undefined> {
  try {
    const { initKf8File, initMobiFile } = await import('@lingo-reader/mobi-parser');
    const loaders =
      format === 'azw3'
        ? [() => initKf8File(file, '/images'), () => initMobiFile(file, '/images')]
        : [() => initMobiFile(file, '/images'), () => initKf8File(file, '/images')];

    for (const load of loaders) {
      let parser: { getCoverImage?: () => string; destroy: () => void } | null = null;
      try {
        parser = await load();
        const raw = parser.getCoverImage?.();
        if (raw && raw.startsWith('data:image/')) {
          return raw;
        }
        if (raw && raw.startsWith('blob:')) {
          const res = await fetch(raw);
          const blob = await res.blob();
          const dataUrl = await resizeImageBlobToJpegDataUrl(blob);
          if (dataUrl) return dataUrl;
        }
      } catch {
        // Try alternate Kindle container parser
      } finally {
        try {
          parser?.destroy();
        } catch {
          // Ignore parser cleanup errors
        }
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function extractPdfCoverDataUrl(
  file: File
): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  let proxy: import('pdfjs-dist').PDFDocumentProxy | null = null;
  let loadingTask: import('pdfjs-dist').PDFDocumentLoadingTask | null = null;
  try {
    const pdfjsLib = await import('pdfjs-dist');
    const { ensurePdfWorker } = await import('./pdfEngine');
    ensurePdfWorker();

    // file.arrayBuffer() already returns a fresh owned buffer safe to transfer to the PDF worker.
    const buffer = await file.arrayBuffer();
    loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    proxy = await loadingTask.promise;
    const page = await proxy.getPage(1);

    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 280;
    const scale = Math.max(0.2, Math.min(2, targetWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return undefined;
  } finally {
    try {
      await proxy?.cleanup();
      await loadingTask?.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function shouldAutoExtractCover(
  format: DocumentFormat,
  fileSizeBytes: number
): boolean {
  if (format === 'djvu') return false;
  if (format === 'pdf') return fileSizeBytes > 0 && fileSizeBytes <= MAX_AUTO_PDF_BYTES;
  return fileSizeBytes > 0 && fileSizeBytes <= MAX_AUTO_EBOOK_BYTES;
}

export async function extractEmbeddedCoverDataUrl(
  file: File,
  format: DocumentFormat
): Promise<string | undefined> {
  if (format === 'epub') return extractEpubCoverDataUrl(file);
  if (format === 'mobi' || format === 'azw' || format === 'azw3') {
    return extractKindleCoverDataUrl(file, format);
  }
  if (format === 'pdf') return extractPdfCoverDataUrl(file);
  return undefined;
}
