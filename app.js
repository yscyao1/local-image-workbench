(function () {
  'use strict';
  const core = window.ImageWorkbenchCore;
  const byId = id => document.getElementById(id);
  const el = {};
  for (const id of ['settings','settings-fields','format','mode','width','height','upscale','quality','quality-out','quality-fields','format-hint','mode-hint','dimension-fields','queue-count','dropzone','choose','picker','process','cancel','clear','status','progress','notices','file-list','summary','success-count','input-size','output-size','change-size','download-actions','download-zip']) el[id] = byId(id);
  const state = { jobs: [], busy: false, cancel: false, nextId: 1 };
  const formatHints = {
    webp: 'WebP 支持透明背景，通常体积更小。若浏览器不支持 WebP 编码，请改用 JPG 或 PNG。',
    jpeg: 'JPG 适合照片，透明区域会以白色填充。',
    png: 'PNG 是无损格式，保留透明背景，有损画质设置不生效。'
  };
  const modeHints = {
    contain: '在目标范围内保留完整画面，不拉伸变形。',
    cover: '按目标宽高比中心裁剪；禁用放大时，小图的实际尺寸可能小于目标。',
  };

  function text(node, value) { node.textContent = value; }
  function announce(message) { text(el.status, message); }
  function notices(messages) {
    el.notices.hidden = messages.length === 0;
    text(el.notices, messages.join('\n'));
  }
  function make(tag, cls, content) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined) text(node, content);
    return node;
  }
  function resultJobs() { return state.jobs.filter(job => job.result); }
  function clearResult(job) {
    if (job.result && job.result.url) URL.revokeObjectURL(job.result.url);
    job.result = null;
    job.error = '';
    job.processing = false;
  }
  function settingsFromForm() {
    return core.validateSettings({
      format: el.format.value, mode: el.mode.value,
      width: el.width.value, height: el.height.value,
      upscale: el.upscale.checked, quality: Number(el.quality.value) / 100,
    });
  }
  function settingsChanged() {
    if (state.busy) return;
    const mode = el.mode.value, format = el.format.value;
    el['dimension-fields'].hidden = mode === 'original';
    el.width.disabled = mode === 'original';
    el.height.disabled = mode === 'original';
    el.upscale.disabled = mode === 'original';
    el['quality-fields'].hidden = format === 'png';
    el.quality.disabled = format === 'png';
    text(el['quality-out'], el.quality.value + '%');
    text(el['format-hint'], formatHints[format]);
    text(el['mode-hint'], modeHints[mode] || '');
    const had = state.jobs.some(job => job.result || job.error);
    if (had) {
      state.jobs.forEach(clearResult);
      announce('设置已更改，请重新处理以获得新结果。');
      notices([]);
      render();
    }
  }
  function updateButtons() {
    el['settings-fields'].disabled = state.busy;
    el.choose.disabled = state.busy;
    el.picker.disabled = state.busy;
    el.process.disabled = state.busy || state.jobs.length === 0;
    el.clear.disabled = state.busy || state.jobs.length === 0;
    el['download-zip'].disabled = state.busy || resultJobs().length === 0;
    el.dropzone.classList.toggle('is-disabled', state.busy);
    text(el['queue-count'], state.jobs.length + ' / ' + core.MAX_FILES + ' 张');
  }
  function download(blob, name, existingUrl) {
    const url = existingUrl || URL.createObjectURL(blob);
    const anchor = make('a');
    anchor.href = url;
    anchor.download = name;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    if (!existingUrl) setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function render() {
    const fragment = document.createDocumentFragment();
    for (const job of state.jobs) {
      const row = make('li', 'file-row');
      const thumb = make('div', 'file-thumb');
      thumb.setAttribute('aria-hidden', 'true');
      if (job.result) {
        const img = make('img');
        img.src = job.result.url;
        img.alt = '';
        thumb.append(img);
      } else {
        text(thumb, ((job.file.name.match(/\.([a-z0-9]+)$/i) || [])[1] || '图像').slice(0, 6).toUpperCase());
      }
      const info = make('div', 'file-info');
      const name = make('div', 'file-name', job.file.name);
      const details = make('div', 'file-details', core.formatBytes(job.file.size));
      if (job.result) {
        const r = job.result;
        text(details, core.formatBytes(job.file.size) + ' → ' + core.formatBytes(r.blob.size) + ' · ' + r.width + ' × ' + r.height + ' px');
      }
      const message = make('div', 'file-message', '等待处理');
      if (job.processing) text(message, '正在处理…');
      if (job.result) {
        text(message, rSummary(job));
        message.classList.add('success');
      }
      if (job.error) {
        text(message, job.error);
        message.classList.add('error');
      }
      info.append(name, details, message);
      const actions = make('div', 'row-actions');
      if (job.result) {
        const save = make('button', 'button secondary', '下载');
        save.type = 'button';
        save.disabled = state.busy;
        save.setAttribute('aria-label', '下载 ' + job.result.name);
        save.addEventListener('click', () => download(job.result.blob, job.result.name, job.result.url));
        actions.append(save);
      }
      const remove = make('button', 'button text-button', '移除');
      remove.type = 'button';
      remove.disabled = state.busy;
      remove.setAttribute('aria-label', '移除 ' + job.file.name);
      remove.addEventListener('click', () => {
        if (state.busy) return;
        clearResult(job);
        state.jobs = state.jobs.filter(item => item.id !== job.id);
        announce(state.jobs.length ? '已移除 ' + job.file.name : '尚未添加图片。');
        notices([]);
        render();
      });
      actions.append(remove);
      row.append(thumb, info, actions);
      fragment.append(row);
    }
    el['file-list'].replaceChildren(fragment);
    const successful = resultJobs(), n = successful.length;
    el.summary.hidden = n === 0;
    el['download-actions'].hidden = n === 0;
    if (n) {
      const originalTotal = successful.reduce((total, j) => total + j.file.size, 0);
      const outputTotal = successful.reduce((total, j) => total + j.result.blob.size, 0);
      text(el['success-count'], n + ' 张');
      text(el['input-size'], core.formatBytes(originalTotal));
      text(el['output-size'], core.formatBytes(outputTotal));
      const pct = (outputTotal / originalTotal - 1) * 100;
      text(el['change-size'], (pct > .05 ? '+' : '') + pct.toFixed(1) + '%');
    }
    updateButtons();
  }
  function rSummary(job) {
    const percent = (job.result.blob.size / job.file.size - 1) * 100;
    if (Math.abs(percent) < .05) return '处理成功 · 文件体积基本不变';
    return '处理成功 · ' + (percent > 0 ? '增加 ' : '减少 ') + Math.abs(percent).toFixed(1) + '%';
  }
  function addFiles(files) {
    if (state.busy) return;
    const issues = [];
    let added = 0;
    for (const file of files) {
      try {
        core.validateInput(file, state.jobs.length);
        if (state.jobs.some(j => j.file.name === file.name && j.file.size === file.size && j.file.lastModified === file.lastModified)) throw new Error('已经添加过相同文件');
        state.jobs.push({ file, id: state.nextId++, result: null, error: '', processing: false });
        added++;
      } catch (error) {
        issues.push(file.name + '：' + error.message);
      }
    }
    notices(issues.slice(0, 6).concat(issues.length > 6 ? ['另有 ' + (issues.length - 6) + ' 个文件未添加。'] : []));
    announce(added ? '已添加 ' + added + ' 张图片；设置参数后开始处理。' : (state.jobs.length ? '未添加新文件，现有列表不变。' : '没有可处理的图片。'));
    render();
  }
  // ImageBitmap handles EXIF orientation in modern browsers. The HTMLImageElement
  // fallback also respects each browser's orientation support. No network fetch.
  async function decode(file) {
    if ('createImageBitmap' in window) {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
      } catch (_) { /* Browser fallback, including unsupported decoding options. */ }
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('无法读取图片：文件损坏或当前浏览器不支持该编码'));
        image.src = url;
      });
      return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => { image.src = ''; URL.revokeObjectURL(url); } };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }
  function canvasBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(blob => {
          if (!blob) reject(new Error('浏览器无法生成目标图片，试试缩小输出尺寸'));
          else if (blob.type !== mime) reject(new Error('浏览器不支持该格式的编码，请选择 JPG 或 PNG'));
          else resolve(blob);
        }, mime, quality);
      } catch (error) { reject(error); }
    });
  }
  async function transform(file, settings) {
    let decoded, canvas;
    try {
      decoded = await decode(file);
      const g = core.geometry(decoded.width, decoded.height, settings);
      canvas = document.createElement('canvas');
      canvas.width = g.width;
      canvas.height = g.height;
      const ctx = canvas.getContext('2d', { alpha: settings.format !== 'jpeg' });
      if (!ctx) throw new Error('当前浏览器不支持 Canvas 图片处理');
      if (settings.format === 'jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, g.width, g.height);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(decoded.source, g.sx, g.sy, g.sw, g.sh, 0, 0, g.width, g.height);
      const blob = await canvasBlob(canvas, core.FORMATS[settings.format].mime, settings.quality);
      return { blob, width: g.width, height: g.height };
    } finally {
      if (decoded) decoded.release();
      if (canvas) { canvas.width = 1; canvas.height = 1; }
    }
  }
  async function processAll() {
    if (state.busy || !state.jobs.length) return;
    let settings;
    try { settings = settingsFromForm(); }
    catch (error) { notices([error.message]); el['settings'].reportValidity(); return; }
    notices([]);
    state.jobs.forEach(clearResult);
    state.busy = true;
    state.cancel = false;
    el.cancel.hidden = false;
    el.cancel.disabled = false;
    el.progress.hidden = false;
    el.progress.max = state.jobs.length;
    el.progress.value = 0;
    const used = new Set();
    let total = 0, resultBytes = 0;
    try {
      for (const job of state.jobs) {
        if (state.cancel) break;
        job.processing = true;
        announce('正在处理 ' + (total + 1) + ' / ' + state.jobs.length + '：' + job.file.name);
        render();
        try {
          const result = await transform(job.file, settings);
          if (resultBytes + result.blob.size > core.MAX_ZIP_BYTES) throw new Error('本批结果已达到 200 MiB 上限，请减少图片数量或压缩尺寸');
          result.name = core.outputName(job.file.name, settings.format, used, result.width, result.height);
          result.url = URL.createObjectURL(result.blob);
          job.result = result;
          resultBytes += result.blob.size;
        } catch (error) { job.error = error instanceof Error ? error.message : '未知图片处理错误'; }
        finally {
          job.processing = false;
          total++;
          el.progress.value = total;
          render();
        }
        // Let progress and stop controls be painted before decoding the next file.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      const successful = resultJobs().length;
      const failures = state.jobs.filter(job => job.error).length;
      announce((state.cancel ? '已停止，保留已处理结果。' : '批量处理结束。') + ' 成功 ' + successful + ' 张，失败 ' + failures + ' 张，未处理 ' + (state.jobs.length - total) + ' 张。');
    } finally {
      state.busy = false;
      el.cancel.hidden = true;
      el.progress.hidden = true;
      render();
    }
  }
  async function downloadAll() {
    if (state.busy || !resultJobs().length) return;
    const previousStatus = el.status.textContent;
    const items = resultJobs().map(j => ({ name: j.result.name, blob: j.result.blob }));
    state.busy = true;
    notices([]);
    el.progress.hidden = false;
    el.progress.max = items.length;
    el.progress.value = 0;
    announce('正在本地准备 ZIP…');
    render();
    try {
      const zip = await core.makeZip(items, n => {
        el.progress.value = n;
        announce('正在打包 ' + n + ' / ' + items.length + ' 张图片…');
      });
      download(zip, 'images-' + new Date().toISOString().slice(0, 10) + '.zip');
      announce('ZIP 已准备并发起下载；请查看浏览器下载列表。');
    } catch (error) {
      notices([error instanceof Error ? error.message : '打包失败，请单独下载图片']);
      announce(previousStatus);
    } finally {
      state.busy = false;
      el.progress.hidden = true;
      render();
    }
  }

  el['settings'].addEventListener('input', settingsChanged);
  el['settings'].addEventListener('change', settingsChanged);
  el['settings'].addEventListener('submit', event => { event.preventDefault(); processAll(); });
  document.querySelectorAll('[data-size]').forEach(button => button.addEventListener('click', () => {
    [el.width.value, el.height.value] = button.dataset.size.split(',');
    settingsChanged();
  }));
  el.choose.addEventListener('click', () => el.picker.click());
  el.picker.addEventListener('change', () => { addFiles(Array.from(el.picker.files)); el.picker.value = ''; });
  let dragCounter = 0;
  el.dropzone.addEventListener('dragenter', event => {
    event.preventDefault();
    dragCounter++;
    if (!state.busy) el.dropzone.classList.add('dragging');
  });
  el.dropzone.addEventListener('dragover', event => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = state.busy ? 'none' : 'copy';
  });
  el.dropzone.addEventListener('dragleave', event => {
    event.preventDefault(); dragCounter = Math.max(0, dragCounter - 1);
    if (!dragCounter) el.dropzone.classList.remove('dragging');
  });
  el.dropzone.addEventListener('drop', event => {
    event.preventDefault(); dragCounter = 0;
    el.dropzone.classList.remove('dragging');
    if (event.dataTransfer) addFiles(Array.from(event.dataTransfer.files));
  });
  // Avoid accidentally navigating away when dropping a file outside the zone.
  document.addEventListener('dragover', event => event.preventDefault());
  document.addEventListener('drop', event => event.preventDefault());
  el.process.addEventListener('click', processAll);
  el.cancel.addEventListener('click', () => {
    state.cancel = true;
    el.cancel.disabled = true;
    announce('正在等待当前图片结束，之后停止处理。');
  });
  el.clear.addEventListener('click', () => {
    if (state.busy) return;
    state.jobs.forEach(clearResult);
    state.jobs = [];
    notices([]);
    announce('尚未添加图片。');
    render();
  });
  el['download-zip'].addEventListener('click', downloadAll);
  window.addEventListener('pagehide', event => { if (!event.persisted) state.jobs.forEach(clearResult); });
  settingsChanged();
  render();
})();
