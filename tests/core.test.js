'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');
const defaults = { format: 'webp', mode: 'contain', width: '1920', height: '1080', quality: .82, upscale: false };
const settings = options => ({ ...defaults, ...options });

test('默认参数、格式、尺寸与质量校验', () => {
  assert.deepEqual(core.validateSettings(defaults), { format: 'webp', mode: 'contain', width: 1920, height: 1080, quality: .82, upscale: false });
  for (const input of ['', -1, 0, 1.5, Infinity, '8193']) assert.throws(() => core.validateSettings(settings({ width: input })), /宽度/);
  assert.throws(() => core.validateSettings(settings({ format: 'gif' })), /格式/);
  assert.throws(() => core.validateSettings(settings({ mode: 'stretch' })), /缩放/);
  assert.throws(() => core.validateSettings(settings({ quality: '.09' })), /画质/);
  assert.doesNotThrow(() => core.validateSettings(settings({ mode: 'original', width: '', height: '' })));
});

test('文件类型、数量、大小上限', () => {
  assert.equal(core.validateInput({ size: 1024, type: 'image/png', name: '图.png' }, 0), true);
  assert.equal(core.validateInput({ size: 2048, type: '', name: 'photo.AVIF' }, 0), true);
  assert.throws(() => core.validateInput({ size: 1, type: 'image/svg+xml', name: 'a.svg' }, 0), /仅支持/);
  assert.throws(() => core.validateInput({ size: core.MAX_FILE_BYTES + 1, type: 'image/png', name: 'a.png' }, 0), /30 MiB/);
  assert.throws(() => core.validateInput({ size: 100, type: 'image/png', name: 'a.png' }, 30), /最多/);
  assert.throws(() => core.validateInput({ size: 0, type: 'image/png', name: 'a.png' }, 0), /有效/);
});

test('等比缩放：横图、竖图、不放大、允许放大', () => {
  assert.deepEqual(core.geometry(4000, 3000, defaults), { width: 1440, height: 1080, sx: 0, sy: 0, sw: 4000, sh: 3000 });
  assert.deepEqual(core.geometry(1000, 2000, defaults), { width: 540, height: 1080, sx: 0, sy: 0, sw: 1000, sh: 2000 });
  assert.equal(core.geometry(640, 480, defaults).width, 640);
  assert.equal(core.geometry(640, 480, settings({ upscale: true })).width, 1440);
});

test('等比裁剪：中心坐标、横宽高比以及禁止放大限制', () => {
  assert.deepEqual(core.geometry(4000, 3000, settings({ mode: 'cover', width: 1000, height: 1000 })),
    { width: 1000, height: 1000, sx: 500, sy: 0, sw: 3000, sh: 3000 });
  assert.deepEqual(core.geometry(600, 400, settings({ mode: 'cover', width: 1000, height: 1000 })),
    { width: 400, height: 400, sx: 100, sy: 0, sw: 400, sh: 400 });
  const vertical = core.geometry(1000, 2000, settings({ mode: 'cover', width: 1200, height: 600, upscale: true }));
  assert.deepEqual(vertical, { width: 1200, height: 600, sx: 0, sy: 750, sw: 1000, sh: 500 });
});

test('保持原尺寸与原图/目标图像素上限', () => {
  assert.equal(core.geometry(320, 200, settings({ mode: 'original' })).height, 200);
  assert.throws(() => core.geometry(8000, 8000, defaults), /原图像素/);
  assert.throws(() => core.geometry(9000, 100, settings({ mode: 'original' })), /输出尺寸/);
  assert.throws(() => core.geometry(1, 1, settings({ mode: 'cover', width: 8192, height: 8192, upscale: true })), /输出尺寸/);
});

test('字节显示与文件名去重、安全字符、中文名称', () => {
  assert.equal(core.formatBytes(512), '512 B');
  assert.equal(core.formatBytes(1024), '1.0 KiB');
  const used = new Set();
  assert.equal(core.outputName('目录/风景.png', 'jpeg', used, 640, 480), '风景-640x480.jpg');
  assert.equal(core.outputName('风景.jpg', 'jpeg', used, 640, 480), '风景-640x480-2.jpg');
  assert.equal(core.outputName('unsafe<>.jpg', 'png', used, 1, 2), 'unsafe__-1x2.png');
  assert.equal(core.outputName('CON.jpg', 'webp', used, 1, 1), '_CON-1x1.webp');
});

function readStoreZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = [];
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    assert.equal(view.getUint16(offset + 6, true), 0x800);
    assert.equal(view.getUint16(offset + 8, true), 0);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const start = offset + 30 + nameLength + extraLength;
    const data = bytes.slice(start, start + size);
    assert.equal(view.getUint32(offset + 14, true), core.crc32(data));
    entries.push({ name: decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLength)), data });
    offset = start + size;
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50);
  const eocd = bytes.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50);
  assert.equal(view.getUint16(eocd + 10, true), entries.length);
  assert.equal(view.getUint32(eocd + 16, true), offset);
  return entries;
}

test('校验 CRC-32 与 UTF-8 文件名 ZIP（包括 Blob 输入）', async () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(core.crc32(bytes), 0xcbf43926);
  const p = [];
  const zip = await core.makeZip([{ name: '风景.jpg', data: bytes }, { name: 'photo.png', blob: new Blob([Uint8Array.of(1, 2, 3)]) }], (i, n) => p.push([i,n]));
  assert.equal(zip.type, 'application/zip');
  const result = readStoreZip(new Uint8Array(await zip.arrayBuffer()));
  assert.deepEqual(result.map(e => e.name), ['风景.jpg', 'photo.png']);
  assert.deepEqual(result[0].data, bytes);
  assert.deepEqual(result[1].data, Uint8Array.of(1, 2, 3));
  assert.deepEqual(p, [[1, 2], [2, 2]]);
});

test('ZIP 拒绝路径穿越、重名与超限数据', async () => {
  const data = Uint8Array.of(1);
  await assert.rejects(core.makeZip([]), /数量/);
  await assert.rejects(core.makeZip([{ name: '../safe.jpg', data }]), /文件名/);
  await assert.rejects(core.makeZip([{ name: 'a.jpg', data }, { name: 'A.JPG', data }]), /重复/);
  await assert.rejects(core.makeZip([{ name: 'a.jpg', blob: { size: core.MAX_ZIP_BYTES + 1 } }]), /200 MiB/);
});
