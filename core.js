/* Pure helpers, shared by the browser and Node.js tests. No dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ImageWorkbenchCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_SIDE = 8192;
  const MAX_PIXELS = 40_000_000;
  const MAX_FILE_BYTES = 30 * 1024 * 1024;
  const MAX_FILES = 30;
  const MAX_ZIP_BYTES = 200 * 1024 * 1024;
  const FORMATS = Object.freeze({ jpeg: { mime: 'image/jpeg', ext: 'jpg' }, png: { mime: 'image/png', ext: 'png' }, webp: { mime: 'image/webp', ext: 'webp' } });
  const RASTER_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/bmp', 'image/x-ms-bmp']);
  const RASTER_EXTENSION = /\.(?:jpe?g|png|webp|avif|bmp)$/i;

  function positiveInt(value, name, max = MAX_SIDE) {
    const n = Number(value);
    if (typeof value === 'string' && value.trim() === '') throw new Error(`${name}不能为空`);
    if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new Error(`${name}必须是 1–${max} 之间的整数`);
    return n;
  }
  function validateSettings(settings) {
    if (!Object.hasOwn(FORMATS, settings.format)) throw new Error('不支持的输出格式');
    if (!['contain', 'cover', 'original'].includes(settings.mode)) throw new Error('不支持的缩放模式');
    const quality = Number(settings.quality);
    if (!Number.isFinite(quality) || quality < 0.1 || quality > 1) throw new Error('画质必须在 10%–100% 之间');
    const result = { format: settings.format, mode: settings.mode, quality, upscale: Boolean(settings.upscale) };
    if (settings.mode !== 'original') {
      result.width = positiveInt(settings.width, '宽度');
      result.height = positiveInt(settings.height, '高度');
    }
    return result;
  }
  function validateInput(file, selectedCount) {
    if (selectedCount >= MAX_FILES) throw new Error(`最多添加 ${MAX_FILES} 张图片`);
    if (!file || !Number.isFinite(file.size) || file.size <= 0) throw new Error('不是有效的图片文件');
    if (file.size > MAX_FILE_BYTES) throw new Error('单个文件超过 30 MiB');
    if (!RASTER_MIME.has(file.type) && !(file.type === '' && RASTER_EXTENSION.test(file.name))) throw new Error('仅支持 JPG、PNG、WebP、AVIF、BMP 静态图片');
    return true;
  }

  // Geometry in source pixels. Contain produces the largest image within bounds;
  // cover crops the center with no distortion. Never enlarge when upscale is false.
  function geometry(sourceWidth, sourceHeight, settings) {
    const w = positiveInt(sourceWidth, '原图宽度', 65535);
    const h = positiveInt(sourceHeight, '原图高度', 65535);
    if (w * h > MAX_PIXELS) throw new Error('原图像素过多（上限 4000 万像素）');
    const s = validateSettings(settings);
    let width = w, height = h, sx = 0, sy = 0, sw = w, sh = h;
    if (s.mode === 'contain') {
      let scale = Math.min(s.width / w, s.height / h);
      if (!s.upscale) scale = Math.min(1, scale);
      width = Math.max(1, Math.round(w * scale));
      height = Math.max(1, Math.round(h * scale));
    } else if (s.mode === 'cover') {
      const aspect = s.width / s.height;
      if (w / h > aspect) { sw = h * aspect; sx = (w - sw) / 2; }
      else { sh = w / aspect; sy = (h - sh) / 2; }
      let scale = 1;
      if (!s.upscale) scale = Math.min(1, sw / s.width, sh / s.height);
      width = Math.max(1, Math.floor(s.width * scale + 1e-8));
      height = Math.max(1, Math.floor(s.height * scale + 1e-8));
    }
    if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) throw new Error('输出尺寸过大（边长上限 8192 / 4000 万像素）');
    return { width, height, sx, sy, sw, sh };
  }
  function formatBytes(n) {
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
    return `${(n / 1024 / 1024).toFixed(2)} MiB`;
  }
  function outputName(original, format, used, width, height) {
    if (!Object.hasOwn(FORMATS, format)) throw new Error('不支持的输出格式');
    const name = String(original).split(/[\\/]/).pop().replace(/\.[^.]+$/, '')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim() || 'image';
    let base = Array.from(name).slice(0, 100).join('');
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base = '_' + base;
    const stem = `${base}-${width}x${height}`;
    const ext = FORMATS[format].ext;
    let candidate = `${stem}.${ext}`, idx = 2;
    while (used.has(candidate.toLowerCase())) candidate = `${stem}-${idx++}.${ext}`;
    used.add(candidate.toLowerCase());
    return candidate;
  }

  // Minimal uncompressed ZIP writer, with UTF-8 filenames and checked limits.
  // Images are already compressed, so ZIP's STORE mode avoids needless decoding.
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  function crc32(data) {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zipHeader(size) {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    return { bytes, u16: (i, v) => view.setUint16(i, v, true), u32: (i, v) => view.setUint32(i, v, true) };
  }
  async function makeZip(entries, progress = () => {}) {
    if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_FILES) throw new Error('ZIP 中的图片数量不正确');
    const enc = new TextEncoder(), segments = [], directory = [], filenames = new Set();
    let offset = 0, centralSize = 0;
    const declaredBytes = entries.reduce((sum, e) => sum + (e.blob ? e.blob.size : (e.data ? e.data.length : 0)), 0);
    if (!Number.isFinite(declaredBytes) || declaredBytes > MAX_ZIP_BYTES) throw new Error('ZIP 内容超过 200 MiB，请分批下载');
    const date = new Date(), dosDate = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    for (const entry of entries) {
      if (typeof entry.name !== 'string' || !entry.name || /[\\/\x00-\x1f]/.test(entry.name) || entry.name === '.' || entry.name === '..' || filenames.has(entry.name.toLowerCase())) throw new Error('ZIP 文件名无效或重复');
      filenames.add(entry.name.toLowerCase());
      const fileName = enc.encode(entry.name);
      if (fileName.length > 65535) throw new Error('ZIP 文件名过长');
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(await entry.blob.arrayBuffer());
      const length = data.length, checksum = crc32(data);
      if (offset + 30 + fileName.length + length > MAX_ZIP_BYTES) throw new Error('ZIP 内容超过 200 MiB，请分批下载');
      const local = zipHeader(30);
      local.u32(0, 0x04034b50); local.u16(4, 20); local.u16(6, 0x0800); local.u16(8, 0);
      local.u16(10, dosTime); local.u16(12, dosDate); local.u32(14, checksum); local.u32(18, length); local.u32(22, length); local.u16(26, fileName.length);
      segments.push(local.bytes, fileName, data);
      const central = zipHeader(46);
      central.u32(0, 0x02014b50); central.u16(4, 20); central.u16(6, 20); central.u16(8, 0x0800);
      central.u16(12, dosTime); central.u16(14, dosDate); central.u32(16, checksum); central.u32(20, length); central.u32(24, length); central.u16(28, fileName.length); central.u32(42, offset);
      directory.push(central.bytes, fileName);
      centralSize += 46 + fileName.length;
      offset += 30 + fileName.length + length;
      progress(filenames.size, entries.length);
      // Yield a frame to the browser during very large ZIP preparation.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (offset + centralSize + 22 > MAX_ZIP_BYTES) throw new Error('ZIP 内容超过 200 MiB，请分批下载');
    const end = zipHeader(22);
    end.u32(0, 0x06054b50); end.u16(8, entries.length); end.u16(10, entries.length); end.u32(12, centralSize); end.u32(16, offset);
    return new Blob([...segments, ...directory, end.bytes], { type: 'application/zip' });
  }
  return Object.freeze({ MAX_SIDE, MAX_PIXELS, MAX_FILE_BYTES, MAX_FILES, MAX_ZIP_BYTES, FORMATS, validateSettings, validateInput, geometry, formatBytes, outputName, crc32, makeZip });
});
