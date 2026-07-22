import { removeBackground, preload } from '@imgly/background-removal';
import { createWatermarkEngine } from './lib/gemini-wm/sdk/browser.js';

const $ = (id) => document.getElementById(id);
const drop = $('drop'), fileInput = $('file'), bar = $('bar');
const statusEl = $('status'), progressSection = $('progressSection'), cancelBtn = $('cancelBtn');
const fileInfo = $('fileInfo'), toast = $('toast');
const bgColors = $('bgColors'), qualityWrap = $('qualityWrap');
const qualityRange = $('qualityRange'), qualityLabel = $('qualityLabel');
const customColor = $('customColor'), formatGroup = $('formatGroup');
const startBtn = $('startBtn');
const emptyState = $('emptyState'), bulkContainer = $('bulkContainer'), bulkList = $('bulkList'), bulkCount = $('bulkCount'), downloadAllBtn = $('downloadAllBtn');

const MAX = 20 * 1024 * 1024;
let items = [];
let isProcessing = false, cancelled = false;
let selectedBgColor = 'transparent';
let toastTimer = null;

const esc = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function setStatus(msg, isErr = false) {
  statusEl.textContent = msg;
  statusEl.className = 'text-xs text-muted font-mono text-center min-h-[1.2rem]' + (isErr ? ' text-red-400' : '');
  progressSection.classList.toggle('hidden', !msg);
}
function setProgress(pct) {
  progressSection.classList.remove('hidden');
  bar.style.width = pct + '%';
}

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

function blobToImage(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode failed')); };
    img.src = url;
  });
}
function canvasToBlob(canvas, type, quality) {
  if (typeof canvas.convertToBlob === 'function')
    return canvas.convertToBlob({ type, quality });
  return new Promise((res, rej) => {
    canvas.toBlob((b) => b ? res(b) : rej(new Error('encode failed')), type, quality);
  });
}

function applyBgColor(img, color) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  if (color !== 'transparent') {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0);
  return c;
}

function getFormat() {
  const sel = formatGroup.querySelector('input:checked');
  return sel ? sel.value : 'png';
}

// ── Bulk list render ──────────────────────────
function renderBulkList() {
  const order = ['done', 'error', 'processing', 'waiting'];
  const sorted = [...items].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  bulkList.innerHTML = sorted.map((item) => `
    <div class="bulk-item glass rounded-2xl p-3 flex gap-3 items-center" data-id="${item.id}">
      <div class="w-12 h-12 md:w-14 md:h-14 rounded-xl overflow-hidden flex-shrink-0 bg-[rgba(255,255,255,0.05)]">
        <img src="${esc(item.beforeUrl)}" class="w-full h-full object-cover" />
      </div>
      <div class="after-cell w-12 h-12 md:w-14 md:h-14 rounded-xl overflow-hidden flex-shrink-0 bg-[rgba(255,255,255,0.05)]" data-after="${item.id}">
        ${item.resultBlob ? `<img src="${URL.createObjectURL(item.resultBlob)}" class="w-full h-full object-cover" />` : ''}
      </div>
      <div class="flex-1 min-w-0">
        <div class="text-xs font-medium text-on-glass truncate">${esc(item.file.name)}</div>
        <div class="bulk-status text-xs ${item.status === 'error' ? 'text-red-400' : 'text-muted/50'}" data-status="${item.id}">${statusText(item)}</div>
      </div>
      <div class="${item.status === 'done' ? '' : 'hidden'}" data-dl="${item.id}">
        <a class="bulk-dl dl-btn rounded-lg py-1.5 px-3 text-xs font-semibold cursor-pointer no-underline text-white flex items-center gap-1.5" download="${esc(dlName(item.file))}">DL</a>
      </div>
    </div>
  `).join('');
  const done = items.filter(i => i.status === 'done').length;
  const total = items.length;
  bulkCount.textContent = done > 0 ? `${done}/${total} done` : `${total} file${total > 1 ? 's' : ''}`;
  toggleDownloadAll();
  toggleResetBtn();
}

function toggleDownloadAll() {
  const done = items.filter(i => i.status === 'done').length;
  downloadAllBtn.classList.toggle('hidden', done < 1);
}

function statusText(item) {
  if (item.status === 'done') return 'Done';
  if (item.status === 'error') return item.error || 'Error';
  if (item.status === 'processing') return 'Memproses…';
  return 'Menunggu…';
}
function dlName(file) {
  const fmt = getFormat();
  const ext = fmt === 'jpeg' ? 'jpg' : fmt;
  return `rm-bg-${file.name.replace(/\.[^.]+$/, '')}.${ext}`;
}

function updateItemUI(id) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  const el = bulkList.querySelector(`[data-id="${id}"]`);
  if (!el) return;
  el.querySelector(`[data-status="${id}"]`).textContent = statusText(item);
  const dlWrap = el.querySelector(`[data-dl="${id}"]`);
  if (item.status === 'done') {
    dlWrap.classList.remove('hidden');
    const a = dlWrap.querySelector('.bulk-dl');
    a.href = URL.createObjectURL(item.resultBlob);
    a.download = dlName(item.file);
  }
  // Show after thumbnail for done/error
  if (item.status === 'done' || item.status === 'error') {
    const cell = el.querySelector(`[data-after="${id}"]`);
    cell.innerHTML = item.status === 'done'
      ? `<img src="${URL.createObjectURL(item.resultBlob)}" class="w-full h-full object-cover" />`
      : '<div class="w-full h-full flex items-center justify-center text-xs text-red-400">!</div>';
  }
  // Update count
  const done = items.filter(i => i.status === 'done').length;
  bulkCount.textContent = `${done}/${items.length} done`;
  toggleDownloadAll();
  toggleResetBtn();
}

// ── Handle files ───────────────────────────────
function handleFiles(fileList) {
  if (isProcessing) { showToast('Sedang diproses. Tunggu atau batalkan dulu.'); return; }
  const valid = [];
  for (const f of fileList) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) continue;
    if (f.size > MAX) continue;
    valid.push(f);
  }
  if (!valid.length) { showToast('Format tidak didukung. PNG/JPG/WebP saja.'); return; }

  for (const file of valid) {
    items.push({
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      file,
      beforeUrl: URL.createObjectURL(file),
      status: 'waiting',
      resultBlob: null,
      error: null,
    });
  }

  emptyState.classList.add('hidden');
  bulkContainer.classList.remove('hidden');
  startBtn.classList.remove('hidden');
  fileInfo.textContent = `${items.length} file${items.length > 1 ? 's' : ''}`;
  toggleResetBtn();
  renderBulkList();
}

// ── Start processing (bulk) ────────────────────
async function startProcess() {
  const toProcess = items.filter(i => i.status === 'waiting');
  if (!toProcess.length || isProcessing) return;

  const doBg = $('optBg').checked;
  const doGemini = $('optGemini').checked;
  const doNotebook = $('optNotebook').checked;
  if (!doBg && !doGemini && !doNotebook) { setStatus('Pilih setidaknya satu opsi', true); return; }

  cancelled = false;
  isProcessing = true;
  startBtn.classList.add('hidden');
  let watermarkEngine = null;

  for (let idx = 0; idx < toProcess.length; idx++) {
    if (cancelled) break;
    const item = toProcess[idx];
    item.status = 'processing';
    updateItemUI(item.id);
    setProgress(Math.round((idx / toProcess.length) * 100));
    cancelBtn.textContent = 'Cancel';

    try {
      let sourceBlob = item.file;
      if (doBg) {
        setStatus('Menghapus background…' + ` (${idx + 1}/${toProcess.length})`);
        sourceBlob = await removeBackground(item.file, {
          model: 'isnet_fp16',
          output: { format: 'image/png' },
          progress: (key, current, total) => {
            if (total && toProcess.length === 1) setProgress(Math.round((current / total) * 55) + 5);
          },
        });
        if (cancelled) throw new Error('cancelled');
        setProgress(Math.round(((idx + 0.5) / toProcess.length) * 100));
      }

      let outBlob;
      if (doGemini || doNotebook) {
        setStatus('Menghapus watermark…' + ` (${idx + 1}/${toProcess.length})`);
        const img = await blobToImage(sourceBlob);
        if (cancelled) throw new Error('cancelled');
        if (!watermarkEngine) watermarkEngine = await createWatermarkEngine();
        const canvas = await watermarkEngine.removeWatermarkFromImage(img);
        if (cancelled) throw new Error('cancelled');
        outBlob = await canvasToBlob(canvas, 'image/png');
      } else {
        outBlob = sourceBlob instanceof Blob ? sourceBlob : await canvasToBlob(sourceBlob, 'image/png');
      }

      if (selectedBgColor !== 'transparent') {
        const img = await blobToImage(outBlob);
        const canvas = applyBgColor(img, selectedBgColor);
        const fmt = getFormat();
        const q = fmt === 'png' ? undefined : parseInt(qualityRange.value) / 100;
        outBlob = await canvasToBlob(canvas, fmt === 'jpeg' ? 'image/jpeg' : 'image/png', q);
      }

      item.status = 'done';
      item.resultBlob = outBlob;
      updateItemUI(item.id);
    } catch (e) {
      if (e?.message === 'cancelled') {
        item.status = 'waiting';
        updateItemUI(item.id);
        idx--;
        break;
      } else {
        console.error(e);
        item.status = 'error';
        item.error = e?.message || 'Unknown';
        updateItemUI(item.id);
      }
    }
  }

  isProcessing = false;
  const done = items.filter(i => i.status === 'done').length;
  if (cancelled) {
    setStatus('Dibatalkan');
    setProgress(0);
  } else {
    setProgress(100);
    setStatus('Selesai ✅');
  }
  if (items.some(i => i.status === 'waiting')) startBtn.classList.remove('hidden');
  toggleResetBtn();
}

// ── Events ─────────────────────────────────────
function toggleResetBtn() {
  const hasItems = items.length > 0;
  const hasActive = items.some(i => i.status === 'waiting' || i.status === 'processing');
  $('resetBtn').classList.toggle('hidden', !hasItems || hasActive);
}
toggleResetBtn();
$('resetBtn').addEventListener('click', () => location.reload());
startBtn.addEventListener('click', startProcess);

downloadAllBtn.addEventListener('click', () => {
  const doneItems = items.filter(i => i.status === 'done' && i.resultBlob);
  for (const item of doneItems) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(item.resultBlob);
    a.download = dlName(item.file);
    a.click();
    URL.revokeObjectURL(a.href);
  }
});

cancelBtn.addEventListener('click', () => {
  cancelled = true;
  cancelBtn.textContent = '…';
});

bgColors.addEventListener('click', (e) => {
  const swatch = e.target.closest('.color-swatch');
  if (!swatch || swatch.querySelector('input')) return;
  bgColors.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('active'));
  swatch.classList.add('active');
  selectedBgColor = swatch.dataset.color;
});
customColor.addEventListener('input', (e) => {
  selectedBgColor = e.target.value;
  bgColors.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('active'));
  e.target.closest('.color-swatch').classList.add('active');
});

formatGroup.addEventListener('change', () => {
  qualityWrap.classList.toggle('hidden', getFormat() === 'png');
  renderBulkList();
});
qualityRange.addEventListener('input', () => {
  qualityLabel.textContent = `Quality: ${qualityRange.value}%`;
});

document.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) { handleFiles([file]); break; }
    }
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'v') return;
  if (e.key === 'Escape' && isProcessing) { cancelled = true; cancelBtn.textContent = '…'; }
});

drop.addEventListener('click', () => fileInput.click());
drop.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fileInput.click(); } });
fileInput.addEventListener('change', (e) => { if (e.target.files?.length) handleFiles(e.target.files); });
['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
drop.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files); });

setStatus('Memuat model…');
preload({ model: 'isnet_fp16' }).then(() => { setStatus(''); }).catch(() => {});
