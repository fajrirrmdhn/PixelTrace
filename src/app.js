/* --- 1. UTILITAS PIKSEL & SPESIMEN DOKUMEN UJI --- */
function cloneImageData(img) {
    return new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
}

function clamp(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v;
}

function getLuminance(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
}

function getSaturation(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
}

function convolve3x3Gray(img, kernel, divisor = 1) {
    const { width: w, height: h, data } = img;
    const gray = new Float32Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        gray[p] = getLuminance(data[i], data[i + 1], data[i + 2]);
    }
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let acc = 0;
            for (let ky = -1; ky <= 1; ky++) {
                const ny = Math.min(h - 1, Math.max(0, y + ky));
                for (let kx = -1; kx <= 1; kx++) {
                    const nx = Math.min(w - 1, Math.max(0, x + kx));
                    acc += gray[ny * w + nx] * kernel[(ky + 1) * 3 + (kx + 1)];
                }
            }
            const val = clamp(Math.abs(acc / divisor));
            const idx = (y * w + x) * 4;
            out[idx] = out[idx + 1] = out[idx + 2] = val;
            out[idx + 3] = 255;
        }
    }
    return new ImageData(out, w, h);
}

/* Spesimen dokumen sintetis untuk simulasi tempel nomor, TTD, dan meterai */
function generateDocumentSpecimen(width = 560, height = 380) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Latar kertas dokumen krem hangat
    ctx.fillStyle = '#F2ECDC';
    ctx.fillRect(0, 0, width, height);

    // Garis kop / tabel dokumen
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(28, 26, width - 56, height - 52);
    ctx.beginPath();
    ctx.moveTo(28, 76);
    ctx.lineTo(width - 28, 76);
    ctx.stroke();

    // Simulasi baris teks dokumen asli
    ctx.fillStyle = '#334155';
    for (let row = 0; row < 5; row++) {
        const y = 104 + row * 34;
        ctx.fillRect(52, y, 130, 8);
        ctx.fillRect(205, y, 265, 8);
    }

    // Simulasi area meterai / cap di kanan bawah
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 2;
    ctx.strokeRect(370, 268, 120, 62);

    // Simulasi area tanda tangan
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(85, 315);
    ctx.bezierCurveTo(115, 275, 135, 345, 168, 295);
    ctx.bezierCurveTo(188, 272, 205, 325, 235, 302);
    ctx.stroke();

    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;

    // Tambahkan grain kertas alami pada seluruh dokumen, lalu buat 2 zona tempelan
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            const grain = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) * 16 - 8;

            const inPastedNumberBox = (x >= 202 && x <= 345 && y >= 98 && y <= 116);
            const inPastedStampBox = (x >= 368 && x <= 492 && y >= 266 && y <= 332);

            if (inPastedNumberBox) {
                const isBorder = (x === 202 || x === 345 || y === 98 || y === 116);
                const base = isBorder ? 175 : 250;
                d[idx] = clamp(base);
                d[idx + 1] = clamp(base + 1);
                d[idx + 2] = clamp(base + 3);
            } else if (inPastedStampBox) {
                const isBorder = (x === 368 || x === 492 || y === 266 || y === 332);
                d[idx] = clamp(isBorder ? 140 : 225 + grain * 0.3);
                d[idx + 1] = clamp(isBorder ? 150 : 235 + grain * 0.3);
                d[idx + 2] = clamp(isBorder ? 185 : 254 + grain * 0.3);
            } else {
                d[idx] = clamp(d[idx] + grain);
                d[idx + 1] = clamp(d[idx + 1] + grain);
                d[idx + 2] = clamp(d[idx + 2] + grain);
            }
        }
    }

    ctx.putImageData(imgData, 0, 0);
    return { imageData: imgData, dataUrl: canvas.toDataURL('image/png') };
}

/* --- 2. MODUL PEMROSESAN CITRA DOKUMEN --- */
function invert(img) {
    const out = cloneImageData(img);
    const d = out.data;
    for (let i = 0; i < d.length; i += 4) {
        d[i] = 255 - d[i];
        d[i + 1] = 255 - d[i + 1];
        d[i + 2] = 255 - d[i + 2];
    }
    return out;
}

function isolateInkAndPaper(img, threshold = 165) {
    const out = cloneImageData(img);
    const d = out.data;
    for (let i = 0; i < d.length; i += 4) {
        const lum = getLuminance(d[i], d[i + 1], d[i + 2]);
        const val = lum < threshold ? 20 : 245;
        d[i] = d[i + 1] = d[i + 2] = val;
    }
    return out;
}

function adjustBrightnessContrast(img, brightness = 0, contrast = 0) {
    const out = cloneImageData(img);
    const d = out.data;
    const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
    for (let i = 0; i < d.length; i += 4) {
        d[i] = clamp(factor * (d[i] - 128) + 128 + brightness);
        d[i + 1] = clamp(factor * (d[i + 1] - 128) + 128 + brightness);
        d[i + 2] = clamp(factor * (d[i + 2] - 128) + 128 + brightness);
    }
    return out;
}

function histogramEqualization(img) {
    const out = cloneImageData(img);
    const d = out.data;
    const hist = new Uint32Array(256);
    const total = img.width * img.height;

    for (let i = 0; i < d.length; i += 4) {
        hist[Math.round(getLuminance(d[i], d[i + 1], d[i + 2]))]++;
    }

    const cdf = new Uint32Array(256);
    let cum = 0, cdfMin = 0;
    for (let i = 0; i < 256; i++) {
        cum += hist[i];
        cdf[i] = cum;
        if (cdfMin === 0 && cum > 0) cdfMin = cum;
    }

    const lut = new Uint8ClampedArray(256);
    const denom = Math.max(1, total - cdfMin);
    for (let i = 0; i < 256; i++) {
        lut[i] = Math.round(((cdf[i] - cdfMin) / denom) * 255);
    }

    for (let i = 0; i < d.length; i += 4) {
        const lum = Math.max(1, getLuminance(d[i], d[i + 1], d[i + 2]));
        const scale = lut[Math.round(lum)] / lum;
        d[i] = clamp(d[i] * scale);
        d[i + 1] = clamp(d[i + 1] * scale);
        d[i + 2] = clamp(d[i + 2] * scale);
    }
    return out;
}

function gammaCorrection(img, gamma = 1.0) {
    const out = cloneImageData(img);
    const d = out.data;
    const invGamma = 1 / Math.max(0.05, gamma);
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) {
        lut[i] = clamp(255 * Math.pow(i / 255, invGamma));
    }
    for (let i = 0; i < d.length; i += 4) {
        d[i] = lut[d[i]];
        d[i + 1] = lut[d[i + 1]];
        d[i + 2] = lut[d[i + 2]];
    }
    return out;
}

function meanFilter(img, radius = 1) {
    const { width: w, height: h, data } = img;
    const out = new Uint8ClampedArray(data.length);
    const area = (radius * 2 + 1) ** 2;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let r = 0, g = 0, b = 0;
            for (let ky = -radius; ky <= radius; ky++) {
                const ny = Math.min(h - 1, Math.max(0, y + ky));
                for (let kx = -radius; kx <= radius; kx++) {
                    const nx = Math.min(w - 1, Math.max(0, x + kx));
                    const idx = (ny * w + nx) * 4;
                    r += data[idx]; g += data[idx + 1]; b += data[idx + 2];
                }
            }
            const oIdx = (y * w + x) * 4;
            out[oIdx] = r / area;
            out[oIdx + 1] = g / area;
            out[oIdx + 2] = b / area;
            out[oIdx + 3] = 255;
        }
    }
    return new ImageData(out, w, h);
}

function medianFilter(img) {
    const { width: w, height: h, data } = img;
    const out = new Uint8ClampedArray(data.length);
    const rArr = new Uint8Array(9), gArr = new Uint8Array(9), bArr = new Uint8Array(9);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let k = 0;
            for (let ky = -1; ky <= 1; ky++) {
                const ny = Math.min(h - 1, Math.max(0, y + ky));
                for (let kx = -1; kx <= 1; kx++) {
                    const nx = Math.min(w - 1, Math.max(0, x + kx));
                    const idx = (ny * w + nx) * 4;
                    rArr[k] = data[idx]; gArr[k] = data[idx + 1]; bArr[k] = data[idx + 2];
                    k++;
                }
            }
            rArr.sort(); gArr.sort(); bArr.sort();
            const oIdx = (y * w + x) * 4;
            out[oIdx] = rArr[4]; out[oIdx + 1] = gArr[4]; out[oIdx + 2] = bArr[4]; out[oIdx + 3] = 255;
        }
    }
    return new ImageData(out, w, h);
}

function applyEdgeThreshold(img, threshold) {
    if (threshold <= 0) return img;
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        if (d[i] < threshold) d[i] = d[i + 1] = d[i + 2] = 0;
    }
    return img;
}

function detectEdges(img, operator = 'sobel', threshold = 0) {
    const { width: w, height: h, data } = img;
    if (operator === 'laplacian') {
        const res = convolve3x3Gray(img, [0, -1, 0, -1, 4, -1, 0, -1, 0], 1);
        return applyEdgeThreshold(res, threshold);
    }

    const gxKernel = operator === 'prewitt' ? [-1, 0, 1, -1, 0, 1, -1, 0, 1] : [-1, 0, 1, -2, 0, 2, -1, 0, 1];
    const gyKernel = operator === 'prewitt' ? [-1, -1, -1, 0, 0, 0, 1, 1, 1] : [-1, -2, -1, 0, 0, 0, 1, 2, 1];

    const gray = new Float32Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        gray[p] = getLuminance(data[i], data[i + 1], data[i + 2]);
    }

    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let gx = 0, gy = 0;
            for (let ky = -1; ky <= 1; ky++) {
                const ny = Math.min(h - 1, Math.max(0, y + ky));
                for (let kx = -1; kx <= 1; kx++) {
                    const nx = Math.min(w - 1, Math.max(0, x + kx));
                    const val = gray[ny * w + nx];
                    const kIdx = (ky + 1) * 3 + (kx + 1);
                    gx += val * gxKernel[kIdx];
                    gy += val * gyKernel[kIdx];
                }
            }
            let mag = clamp(Math.hypot(gx, gy));
            if (threshold > 0 && mag < threshold) mag = 0;
            const idx = (y * w + x) * 4;
            out[idx] = out[idx + 1] = out[idx + 2] = mag;
            out[idx + 3] = 255;
        }
    }
    return new ImageData(out, w, h);
}

function computeEdgeStats(edgeImg) {
    const d = edgeImg.data;
    let sum = 0, active = 0;
    const total = edgeImg.width * edgeImg.height;
    for (let i = 0; i < d.length; i += 4) {
        sum += d[i];
        if (d[i] > 35) active++;
    }
    return {
        sharpness: ((sum / (total * 255)) * 100 * 3.2).toFixed(1) + '%',
        density: ((active / total) * 100).toFixed(1) + '%'
    };
}

function computeResidual(origImg, gain = 6) {
    const denoised = meanFilter(origImg, 1);
    const { width: w, height: h, data: a } = origImg;
    const b = denoised.data;
    const out = new Uint8ClampedArray(a.length);
    let sqSum = 0;

    for (let i = 0; i < a.length; i += 4) {
        const dr = Math.abs(a[i] - b[i]);
        const dg = Math.abs(a[i + 1] - b[i + 1]);
        const db = Math.abs(a[i + 2] - b[i + 2]);
        const mag = (dr + dg + db) / 3;
        sqSum += mag * mag;

        const vis = clamp(mag * gain);
        out[i] = clamp(vis * 0.2);
        out[i + 1] = clamp(vis * 0.95);
        out[i + 2] = clamp(vis * 1.15);
        out[i + 3] = 255;
    }

    const variance = sqSum / (w * h);
    const snr = variance > 0 ? (10 * Math.log10((255 * 255) / variance)).toFixed(1) : '48.0';
    return {
        residualImg: new ImageData(out, w, h),
        variance: variance.toFixed(2),
        snr: snr + ' dB'
    };
}

/* --- 3. HISTOGRAM & DETEKSI INDIKASI TEMPELAN / MANIPULASI CITRA --- */
function computeHistogramData(img) {
    const d = img.data;
    const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256), gray = new Uint32Array(256);
    let min = 255, max = 0, sum = 0, sqSum = 0;
    const total = img.width * img.height;

    for (let i = 0; i < d.length; i += 4) {
        r[d[i]]++; g[d[i + 1]]++; b[d[i + 2]]++;
        const lum = Math.round(getLuminance(d[i], d[i + 1], d[i + 2]));
        gray[lum]++;
        if (lum < min) min = lum;
        if (lum > max) max = lum;
        sum += lum;
        sqSum += lum * lum;
    }

    const mean = sum / total;
    const std = Math.sqrt(Math.max(0, sqSum / total - mean * mean));
    const cdf = new Float32Array(256);
    let cum = 0;
    for (let i = 0; i < 256; i++) {
        cum += gray[i];
        cdf[i] = cum / total;
    }

    let distLabel = 'Seimbang';
    if (mean < 85) distLabel = 'Dominan Gelap';
    else if (mean > 175) distLabel = 'Dominan Terang';

    return { r, g, b, gray, cdf, total, min, max, mean: mean.toFixed(1), std: std.toFixed(1), distLabel };
}

function drawSeriesChart(canvas, seriesList, isCdf = false) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const pad = { top: 14, right: 14, bottom: 24, left: 38 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
        const y = pad.top + (plotH * g) / 4;
        ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    }

    let maxVal = isCdf ? 1 : 1;
    if (!isCdf) {
        seriesList.forEach(s => {
            for (let i = 0; i < 256; i++) if (s.data[i] > maxVal) maxVal = s.data[i];
        });
    }

    seriesList.forEach(s => {
        ctx.beginPath();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 256; i++) {
            const x = pad.left + (i / 255) * plotW;
            const norm = s.data[i] / maxVal;
            const y = pad.top + plotH - norm * plotH;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        if (s.fill) {
            ctx.lineTo(pad.left + plotW, pad.top + plotH);
            ctx.lineTo(pad.left, pad.top + plotH);
            ctx.closePath();
            ctx.fillStyle = s.fill;
            ctx.fill();
        }
    });

    ctx.fillStyle = '#64748B';
    ctx.font = '10px Inter, sans-serif';
    ctx.fillText('0', pad.left, h - 7);
    ctx.fillText('128', pad.left + plotW / 2 - 10, h - 7);
    ctx.fillText('255', w - pad.right - 20, h - 7);
    ctx.fillText(isCdf ? '1.0' : 'Maks', 4, pad.top + 8);
}

/* Menghitung Intersection-over-Union (IoU) untuk Non-Maximum Suppression */
function computeIoU(a, b) {
    const x1 = Math.max(a.x, b.x);
    const y1 = Math.max(a.y, b.y);
    const x2 = Math.min(a.x + a.w, b.x + b.w);
    const y2 = Math.min(a.y + a.h, b.y + b.h);
    const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    if (inter <= 0) return 0;
    const union = a.w * a.h + b.w * b.h - inter;
    return union > 0 ? inter / union : 0;
}

/* Memindai indikasi tempelan (substrat kertas berbeda, batas bayangan, residu noise, saturasi, & copy-move) */
function scanDocumentAnomalies(img) {
    const { width: w, height: h, data } = img;
    const blockSize = Math.max(10, Math.round(Math.min(w, h) / 36));
    const cols = Math.floor(w / blockSize);
    const rows = Math.floor(h / blockSize);
    if (cols < 3 || rows < 3) return [];

    // 1. Tentukan warna latar dominan dokumen (modus RGB terkuantisasi)
    const colorBins = new Uint32Array(32 * 32 * 32);
    let bestBin = 0, bestCount = 0;
    const totalPx = w * h;
    for (let i = 0; i < data.length; i += 4) {
        const bin = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
        const c = ++colorBins[bin];
        if (c > bestCount) {
            bestCount = c;
            bestBin = bin;
        }
    }
    const bgR = ((bestBin >> 10) & 31) * 8 + 4;
    const bgG = ((bestBin >> 5) & 31) * 8 + 4;
    const bgB = (bestBin & 31) * 8 + 4;
    const bgLum = getLuminance(bgR, bgG, bgB);
    const bgSat = getSaturation(bgR, bgG, bgB);

    // Hitung proporsi piksel yang sesuai dengan warna dasar dokumen (deteksi mode dokumen vs foto alami)
    let bgMatchPx = 0;
    const lumMap = new Float32Array(totalPx);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        lumMap[p] = getLuminance(r, g, b);
        if (Math.hypot(r - bgR, g - bgG, b - bgB) < 24) bgMatchPx++;
    }
    const isDocument = (bgMatchPx / Math.max(1, totalPx)) > 0.42;

    // 2. Hitung peta gradien Sobel & peta residu noise frekuensi tinggi
    const edgeMap = new Float32Array(totalPx);
    const noiseMap = new Float32Array(totalPx);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const p = y * w + x;
            const tl = lumMap[(y - 1) * w + (x - 1)], tc = lumMap[(y - 1) * w + x], tr = lumMap[(y - 1) * w + (x + 1)];
            const ml = lumMap[y * w + (x - 1)], mc = lumMap[p], mr = lumMap[y * w + (x + 1)];
            const bl = lumMap[(y + 1) * w + (x - 1)], bc = lumMap[(y + 1) * w + x], br = lumMap[(y + 1) * w + (x + 1)];

            const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
            const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
            edgeMap[p] = Math.hypot(gx, gy) * 0.25;

            const localMean = (tl + tc + tr + ml + mc + mr + bl + bc + br) / 9;
            noiseMap[p] = Math.abs(mc - localMean);
        }
    }

    // 3. Ekstraksi fitur forensik per blok di seluruh area citra
    const grid = Array.from({ length: rows }, () => new Array(cols));
    const allBlocks = [];

    for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
            let rSum = 0, gSum = 0, bSum = 0, lumSum = 0, satSum = 0;
            let edgeSum = 0, edgeMax = 0, noiseSum = 0, inkPx = 0;
            const pxList = [];

            for (let y = by * blockSize; y < (by + 1) * blockSize; y++) {
                for (let x = bx * blockSize; x < (bx + 1) * blockSize; x++) {
                    const p = y * w + x;
                    const idx = p * 4;
                    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
                    const lum = lumMap[p];
                    const sat = getSaturation(r, g, b);
                    const ed = edgeMap[p];
                    const ns = noiseMap[p];

                    rSum += r; gSum += g; bSum += b;
                    lumSum += lum; satSum += sat;
                    edgeSum += ed;
                    if (ed > edgeMax) edgeMax = ed;
                    noiseSum += ns;

                    if (lum < bgLum - 32 || sat > bgSat + 0.14) inkPx++;
                    pxList.push({ r, g, b, lum });
                }
            }

            const n = pxList.length || 1;
            // Ambil 50% piksel paling terang dalam blok untuk membaca warna substrat/kertas tempelan (mengabaikan tinta gelap)
            pxList.sort((a, b) => b.lum - a.lum);
            const topHalf = Math.max(1, Math.floor(n * 0.5));
            let subR = 0, subG = 0, subB = 0;
            for (let k = 0; k < topHalf; k++) {
                subR += pxList[k].r;
                subG += pxList[k].g;
                subB += pxList[k].b;
            }
            subR /= topHalf; subG /= topHalf; subB /= topHalf;

            // Jarak warna substrat blok terhadap warna kertas dasar dokumen
            const substrateDist = Math.hypot(subR - bgR, subG - bgG, subB - bgB);

            // Deskriptor 4 kuadran untuk deteksi duplikasi (copy-move)
            const halfB = Math.max(2, Math.floor(blockSize / 2));
            const quadLum = [0, 0, 0, 0];
            for (let q = 0; q < 4; q++) {
                const qx0 = bx * blockSize + (q % 2) * halfB;
                const qy0 = by * blockSize + Math.floor(q / 2) * halfB;
                let qSum = 0, qCnt = 0;
                for (let yy = qy0; yy < Math.min((by + 1) * blockSize, qy0 + halfB); yy++) {
                    for (let xx = qx0; xx < Math.min((bx + 1) * blockSize, qx0 + halfB); xx++) {
                        qSum += lumMap[yy * w + xx];
                        qCnt++;
                    }
                }
                quadLum[q] = qSum / Math.max(1, qCnt);
            }

            const blockInfo = {
                bx, by,
                meanR: rSum / n,
                meanG: gSum / n,
                meanB: bSum / n,
                meanLum: lumSum / n,
                meanSat: satSum / n,
                edgeMean: edgeSum / n,
                edgeMax,
                noiseMean: noiseSum / n,
                inkDensity: inkPx / n,
                substrateDist,
                quadLum,
                score: 0,
                reason: '',
                active: false
            };

            grid[by][bx] = blockInfo;
            allBlocks.push(blockInfo);
        }
    }

    // 4. Hitung statistik global (Mean & StdDev) untuk normalisasi Z-Score
    const calcStats = (arr) => {
        const mean = arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
        const std = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, arr.length)) || 1;
        return { mean, std };
    };

    const stSub = calcStats(allBlocks.map(b => b.substrateDist));
    const stEdge = calcStats(allBlocks.map(b => b.edgeMean));
    const stNoise = calcStats(allBlocks.map(b => b.noiseMean));
    const stSat = calcStats(allBlocks.map(b => b.meanSat));

    // 5. Evaluasi skor anomali setiap blok
    const blockThreshold = isDocument ? 1.85 : 2.15;
    allBlocks.forEach(b => {
        // Abaikan margin tepi bingkai luar dan kertas kosong polos
        if (b.bx === 0 || b.by === 0 || b.bx === cols - 1 || b.by === rows - 1) return;

        const zSub = (b.substrateDist - stSub.mean) / stSub.std;
        const zEdge = (b.edgeMean - stEdge.mean) / stEdge.std;
        const zNoise = Math.abs(b.noiseMean - stNoise.mean) / stNoise.std;
        const zSat = (b.meanSat - stSat.mean) / stSat.std;

        if (isDocument) {
            const isBlankPaper = b.substrateDist < 8 && b.inkDensity < 0.03 && b.edgeMax < 28 && zSat < 1.2;
            if (isBlankPaper) return;

            // Substrat putih/berbeda yang ditempel di atas kertas dokumen + bayangan batas
            const pasteScore = (b.substrateDist > 11 ? zSub * 1.15 : 0) + (b.edgeMax > 32 && b.substrateDist > 9 ? 1.1 : 0);
            // Anomali saturasi warna (meterai / cap / tinta tempelan)
            const satScore = zSat > 1.5 ? zSat * 0.95 : 0;
            // Lonjakan batas teks / garis potongan + ketidaksamaan tekstur noise
            const edgeNoiseScore = (zEdge > 1.35 && zNoise > 1.1) ? (zEdge * 0.65 + zNoise * 0.55) : 0;

            const combined = Math.max(pasteScore, satScore, edgeNoiseScore, pasteScore * 0.65 + satScore * 0.5 + edgeNoiseScore * 0.45);
            if (combined >= blockThreshold) {
                b.score = combined;
                b.active = true;
                if (satScore >= pasteScore && satScore >= edgeNoiseScore) {
                    b.reason = 'Perbedaan Saturasi / Warna (Indikasi Tempel Meterai / Stempel)';
                } else if (pasteScore >= edgeNoiseScore) {
                    b.reason = 'Perbedaan Substrat Kertas & Bayangan Tepi (Indikasi Timpa Teks / Nomor)';
                } else {
                    b.reason = 'Lonjakan Gradien Batas & Residu Tekstur (Indikasi Potongan / Sisipan)';
                }
            }
        } else {
            // Mode citra foto alami (deteksi splicing subjek / tepi tempelan)
            const combined = zNoise * 0.75 + zEdge * 0.7 + Math.max(0, zSat) * 0.45;
            if (combined >= blockThreshold && (zNoise > 1.2 || zEdge > 1.4)) {
                b.score = combined;
                b.active = true;
                b.reason = 'Inkonsistensi Residu Noise & Batas Tepi (Indikasi Splicing / Tempelan Citra)';
            }
        }
    });

    // 6. Pengelompokan Komponen Terhubung (8-Connectivity + toleransi celah 1 blok antar huruf)
    const visited = Array.from({ length: rows }, () => new Uint8Array(cols));
    const rawRegions = [];

    for (let by = 1; by < rows - 1; by++) {
        for (let bx = 1; bx < cols - 1; bx++) {
            if (!grid[by][bx].active || visited[by][bx]) continue;

            const queue = [[bx, by]];
            visited[by][bx] = 1;
            let minBx = bx, maxBx = bx, minBy = by, maxBy = by;
            let sumScore = 0, maxScore = 0, count = 0;
            const reasonCounts = {};

            while (queue.length > 0) {
                const [cx, cy] = queue.shift();
                const cell = grid[cy][cx];
                minBx = Math.min(minBx, cx);
                maxBx = Math.max(maxBx, cx);
                minBy = Math.min(minBy, cy);
                maxBy = Math.max(maxBy, cy);
                sumScore += cell.score;
                if (cell.score > maxScore) maxScore = cell.score;
                count++;
                reasonCounts[cell.reason] = (reasonCounts[cell.reason] || 0) + 1;

                // Periksa tetangga 8 arah + jarak lompat 1 blok horizontal agar kata dalam 1 baris menyatu
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -2; dx <= 2; dx++) {
                        if (Math.abs(dx) === 2 && dy !== 0) continue;
                        const nx = cx + dx, ny = cy + dy;
                        if (nx >= 1 && nx < cols - 1 && ny >= 1 && ny < rows - 1 && !visited[ny][nx] && grid[ny][nx].active) {
                            visited[ny][nx] = 1;
                            queue.push([nx, ny]);
                        }
                    }
                }
            }

            if (count < 2) continue; // Abaikan titik noise tunggal terisolasi

            const pad = Math.round(blockSize * 0.45);
            const rx = Math.max(2, minBx * blockSize - pad);
            const ry = Math.max(2, minBy * blockSize - pad);
            const rw = Math.min(w - rx - 2, (maxBx - minBx + 1) * blockSize + pad * 2);
            const rh = Math.min(h - ry - 2, (maxBy - minBy + 1) * blockSize + pad * 2);

            const avgScore = sumScore / count;
            const conf = clamp(Math.round(60 + (maxScore * 0.55 + avgScore * 0.45 - blockThreshold) * 14 + Math.min(8, count * 0.45)));
            const dominantReason = Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])[0][0];

            rawRegions.push({
                kind: 'anomaly',
                x: rx,
                y: ry,
                w: rw,
                h: rh,
                confidence: Math.min(98, Math.max(61, conf)),
                zScore: maxScore.toFixed(2),
                type: dominantReason
            });
        }
    }

    // 7. Deteksi Copy-Move / Duplikasi Blok (khusus blok konten/stempel aktif, mengabaikan kertas kosong)
    const contentBlocks = allBlocks.filter(b =>
        b.bx >= 1 && b.by >= 1 && b.bx < cols - 1 && b.by < rows - 1 &&
        (b.inkDensity >= 0.08 || b.edgeMean >= 18) &&
        b.substrateDist < 12 // Fokus pada elemen asli yang digandakan (mis. stempel/tanda tangan)
    );

    const dupFlags = Array.from({ length: rows }, () => new Uint8Array(cols));
    for (let i = 0; i < contentBlocks.length; i++) {
        const a = contentBlocks[i];
        for (let j = i + 1; j < contentBlocks.length; j++) {
            const b = contentBlocks[j];
            const gridDist = Math.hypot(a.bx - b.bx, a.by - b.by);
            if (gridDist < 5) continue;

            const colorDiff = Math.hypot(a.meanR - b.meanR, a.meanG - b.meanG, a.meanB - b.meanB);
            const quadDiff = (
                Math.abs(a.quadLum[0] - b.quadLum[0]) +
                Math.abs(a.quadLum[1] - b.quadLum[1]) +
                Math.abs(a.quadLum[2] - b.quadLum[2]) +
                Math.abs(a.quadLum[3] - b.quadLum[3])
            ) / 4;
            const edgeDiff = Math.abs(a.edgeMean - b.edgeMean);

            if (colorDiff < 8 && quadDiff < 7 && edgeDiff < 5) {
                dupFlags[a.by][a.bx] = 1;
                dupFlags[b.by][b.bx] = 1;
            }
        }
    }

    const dupVisited = Array.from({ length: rows }, () => new Uint8Array(cols));
    for (let by = 1; by < rows - 1; by++) {
        for (let bx = 1; bx < cols - 1; bx++) {
            if (!dupFlags[by][bx] || dupVisited[by][bx]) continue;
            const q = [[bx, by]];
            dupVisited[by][bx] = 1;
            let minBx = bx, maxBx = bx, minBy = by, maxBy = by, cnt = 0;

            while (q.length > 0) {
                const [cx, cy] = q.shift();
                minBx = Math.min(minBx, cx); maxBx = Math.max(maxBx, cx);
                minBy = Math.min(minBy, cy); maxBy = Math.max(maxBy, cy);
                cnt++;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = cx + dx, ny = cy + dy;
                        if (nx >= 1 && nx < cols - 1 && ny >= 1 && ny < rows - 1 && !dupVisited[ny][nx] && dupFlags[ny][nx]) {
                            dupVisited[ny][nx] = 1;
                            q.push([nx, ny]);
                        }
                    }
                }
            }

            if (cnt >= 3) {
                const pad = Math.round(blockSize * 0.4);
                const rx = Math.max(2, minBx * blockSize - pad);
                const ry = Math.max(2, minBy * blockSize - pad);
                const rw = Math.min(w - rx - 2, (maxBx - minBx + 1) * blockSize + pad * 2);
                const rh = Math.min(h - ry - 2, (maxBy - minBy + 1) * blockSize + pad * 2);
                const conf = Math.min(94, 72 + cnt * 2);

                rawRegions.push({
                    kind: 'similarity',
                    x: rx,
                    y: ry,
                    w: rw,
                    h: rh,
                    confidence: conf,
                    zScore: (conf / 40).toFixed(2),
                    type: 'Kemiripan Pola Struktur & Warna Tinggi (Indikasi Duplikasi Stempel / Copy-Move)'
                });
            }
        }
    }

    // 8. Urutkan berdasarkan Confidence tertinggi & terapkan Non-Maximum Suppression (NMS)
    rawRegions.sort((a, b) => b.confidence - a.confidence);
    const finalFindings = [];
    for (const cand of rawRegions) {
        if (finalFindings.length >= 6) break;
        const overlaps = finalFindings.some(existing => computeIoU(existing, cand) > 0.35);
        if (!overlaps) {
            finalFindings.push(cand);
        }
    }

    return finalFindings;
}

/* --- 4. KATALOG METODE & STATE APLIKASI --- */
const METHOD_CATALOG = {
    point: [
        { id: 'ink_isolate', name: 'Isolasi Tinta & Kertas (Threshold)', desc: 'Memisahkan tinta gelap (nomor, tanda tangan, meterai) dari latar kertas untuk melihat bentuk potongan atau sisa tepi.', params: [{ key: 'inkThresh', label: 'Ambang Luminansi Tinta', min: 80, max: 230, step: 5, val: 165 }] },
        { id: 'invert', name: 'Inversi Citra (Image Inversion)', desc: 'Membalik nilai intensitas (255 - I) untuk menonjolkan detail samar, bekas hapusan, atau bayangan tempelan.', params: [] },
        { id: 'brightness', name: 'Penyesuaian Kecerahan (Brightness)', desc: 'Menggeser kecerahan keseluruhan dokumen untuk memeriksa keseragaman pencahayaan kertas.', params: [{ key: 'brightness', label: 'Tingkat Kecerahan', min: -100, max: 100, step: 1, val: 15 }] },
        { id: 'contrast', name: 'Penyesuaian Kontras (Contrast)', desc: 'Mempertegas perbedaan antara latar kertas, kotak tempelan, dan guratan tinta.', params: [{ key: 'contrast', label: 'Tingkat Kontras', min: -100, max: 100, step: 1, val: 35 }] }
    ],
    enhancement: [
        { id: 'histeq', name: 'Ekualisasi Histogram (Histogram Equalization)', desc: 'Meratakan distribusi intensitas piksel agar perbedaan area tempelan yang pucat atau buram lebih terlihat.', params: [] },
        { id: 'gamma', name: 'Koreksi Gamma (Gamma Correction)', desc: 'Transformasi non-linear (I^(1/γ)) untuk memperjelas detail area redup atau bekas potongan di atas kertas.', params: [{ key: 'gamma', label: 'Nilai Gamma (γ)', min: 0.2, max: 3.0, step: 0.05, val: 1.35 }] }
    ],
    spatial: [
        { id: 'mean', name: 'Mean Filter (Box Smoothing)', desc: 'Merata-ratakan piksel tetangga 3×3 untuk melihat perbedaan kehalusan tekstur antara area asli dan tempelan.', params: [{ key: 'radius', label: 'Radius Kernel', min: 1, max: 3, step: 1, val: 1 }] },
        { id: 'median', name: 'Median Filter (Non-Linear)', desc: 'Mengambil nilai median 3×3 untuk meredam bintik noise acak sambil mempertahankan batas objek/teks.', params: [] }
    ],
    edge: [
        { id: 'sobel', name: 'Operator Sobel', desc: 'Menghitung gradien tepi untuk menampakkan garis kotak tempel nomor, TTD, atau meterai yang terpisah dari kertas.', params: [{ key: 'threshold', label: 'Ambang Batas Gradien', min: 0, max: 180, step: 5, val: 25 }] },
        { id: 'prewitt', name: 'Operator Prewitt', desc: 'Mendeteksi batas objek dan tepi potongan dengan bobot seragam pada arah horizontal dan vertikal.', params: [{ key: 'threshold', label: 'Ambang Batas Gradien', min: 0, max: 180, step: 5, val: 25 }] },
        { id: 'laplacian', name: 'Operator Laplacian', desc: 'Menangkap perubahan tajam orde kedua di seluruh arah untuk menyoroti tepi potongan dan ujung tinta.', params: [{ key: 'threshold', label: 'Ambang Batas Laplacian', min: 0, max: 180, step: 5, val: 20 }] }
    ],
    noise: [
        { id: 'residual', name: 'Noise Residual', desc: 'Mengekstrak selisih antara citra dokumen asli dan hasil filter halus untuk memunculkan perbedaan pola tekstur tempelan.', params: [{ key: 'gain', label: 'Penguatan Visual (Gain)', min: 1, max: 15, step: 1, val: 6 }] }
    ]
};

const state = {
    activePage: 'dashboard',
    fileName: 'dokumen_uji_tempelan.png',
    originalData: null,
    processedData: null,
    activeMethodName: 'Asli (Belum Diproses)',
    zoom: 1.0,
    compareMode: false,
    compareSplit: 0.5,
    params: { inkThresh: 165, brightness: 15, contrast: 35, gamma: 1.35, radius: 1, threshold: 25, gain: 6 },
    history: []
};

const PAGE_TITLES = {
    dashboard: ['Ruang Kerja / Dasbor', 'Dasbor'],
    analysis: ['Ruang Kerja / Analisis Dokumen', 'Analisis Dokumen'],
    enhancement: ['Ruang Kerja / Kontras & Tinta', 'Kontras & Tinta'],
    edge: ['Ruang Kerja / Deteksi Tepi & Potongan', 'Deteksi Tepi & Potongan'],
    noise: ['Ruang Kerja / Residu & Kompresi', 'Residu & Kompresi'],
    histogram: ['Ruang Kerja / Histogram & CDF', 'Histogram & CDF'],
    history: ['Ruang Kerja / Riwayat Analisis', 'Riwayat Analisis'],
    settings: ['Ruang Kerja / Pengaturan', 'Pengaturan']
};

/* --- 5. KONTROL UI & NAVIGASI --- */
function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}

function navigateTo(pageId) {
    state.activePage = pageId;
    document.querySelectorAll('.page-view').forEach(el => el.classList.remove('active'));
    const targetSection = document.getElementById(`page-${pageId}`);
    if (targetSection) targetSection.classList.add('active');

    document.querySelectorAll('.nav-item').forEach(btn => btn.classList.toggle('active', btn.dataset.page === pageId));

    const [crumb, title] = PAGE_TITLES[pageId] || ['Ruang Kerja', 'PixelTrace'];
    document.getElementById('breadcrumbText').textContent = crumb;
    document.getElementById('topbarTitle').textContent = title;

    document.getElementById('sidebar').classList.remove('mobile-open');
    document.getElementById('sidebarBackdrop').classList.remove('show');
    syncSubpages();
}

function showToast(msg) {
    const box = document.getElementById('toastBox');
    document.getElementById('toastText').textContent = msg;
    box.classList.add('show');
    setTimeout(() => box.classList.remove('show'), 2800);
}

function putImageDataToCanvas(canvas, imgData) {
    if (!canvas || !imgData) return;
    canvas.width = imgData.width;
    canvas.height = imgData.height;
    canvas.getContext('2d').putImageData(imgData, 0, 0);
}

/* Menggambar kotak batas & badge persentase keyakinan sesuai gaya Expected Output */
function drawDetectionBoxesOnCanvas(canvas, baseImgData, findings) {
    if (!canvas || !baseImgData) return;
    putImageDataToCanvas(canvas, baseImgData);
    const ctx = canvas.getContext('2d');
    const lineW = Math.max(2, Math.round(baseImgData.width / 280));
    const fontSize = Math.max(11, Math.round(baseImgData.width / 52));

    findings.forEach((f, idx) => {
        const isSim = f.kind === 'similarity';
        const isHigh = f.confidence >= 80;
        const strokeColor = isSim ? '#22D3EE' : (isHigh ? '#EF4444' : '#FBBF24');
        const fillTint = isSim
            ? 'rgba(34, 211, 238, 0.10)'
            : (isHigh ? 'rgba(239, 68, 68, 0.10)' : 'rgba(251, 191, 36, 0.10)');

        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = lineW;
        ctx.strokeRect(f.x, f.y, f.w, f.h);
        ctx.fillStyle = fillTint;
        ctx.fillRect(f.x, f.y, f.w, f.h);

        // Pill label: "Area #1 (95%)"
        const label = `Area #${idx + 1} (${f.confidence}%)`;
        ctx.font = `700 ${fontSize}px Inter, sans-serif`;
        const textMetrics = ctx.measureText(label);
        const padX = 6;
        const pillW = textMetrics.width + padX * 2;
        const pillH = fontSize + 6;
        const pillX = Math.min(baseImgData.width - pillW - 2, Math.max(2, f.x));
        const pillY = f.y - pillH - 2 >= 2 ? f.y - pillH - 2 : f.y + 2;

        ctx.fillStyle = strokeColor;
        ctx.fillRect(pillX, pillY, pillW, pillH);

        ctx.fillStyle = isHigh && !isSim ? '#FFFFFF' : '#0B1120';
        ctx.fillText(label, pillX + padX, pillY + fontSize + 1);
        ctx.restore();
    });
}

function loadImageIntoWorkspace(imgData, fileName, thumbUrl) {
    state.originalData = imgData;
    state.fileName = fileName;
    state.activeMethodName = 'Deteksi Area Terindikasi';

    const findings = scanDocumentAnomalies(imgData);
    state.detectedFindings = findings;

    // Render hasil deteksi otomatis pada Processed Document & Panel Identifikasi
    const procCanvas = document.getElementById('procCanvas');
    drawDetectionBoxesOnCanvas(procCanvas, imgData, findings);
    state.processedData = procCanvas.getContext('2d').getImageData(0, 0, imgData.width, imgData.height);

    document.getElementById('activeSpecimenLabel').textContent = fileName;
    document.getElementById('origMetaInfo').textContent = `${imgData.width} × ${imgData.height} px`;
    document.getElementById('procMetaInfo').textContent = `Terdeteksi: ${findings.length} Area`;

    putImageDataToCanvas(document.getElementById('origCanvas'), imgData);
    renderIdentificationArea(findings);
    updateQuickStats();
    syncSubpages();

    if (thumbUrl && !state.history.some(h => h.file === fileName)) {
        state.history.unshift({
            thumb: thumbUrl,
            file: fileName,
            date: new Date().toISOString().slice(0, 10),
            timeLabel: 'Hari ini, Baru saja',
            method: 'Pemindaian Tempelan',
            status: findings.length > 0 ? 'Perlu Tinjauan' : 'Selesai',
            statusClass: findings.length > 0 ? 'badge-warn' : 'badge-success'
        });
        renderHistoryViews();
    }
}

function handleFileUpload(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
            const maxDim = 960;
            let w = img.width, h = img.height;
            if (w > maxDim || h > maxDim) {
                const ratio = Math.min(maxDim / w, maxDim / h);
                w = Math.round(w * ratio);
                h = Math.round(h * ratio);
            }
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            loadImageIntoWorkspace(ctx.getImageData(0, 0, w, h), file.name, c.toDataURL('image/png'));
            showToast(`Analisis "${file.name}" selesai (${state.detectedFindings.length} area terindikasi).`);
        };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
}

function populateMethodDropdown() {
    const cat = document.getElementById('categorySelect').value;
    const methodSelect = document.getElementById('methodSelect');
    const list = METHOD_CATALOG[cat] || [];
    methodSelect.innerHTML = list.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    updateMethodParametersUI();
}

function updateMethodParametersUI() {
    const cat = document.getElementById('categorySelect').value;
    const mId = document.getElementById('methodSelect').value;
    const meta = (METHOD_CATALOG[cat] || []).find(m => m.id === mId);
    if (!meta) return;

    document.getElementById('methodDescription').textContent = meta.desc;
    const container = document.getElementById('dynamicSlidersContainer');
    container.innerHTML = '';

    meta.params.forEach(p => {
        const curVal = state.params[p.key] ?? p.val;
        const block = document.createElement('div');
        block.className = 'slider-block';
        block.innerHTML = `
      <div class="slider-header"><span>${p.label}</span><span class="slider-val" id="val-${p.key}">${curVal}</span></div>
      <input type="range" id="slider-${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${curVal}" />
    `;
        container.appendChild(block);
        block.querySelector('input').addEventListener('input', (e) => {
            state.params[p.key] = parseFloat(e.target.value);
            document.getElementById(`val-${p.key}`).textContent = state.params[p.key];
        });
    });
}

function applySelectedMethod() {
    if (!state.originalData) return;
    const cat = document.getElementById('categorySelect').value;
    const mId = document.getElementById('methodSelect').value;
    const meta = (METHOD_CATALOG[cat] || []).find(m => m.id === mId);
    let result = state.originalData;

    switch (mId) {
        case 'ink_isolate': result = isolateInkAndPaper(state.originalData, state.params.inkThresh); break;
        case 'invert': result = invert(state.originalData); break;
        case 'brightness': result = adjustBrightnessContrast(state.originalData, state.params.brightness, 0); break;
        case 'contrast': result = adjustBrightnessContrast(state.originalData, 0, state.params.contrast); break;
        case 'histeq': result = histogramEqualization(state.originalData); break;
        case 'gamma': result = gammaCorrection(state.originalData, state.params.gamma); break;
        case 'mean': result = meanFilter(state.originalData, state.params.radius); break;
        case 'median': result = medianFilter(state.originalData); break;
        case 'sobel': result = detectEdges(state.originalData, 'sobel', state.params.threshold); break;
        case 'prewitt': result = detectEdges(state.originalData, 'prewitt', state.params.threshold); break;
        case 'laplacian': result = detectEdges(state.originalData, 'laplacian', state.params.threshold); break;
        case 'residual': result = computeResidual(state.originalData, state.params.gain).residualImg; break;
    }

    state.processedData = result;
    state.activeMethodName = meta ? meta.name : mId;
    document.getElementById('procMetaInfo').textContent = `Metode: ${state.activeMethodName}`;
    putImageDataToCanvas(document.getElementById('procCanvas'), result);
    if (state.compareMode) renderCompareCanvas();
    updateQuickStats();
    syncSubpages();
    showToast(`Metode "${state.activeMethodName}" diterapkan.`);
}

function renderCompareCanvas() {
    const canvas = document.getElementById('compareCanvas');
    if (!canvas || !state.originalData || !state.processedData) return;
    const w = state.originalData.width, h = state.originalData.height;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');

    const tmpOrig = document.createElement('canvas'); tmpOrig.width = w; tmpOrig.height = h;
    tmpOrig.getContext('2d').putImageData(state.originalData, 0, 0);
    const tmpProc = document.createElement('canvas'); tmpProc.width = w; tmpProc.height = h;
    tmpProc.getContext('2d').putImageData(state.processedData, 0, 0);

    const splitX = Math.round(w * state.compareSplit);
    ctx.drawImage(tmpProc, 0, 0);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, splitX, h); ctx.clip();
    ctx.drawImage(tmpOrig, 0, 0);
    ctx.restore();
}

function renderIdentificationArea(precomputedFindings) {
    const canvas = document.getElementById('idOverlayCanvas');
    if (!canvas || !state.originalData) return;
    const findings = precomputedFindings || state.detectedFindings || scanDocumentAnomalies(state.originalData);
    drawDetectionBoxesOnCanvas(canvas, state.originalData, findings);

    document.getElementById('forensicStatusBadge').innerHTML =
        `<i data-lucide="alert-triangle" style="width:12px;height:12px;"></i> Indikasi Area Tempelan (${findings.length} Zona)`;
    document.getElementById('forensicFindingsList').innerHTML = findings.length === 0
        ? `<li class="finding-item"><div style="color:var(--text-secondary);">Tidak ditemukan anomali signifikan di atas ambang batas.</div></li>`
        : findings.map((f, i) => {
            const isSim = f.kind === 'similarity';
            const isHigh = f.confidence >= 80;
            const colorVar = isSim ? 'var(--cyan)' : (isHigh ? 'var(--danger)' : 'var(--warning)');
            const badgeCls = isSim ? 'badge-cyan' : (isHigh ? 'badge-danger' : 'badge-warn');
            return `
        <li class="finding-item">
          <div class="finding-top">
            <span style="color:${colorVar};">Area #${i + 1} (${f.confidence}%) — ${isSim ? 'Duplikasi / Kemiripan Pola' : 'Potensi Tempelan'}</span>
            <span class="badge ${badgeCls}">Keyakinan: ${f.confidence}%</span>
          </div>
          <div style="color:var(--text-secondary);">Koordinat: (${f.x}, ${f.y}) • Ukuran: ${f.w}×${f.h} px</div>
          <div style="color:var(--text-muted);margin-top:2px;">${f.type}</div>
        </li>
      `;
        }).join('');
    refreshIcons();
}

function updateQuickStats() {
    const target = state.processedData || state.originalData;
    if (!target) return;
    const h = computeHistogramData(target);
    const n = computeResidual(target, 6);
    document.getElementById('quickMeanVal').textContent = h.mean;
    document.getElementById('quickNoiseVal').textContent = n.variance;
}

function syncSubpages() {
    if (!state.originalData) return;
    const target = state.processedData || state.originalData;

    putImageDataToCanvas(document.getElementById('enhOrigCanvas'), state.originalData);
    putImageDataToCanvas(document.getElementById('enhProcCanvas'), target);
    const origH = computeHistogramData(state.originalData);
    const procH = computeHistogramData(target);
    drawSeriesChart(document.getElementById('enhHistCanvas'), [
        { data: origH.gray, color: 'rgba(148,163,184,0.65)' },
        { data: procH.gray, color: '#22D3EE', fill: 'rgba(34,211,238,0.14)' }
    ]);
    document.getElementById('enhDynamicRange').textContent = `${procH.min} — ${procH.max}`;
    document.getElementById('enhRmsContrast').textContent = procH.std;

    putImageDataToCanvas(document.getElementById('edgeOrigCanvas'), state.originalData);
    updateEdgeSubpage();

    updateNoiseSubpage();

    document.getElementById('histTotalPx').textContent = procH.total.toLocaleString('id-ID');
    document.getElementById('histMinVal').textContent = procH.min;
    document.getElementById('histMaxVal').textContent = procH.max;
    document.getElementById('histMeanVal').textContent = procH.mean;
    document.getElementById('histDistLabel').textContent = procH.distLabel;

    drawSeriesChart(document.getElementById('rgbHistCanvas'), [
        { data: procH.r, color: '#F87171' },
        { data: procH.g, color: '#34D399' },
        { data: procH.b, color: '#3B82F6' }
    ]);
    drawSeriesChart(document.getElementById('grayHistCanvas'), [
        { data: procH.gray, color: '#22D3EE', fill: 'rgba(34,211,238,0.16)' }
    ]);
    drawSeriesChart(document.getElementById('cdfHistCanvas'), [
        { data: procH.cdf, color: '#2DD4BF', fill: 'rgba(45,212,191,0.12)' }
    ], true);
}

function updateEdgeSubpage() {
    if (!state.originalData) return;
    const op = document.getElementById('subEdgeSelect').value;
    const th = parseInt(document.getElementById('subEdgeThreshSlider').value, 10);
    document.getElementById('subEdgeThreshVal').textContent = th;
    const res = detectEdges(state.originalData, op, th);
    putImageDataToCanvas(document.getElementById('edgeProcCanvas'), res);
    const st = computeEdgeStats(res);
    document.getElementById('edgeSharpnessVal').textContent = st.sharpness;
    document.getElementById('edgeDensityVal').textContent = st.density;
    document.getElementById('edgeMethodBadge').textContent = op.toUpperCase();
}

function updateNoiseSubpage() {
    if (!state.originalData) return;
    const mode = document.getElementById('subNoiseSelect').value;
    const gain = parseInt(document.getElementById('subNoiseGainSlider').value, 10);
    document.getElementById('subNoiseGainVal').textContent = gain + '×';

    const filtered = mode === 'median' ? medianFilter(state.originalData) : meanFilter(state.originalData, 1);
    const res = computeResidual(state.originalData, gain);

    putImageDataToCanvas(document.getElementById('noiseFilteredCanvas'), filtered);
    putImageDataToCanvas(document.getElementById('noiseResidualCanvas'), res.residualImg);
    document.getElementById('noiseFilterLabel').textContent = mode === 'median' ? 'Median Filter 3×3' : 'Mean Filter 3×3';
    document.getElementById('noiseVarVal').textContent = res.variance;
    document.getElementById('noiseSnrVal').textContent = res.snr;

    const matrixEl = document.getElementById('noiseKernelMatrix');
    matrixEl.innerHTML = Array(9).fill(mode === 'median' ? '<div class="kernel-cell">MED</div>' : '<div class="kernel-cell">1/9</div>').join('');
}

function renderHistoryViews() {
    const dashList = document.getElementById('dashboardRecentList');
    if (dashList) {
        dashList.innerHTML = state.history.slice(0, 3).map((item, i) => `
      <div class="recent-row">
        <div class="recent-thumb-wrap">
          <img src="${item.thumb}" alt="thumb" />
          <span class="recent-idx">0${i + 1}</span>
        </div>
        <div>
          <div class="recent-file-name">${item.file}</div>
          <div class="recent-file-time">${item.timeLabel || item.date}</div>
        </div>
        <div class="recent-method">${item.method}</div>
        <div><span class="badge ${item.statusClass}">${item.status === 'Perlu Tinjauan' ? '&#9888; Tinjau' : '&#10003; Selesai'}</span></div>
        <div><button class="btn btn-secondary btn-sm" data-goto="analysis">Lihat detail</button></div>
      </div>
    `).join('');
    }

    const query = (document.getElementById('historySearchInput')?.value || '').toLowerCase();
    const methodFilter = document.getElementById('historyMethodFilter')?.value || 'all';
    const dateFilter = document.getElementById('historyDateFilter')?.value || '';

    const filtered = state.history.filter(item => {
        const matchName = item.file.toLowerCase().includes(query);
        const matchMethod = methodFilter === 'all' || item.method.toLowerCase().includes(methodFilter.toLowerCase());
        const matchDate = !dateFilter || item.date === dateFilter;
        return matchName && matchMethod && matchDate;
    });

    const histTbody = document.getElementById('historyTableBody');
    if (histTbody) {
        histTbody.innerHTML = filtered.map(item => `
      <tr>
        <td><img src="${item.thumb}" class="thumb-img" alt="thumb" /></td>
        <td><strong>${item.file}</strong></td>
        <td>${item.date}</td>
        <td>${item.method}</td>
        <td><span class="badge ${item.statusClass}">${item.status}</span></td>
        <td><button class="btn btn-secondary btn-sm" data-goto="analysis">Lihat Detail</button></td>
      </tr>
    `).join('');
    }
    document.getElementById('kpiTotalImages').textContent = (1283 + state.history.length).toLocaleString('id-ID');
}

function openExportModal() {
    const target = state.processedData || state.originalData;
    if (!target) return;
    putImageDataToCanvas(document.getElementById('exportPreviewCanvas'), target);
    document.getElementById('expFileName').textContent = state.fileName;
    document.getElementById('expMethodName').textContent = state.activeMethodName;
    document.getElementById('expResolution').textContent = `${target.width} × ${target.height} px`;
    document.getElementById('exportModal').classList.add('open');
}

/* --- 6. INISIALISASI EVENT LISTENER --- */
document.addEventListener('DOMContentLoaded', () => {
    refreshIcons();

    const specimen = generateDocumentSpecimen();
    state.history = [
        { thumb: specimen.dataUrl, file: 'surat_tugas_04.png', date: '2026-12-05', timeLabel: 'Hari ini, 10:42', method: 'Tempel / Residu', status: 'Perlu Tinjauan', statusClass: 'badge-warn' },
        { thumb: specimen.dataUrl, file: 'kuitansi_meterai_118.jpg', date: '2026-12-04', timeLabel: 'Kemarin, 16:18', method: 'Deteksi Tepi', status: 'Selesai', statusClass: 'badge-success' },
        { thumb: specimen.dataUrl, file: 'dokumen_lampiran.jpeg', date: '2026-12-03', timeLabel: '24 Mei, 09:05', method: 'Kontras & Tinta', status: 'Selesai', statusClass: 'badge-success' }
    ];
    loadImageIntoWorkspace(specimen.imageData, 'dokumen_uji_tempelan.png', null);
    renderHistoryViews();

    document.body.addEventListener('click', (e) => {
        const navBtn = e.target.closest('[data-page]');
        if (navBtn) navigateTo(navBtn.dataset.page);
        const gotoBtn = e.target.closest('[data-goto]');
        if (gotoBtn) navigateTo(gotoBtn.dataset.goto);
    });

    document.getElementById('collapseSidebarBtn').addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('collapsed');
    });
    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
        document.getElementById('sidebar').classList.add('mobile-open');
        document.getElementById('sidebarBackdrop').classList.add('show');
    });
    document.getElementById('sidebarBackdrop').addEventListener('click', () => {
        document.getElementById('sidebar').classList.remove('mobile-open');
        document.getElementById('sidebarBackdrop').classList.remove('show');
    });

    const dropzone = document.getElementById('uploadDropzone');
    const fileInput = document.getElementById('imageFileInput');
    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => handleFileUpload(e.target.files[0]));
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
        e.preventDefault(); dropzone.classList.remove('dragover');
        handleFileUpload(e.dataTransfer.files[0]);
    });

    populateMethodDropdown();
    document.getElementById('categorySelect').addEventListener('change', populateMethodDropdown);
    document.getElementById('methodSelect').addEventListener('change', updateMethodParametersUI);
    document.getElementById('applyMethodBtn').addEventListener('click', applySelectedMethod);

    const resetFn = () => {
        if (!state.originalData) return;
        const findings = state.detectedFindings || scanDocumentAnomalies(state.originalData);
        const procCanvas = document.getElementById('procCanvas');
        drawDetectionBoxesOnCanvas(procCanvas, state.originalData, findings);
        state.processedData = procCanvas.getContext('2d').getImageData(0, 0, state.originalData.width, state.originalData.height);
        state.activeMethodName = 'Deteksi Area Terindikasi';
        document.getElementById('procMetaInfo').textContent = `Terdeteksi: ${findings.length} Area`;
        if (state.compareMode) renderCompareCanvas();
        updateQuickStats(); syncSubpages();
        showToast('Tampilan dikembalikan ke peta deteksi area terindikasi.');
    };
    document.getElementById('resetMethodBtn').addEventListener('click', resetFn);
    document.getElementById('resetMainBtn').addEventListener('click', resetFn);

    const applyZoom = () => {
        document.getElementById('zoomReadout').textContent = Math.round(state.zoom * 100) + '%';
        ['origCanvas', 'procCanvas'].forEach(id => {
            document.getElementById(id).style.transform = `scale(${state.zoom})`;
        });
    };
    document.getElementById('zoomInBtn').addEventListener('click', () => { state.zoom = Math.min(2.5, state.zoom + 0.25); applyZoom(); });
    document.getElementById('zoomOutBtn').addEventListener('click', () => { state.zoom = Math.max(0.5, state.zoom - 0.25); applyZoom(); });
    document.getElementById('fitScreenBtn').addEventListener('click', () => { state.zoom = 1.0; applyZoom(); });

    document.getElementById('toggleCompareBtn').addEventListener('click', () => {
        state.compareMode = !state.compareMode;
        document.getElementById('dualCanvasContainer').style.display = state.compareMode ? 'none' : 'grid';
        document.getElementById('compareContainer').style.display = state.compareMode ? 'block' : 'none';
        if (state.compareMode) renderCompareCanvas();
    });

    const compareStage = document.getElementById('compareStage');
    let dragging = false;
    compareStage.addEventListener('pointerdown', () => dragging = true);
    window.addEventListener('pointerup', () => dragging = false);
    compareStage.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const rect = compareStage.getBoundingClientRect();
        state.compareSplit = Math.min(0.96, Math.max(0.04, (e.clientX - rect.left) / rect.width));
        document.getElementById('compareDivider').style.left = (state.compareSplit * 100) + '%';
        renderCompareCanvas();
    });

    document.getElementById('applyHistEqSubBtn').addEventListener('click', () => {
        state.processedData = histogramEqualization(state.originalData);
        state.activeMethodName = 'Ekualisasi Histogram';
        putImageDataToCanvas(document.getElementById('procCanvas'), state.processedData);
        syncSubpages();
        showToast('Ekualisasi Histogram berhasil diterapkan.');
    });

    const liveEnhUpdate = () => {
        const g = parseFloat(document.getElementById('subGammaSlider').value);
        const b = parseInt(document.getElementById('subBrightSlider').value, 10);
        const c = parseInt(document.getElementById('subContrastSlider').value, 10);
        document.getElementById('subGammaVal').textContent = g.toFixed(2);
        document.getElementById('subBrightVal').textContent = b;
        document.getElementById('subContrastVal').textContent = c;

        let res = gammaCorrection(state.originalData, g);
        res = adjustBrightnessContrast(res, b, c);
        state.processedData = res;
        state.activeMethodName = `Gamma (${g.toFixed(2)}) + B/C`;
        putImageDataToCanvas(document.getElementById('procCanvas'), res);
        syncSubpages();
    };
    ['subGammaSlider', 'subBrightSlider', 'subContrastSlider'].forEach(id => {
        document.getElementById(id).addEventListener('input', liveEnhUpdate);
    });
    document.getElementById('resetEnhSubBtn').addEventListener('click', () => {
        document.getElementById('subGammaSlider').value = 1.0;
        document.getElementById('subBrightSlider').value = 0;
        document.getElementById('subContrastSlider').value = 0;
        liveEnhUpdate();
    });

    document.getElementById('subEdgeSelect').addEventListener('change', updateEdgeSubpage);
    document.getElementById('subEdgeThreshSlider').addEventListener('input', updateEdgeSubpage);

    document.getElementById('subNoiseSelect').addEventListener('change', updateNoiseSubpage);
    document.getElementById('subNoiseGainSlider').addEventListener('input', updateNoiseSubpage);

    ['historySearchInput', 'historyMethodFilter', 'historyDateFilter'].forEach(id => {
        document.getElementById(id).addEventListener('input', renderHistoryViews);
    });

    document.getElementById('openExportModalBtn').addEventListener('click', openExportModal);
    document.getElementById('settingsOpenExportBtn').addEventListener('click', openExportModal);
    document.getElementById('closeExportModalBtn').addEventListener('click', () => document.getElementById('exportModal').classList.remove('open'));
    document.getElementById('modalBackToAnalysisBtn').addEventListener('click', () => {
        document.getElementById('exportModal').classList.remove('open');
        navigateTo('analysis');
    });

    document.getElementById('downloadPngBtn').addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = `pixeltrace_dokumen_${state.fileName.replace(/\.[^.]+$/, '')}.png`;
        link.href = document.getElementById('exportPreviewCanvas').toDataURL('image/png');
        link.click();
        showToast('Citra hasil analisis dokumen berhasil diunduh.');
    });

    document.getElementById('downloadJsonReportBtn').addEventListener('click', () => {
        const stats = computeHistogramData(state.processedData || state.originalData);
        const anomalies = state.detectedFindings || scanDocumentAnomalies(state.originalData);
        const report = {
            aplikasi: 'PixelTrace — Forensik Dokumen Digital',
            berkas: state.fileName,
            metode: state.activeMethodName,
            waktuAnalisis: new Date().toISOString(),
            statistikPiksel: { resolusi: `${state.originalData.width}x${state.originalData.height}`, rataRataIntensitas: stats.mean, distribusi: stats.distLabel },
            zonaTerdeteksi: anomalies,
            catatanForensik: 'Hasil menunjukkan indikasi potensi tempelan/inkonsistensi berdasarkan karakteristik citra digital.'
        };
        const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.download = `laporan_dokumen_pixeltrace_${Date.now()}.json`;
        link.href = URL.createObjectURL(blob);
        link.click();
        showToast('Laporan forensik dokumen JSON berhasil diekspor.');
    });

    document.getElementById('notifBtn').addEventListener('click', () => showToast('Modul forensik dokumen siap mendeteksi indikasi tempelan.'));
});
