/* 兩項 PDF 教師工具共用的程式：開檔、轉成影像、找內容範圍、下載。
   全部在瀏覽器內執行，沒有任何上傳動作。 */
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';

const base = new URL('./vendor/pdfjs/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';

export const $ = id => document.getElementById(id);
export const MM = 72 / 25.4;

/* 開啟 PDF。pdf.js 會取走傳入的資料，所以給它一份複本。 */
export function openPdf(bytes) {
  return pdfjs.getDocument({
    data: bytes.slice(), cMapUrl: base + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/'
  }).promise;
}

export function explain(e) {
  if (e && e.name === 'PasswordException') return '這份 PDF 設有密碼，請先解除密碼再上傳。';
  if (e && e.name === 'InvalidPDFException') return '這個檔案不是 PDF，或檔案已經損壞。';
  if (e && /encrypt/i.test(e.message || '')) return '這份 PDF 設有編輯限制，無法併頁。請從 Word 重新匯出一份。';
  return '處理時發生問題：' + ((e && e.message) || e);
}

/* 把一頁畫成影像。大型頁面會自動降低解析度，避免手機記憶體不足。 */
export async function renderPage(page, dpi, turn = 0) {
  const rotation = (page.rotate + turn) % 360;
  const size = page.getViewport({ scale: 1, rotation });
  const scale = Math.min(dpi / 72, Math.sqrt(16e6 / (size.width * size.height)));
  const viewport = page.getViewport({ scale, rotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return { canvas, ctx, viewport, width: size.width, height: size.height, scale };
}

/* 內容範圍（像素）與深色像素數，用來裁白邊和判斷空白頁 */
export function inkBox({ canvas, ctx }) {
  const { width: w, height: h } = canvas;
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, dark = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const l = Math.min(d[i], d[i + 1], d[i + 2]);
    if (l < 245) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (l < 170) dark++;
    }
  }
  return { x0, y0, x1: x1 + 1, y1: y1 + 1, empty: x1 < 0, dark: dark / (w * h) };
}

export const toBlob = (canvas, type, q) => new Promise((ok, no) =>
  canvas.toBlob(b => b ? ok(b) : no(new Error('影像轉換失敗')), type, q));

export function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* 選檔與拖放 */
export function onFiles(drop, take) {
  const input = drop.querySelector('input');
  input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; if (f.length) take(f); });
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', e => { const f = [...e.dataTransfer.files]; if (f.length) take(f); });
}

/* 連續調整時，只在停手後執行一次 */
export function later(fn, ms) {
  let t;
  return () => { clearTimeout(t); t = setTimeout(fn, ms); };
}
