(() => {
  "use strict";

  const MAX_PROCESS_DIMENSION = 960;

  const SENSITIVITY_CONFIG = {
    low: {
      label: "Rendah",
      docScoreThreshold: 3.1,
      docMinDeltaE: 11.5,
      docMinBorderStep: 7.5,
      docMinWidthPx: 28,
      docMinHeightPx: 18,
      docMaxAreaRatio: 0.3,
      docMinSolidity: 0.36
    },
    medium: {
      label: "Sedang",
      docScoreThreshold: 2.35,
      docMinDeltaE: 8.5,
      docMinBorderStep: 5.5,
      docMinWidthPx: 24,
      docMinHeightPx: 16,
      docMaxAreaRatio: 0.35,
      docMinSolidity: 0.32
    },
    high: {
      label: "Tinggi",
      docScoreThreshold: 1.8,
      docMinDeltaE: 6.2,
      docMinBorderStep: 4.0,
      docMinWidthPx: 18,
      docMinHeightPx: 14,
      docMaxAreaRatio: 0.4,
      docMinSolidity: 0.28
    }
  };

  function clampByte(val) {
    return val < 0 ? 0 : val > 255 ? 255 : val;
  }

  function getPercentile(arr, p) {
    if (!arr || arr.length === 0) return NaN;
    const sorted = Array.from(arr).sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
    return sorted[idx];
  }

  function computeRobustStats(values, minFloorSigma) {
    const valid = [];
    for (let i = 0; i < values.length; i++) {
      if (Number.isFinite(values[i])) valid.push(values[i]);
    }
    if (valid.length === 0) return { median: 0, sigma: minFloorSigma };

    valid.sort((a, b) => a - b);
    const len = valid.length;
    const median =
      len % 2 === 1
        ? valid[Math.floor(len / 2)]
        : (valid[len / 2 - 1] + valid[len / 2]) / 2;

    const absDevs = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      absDevs[i] = Math.abs(valid[i] - median);
    }
    absDevs.sort();

    const rawMad =
      len % 2 === 1
        ? absDevs[Math.floor(len / 2)]
        : (absDevs[len / 2 - 1] + absDevs[len / 2]) / 2;

    const sigma = Math.max(minFloorSigma, rawMad * 1.4826);
    return { median, sigma };
  }

  // Eliminasi Gauss 6x6 untuk Fitting Permukaan Kertas 2D (Fitur Berkas)
  function solveLinearSystem(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);

    for (let col = 0; col < n; col++) {
      let maxRow = col;
      let maxVal = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        const v = Math.abs(M[r][col]);
        if (v > maxVal) {
          maxVal = v;
          maxRow = r;
        }
      }
      if (maxRow !== col) {
        const tmp = M[col];
        M[col] = M[maxRow];
        M[maxRow] = tmp;
      }

      const pivot = M[col][col];
      if (Math.abs(pivot) < 1e-10) continue;

      for (let r = col + 1; r < n; r++) {
        const factor = M[r][col] / pivot;
        for (let c = col; c <= n; c++) {
          M[r][c] -= factor * M[col][c];
        }
      }
    }

    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let sum = M[r][n];
      for (let c = r + 1; c < n; c++) {
        sum -= M[r][c] * x[c];
      }
      x[r] = Math.abs(M[r][r]) > 1e-10 ? sum / M[r][r] : 0;
    }
    return x;
  }

  function evalQuad(coef, u, v) {
    return (
      coef[0] +
      coef[1] * u +
      coef[2] * v +
      coef[3] * u * u +
      coef[4] * u * v +
      coef[5] * v * v
    );
  }

  function fitRobustQuadraticRGB(samples) {
    const count = samples.length;
    if (count < 12) return null;

    const weights = new Float64Array(count).fill(1);
    let coefR = new Float64Array(6);
    let coefG = new Float64Array(6);
    let coefB = new Float64Array(6);

    for (let iter = 0; iter < 4; iter++) {
      const ata = Array.from({ length: 6 }, () => new Float64Array(6));
      const atbR = new Float64Array(6);
      const atbG = new Float64Array(6);
      const atbB = new Float64Array(6);

      for (let i = 0; i < count; i++) {
        const s = samples[i];
        const w = weights[i];
        const basis = [1, s.u, s.v, s.u * s.u, s.u * s.v, s.v * s.v];

        for (let r = 0; r < 6; r++) {
          const wr = w * basis[r];
          atbR[r] += wr * s.r;
          atbG[r] += wr * s.g;
          atbB[r] += wr * s.b;
          for (let c = r; c < 6; c++) {
            ata[r][c] += wr * basis[c];
          }
        }
      }

      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < r; c++) {
          ata[r][c] = ata[c][r];
        }
        ata[r][r] += 1e-4;
      }

      coefR = solveLinearSystem(ata, atbR);
      coefG = solveLinearSystem(ata, atbG);
      coefB = solveLinearSystem(ata, atbB);

      const errs = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const s = samples[i];
        const dr = s.r - evalQuad(coefR, s.u, s.v);
        const dg = s.g - evalQuad(coefG, s.u, s.v);
        const db = s.b - evalQuad(coefB, s.u, s.v);
        errs[i] = Math.sqrt(dr * dr + dg * dg + db * db);
      }

      const scale = Math.max(2.2, getPercentile(errs, 0.5) * 1.4826);
      for (let i = 0; i < count; i++) {
        const ratio = errs[i] / (2.5 * scale);
        weights[i] = 1 / (1 + ratio * ratio * ratio * ratio);
      }
    }

    return { coefR, coefG, coefB };
  }

  function recompressToImageData(sourceCanvas, quality) {
    return new Promise((resolve, reject) => {
      const width = sourceCanvas.width;
      const height = sourceCanvas.height;
      const url = sourceCanvas.toDataURL("image/jpeg", quality);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = width;
        c.height = height;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(ctx.getImageData(0, 0, width, height).data);
      };
      img.onerror = () => reject(new Error("Gagal melakukan kompresi ulang ELA"));
      img.src = url;
    });
  }

  // Tahap 1: Multi-Quality Luminance ELA (Q90 & Q75)
  async function computeMultiELA(sourceCanvas) {
    const width = sourceCanvas.width;
    const height = sourceCanvas.height;
    const srcCtx = sourceCanvas.getContext("2d");
    const origData = srcCtx.getImageData(0, 0, width, height).data;

    const [comp90, comp75] = await Promise.all([
      recompressToImageData(sourceCanvas, 0.9),
      recompressToImageData(sourceCanvas, 0.75)
    ]);

    const totalPixels = width * height;
    const gray = new Float32Array(totalPixels);
    const sat = new Float32Array(totalPixels);
    const yEla90 = new Float32Array(totalPixels);
    const yEla75 = new Float32Array(totalPixels);
    const visEla = new Float32Array(totalPixels);

    for (let i = 0, p = 0; i < origData.length; i += 4, p++) {
      const r1 = origData[i];
      const g1 = origData[i + 1];
      const b1 = origData[i + 2];
      const y1 = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;

      const y90 = 0.299 * comp90[i] + 0.587 * comp90[i + 1] + 0.114 * comp90[i + 2];
      const y75 = 0.299 * comp75[i] + 0.587 * comp75[i + 1] + 0.114 * comp75[i + 2];

      gray[p] = y1;
      sat[p] = Math.max(r1, g1, b1) - Math.min(r1, g1, b1);

      const d90 = Math.abs(y1 - y90);
      const d75 = Math.abs(y1 - y75);
      yEla90[p] = d90;
      yEla75[p] = d75;
      visEla[p] = 0.65 * d90 + 0.35 * d75;
    }

    const sortedVis = Float32Array.from(visEla).sort();
    const p98 = Math.max(1.8, sortedVis[Math.floor(totalPixels * 0.985)]);
    const autoGain = Math.min(58, 235 / p98);

    const diffImageData = new ImageData(width, height);
    const out = diffImageData.data;

    for (let p = 0; p < totalPixels; p++) {
      const idx = p * 4;
      const v = clampByte(visEla[p] * autoGain);
      out[idx] = clampByte(v * 1.2);
      out[idx + 1] = clampByte(v > 80 ? (v - 60) * 1.1 : v * 0.35);
      out[idx + 2] = clampByte(v < 110 ? 25 + v * 0.7 : Math.max(0, 220 - v));
      out[idx + 3] = 255;
    }

    return {
      imageData: diffImageData,
      origData,
      gray,
      sat,
      yEla90,
      yEla75
    };
  }

  // Tahap 2: Deteksi Tepi Sobel + Derau Immerkaer Luminansi
  function computeSobelAndNoise(width, height, gray) {
    const totalPixels = width * height;
    const edgeMag = new Float32Array(totalPixels);
    const noiseMap = new Float32Array(totalPixels);
    const edgeImageData = new ImageData(width, height);
    const out = edgeImageData.data;

    for (let y = 1; y < height - 1; y++) {
      const rowPrev = (y - 1) * width;
      const rowCur = y * width;
      const rowNext = (y + 1) * width;

      for (let x = 1; x < width - 1; x++) {
        const idx = rowCur + x;

        const tl = gray[rowPrev + x - 1];
        const tc = gray[rowPrev + x];
        const tr = gray[rowPrev + x + 1];
        const ml = gray[rowCur + x - 1];
        const mc = gray[idx];
        const mr = gray[rowCur + x + 1];
        const bl = gray[rowNext + x - 1];
        const bc = gray[rowNext + x];
        const br = gray[rowNext + x + 1];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 0.45);
        edgeMag[idx] = mag;

        noiseMap[idx] =
          Math.abs(tl - 2 * tc + tr - 2 * ml + 4 * mc - 2 * mr + bl - 2 * bc + br) / 6;

        const p4 = idx * 4;
        out[p4] = clampByte(mag * 0.25);
        out[p4 + 1] = clampByte(mag * 0.88);
        out[p4 + 2] = clampByte(mag);
        out[p4 + 3] = 255;
      }
    }

    const isEdgeMask = new Uint8Array(totalPixels);
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        if (edgeMag[y * width + x] > 18) {
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              isEdgeMask[(y + dy) * width + (x + dx)] = 1;
            }
          }
        }
      }
    }

    return {
      imageData: edgeImageData,
      edgeMag,
      noiseMap,
      isEdgeMask
    };
  }

  // Masker Lembar Dokumen (Mengabaikan Meja / Bingkai Luar Kertas)
  function buildDocumentSheetMask(gridW, gridH, cellPaperRatio) {
    const numCells = gridW * gridH;
    const rawMask = new Uint8Array(numCells);
    for (let i = 0; i < numCells; i++) {
      if (cellPaperRatio[i] >= 0.2) rawMask[i] = 1;
    }

    const visited = new Uint8Array(numCells);
    let bestComp = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const sIdx = gy * gridW + gx;
        if (rawMask[sIdx] === 1 && visited[sIdx] === 0) {
          const queue = [[gx, gy]];
          const comp = [sIdx];
          visited[sIdx] = 1;
          while (queue.length > 0) {
            const [cx, cy] = queue.shift();
            for (let d = 0; d < 4; d++) {
              const nx = cx + dirs[d][0];
              const ny = cy + dirs[d][1];
              if (nx >= 0 && nx < gridW && ny >= 0 && ny < gridH) {
                const nIdx = ny * gridW + nx;
                if (rawMask[nIdx] === 1 && visited[nIdx] === 0) {
                  visited[nIdx] = 1;
                  queue.push([nx, ny]);
                  comp.push(nIdx);
                }
              }
            }
          }
          if (comp.length > bestComp.length) bestComp = comp;
        }
      }
    }

    const sheetMask = new Uint8Array(numCells);
    for (let i = 0; i < bestComp.length; i++) sheetMask[bestComp[i]] = 1;

    const outside = new Uint8Array(numCells);
    const outQ = [];
    for (let gx = 0; gx < gridW; gx++) {
      const top = gx;
      const bot = (gridH - 1) * gridW + gx;
      if (sheetMask[top] === 0 && outside[top] === 0) {
        outside[top] = 1;
        outQ.push([gx, 0]);
      }
      if (sheetMask[bot] === 0 && outside[bot] === 0) {
        outside[bot] = 1;
        outQ.push([gx, gridH - 1]);
      }
    }
    for (let gy = 0; gy < gridH; gy++) {
      const left = gy * gridW;
      const right = gy * gridW + (gridW - 1);
      if (sheetMask[left] === 0 && outside[left] === 0) {
        outside[left] = 1;
        outQ.push([0, gy]);
      }
      if (sheetMask[right] === 0 && outside[right] === 0) {
        outside[right] = 1;
        outQ.push([gridW - 1, gy]);
      }
    }

    while (outQ.length > 0) {
      const [cx, cy] = outQ.shift();
      for (let d = 0; d < 4; d++) {
        const nx = cx + dirs[d][0];
        const ny = cy + dirs[d][1];
        if (nx >= 0 && nx < gridW && ny >= 0 && ny < gridH) {
          const nIdx = ny * gridW + nx;
          if (sheetMask[nIdx] === 0 && outside[nIdx] === 0) {
            outside[nIdx] = 1;
            outQ.push([nx, ny]);
          }
        }
      }
    }

    const filled = new Uint8Array(numCells);
    for (let i = 0; i < numCells; i++) {
      filled[i] = outside[i] === 0 ? 1 : 0;
    }

    const eroded = new Uint8Array(numCells);
    const margin = 2;
    for (let gy = margin; gy < gridH - margin; gy++) {
      for (let gx = margin; gx < gridW - margin; gx++) {
        let allInside = true;
        for (let dy = -margin; dy <= margin && allInside; dy++) {
          for (let dx = -margin; dx <= margin; dx++) {
            if (filled[(gy + dy) * gridW + (gx + dx)] === 0) {
              allInside = false;
              break;
            }
          }
        }
        if (allInside) eroded[gy * gridW + gx] = 1;
      }
    }

    return eroded;
  }

  function analyzeDocument(width, height, elaRes, sobelRes, config) {
    const { origData, gray, sat, yEla90 } = elaRes;
    const { edgeMag, noiseMap, isEdgeMask } = sobelRes;
    const totalPixels = width * height;

    const paperGrays = [];
    for (let p = 0; p < totalPixels; p += 2) {
      if (gray[p] > 125 && sat[p] < 75) paperGrays.push(gray[p]);
    }
    const paperMedY = paperGrays.length > 0 ? getPercentile(paperGrays, 0.5) : 185;

    const cellSize = 8;
    const gridW = Math.ceil(width / cellSize);
    const gridH = Math.ceil(height / cellSize);
    const numCells = gridW * gridH;

    const cellBgR = new Float32Array(numCells).fill(NaN);
    const cellBgG = new Float32Array(numCells).fill(NaN);
    const cellBgB = new Float32Array(numCells).fill(NaN);
    const cellSurfNoise = new Float32Array(numCells).fill(NaN);
    const cellSurfEla = new Float32Array(numCells).fill(NaN);
    const cellPaperRatio = new Float32Array(numCells);

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const cIdx = gy * gridW + gx;
        const y0 = Math.max(0, gy * cellSize - 2);
        const y1 = Math.min(height, (gy + 1) * cellSize + 2);
        const x0 = Math.max(0, gx * cellSize - 2);
        const x1 = Math.min(width, (gx + 1) * cellSize + 2);

        const winNeutralY = [];
        const winCandidates = [];
        const smoothNoises = [];
        const smoothElas = [];
        let paperLikeCount = 0;
        let totalWinPx = 0;

        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = y * width + x;
            totalWinPx++;

            const isPaperTone = gray[p] > paperMedY - 68 && sat[p] < 75;
            if (isPaperTone) {
              paperLikeCount++;
              if (isEdgeMask[p] === 0) {
                winNeutralY.push(gray[p]);
                winCandidates.push(p);
                smoothNoises.push(noiseMap[p]);
                smoothElas.push(yEla90[p]);
              }
            }
          }
        }

        cellPaperRatio[cIdx] = totalWinPx > 0 ? paperLikeCount / totalWinPx : 0;

        if (winCandidates.length < 10 && paperLikeCount >= 12) {
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const p = y * width + x;
              if (gray[p] > paperMedY - 68 && sat[p] < 75 && edgeMag[p] < 28) {
                winNeutralY.push(gray[p]);
                winCandidates.push(p);
              }
            }
          }
        }

        if (winCandidates.length >= 10) {
          const localTopY = getPercentile(winNeutralY, 0.9);
          const pureR = [];
          const pureG = [];
          const pureB = [];

          for (let k = 0; k < winCandidates.length; k++) {
            const p = winCandidates[k];
            if (gray[p] >= localTopY - 22) {
              const p4 = p * 4;
              pureR.push(origData[p4]);
              pureG.push(origData[p4 + 1]);
              pureB.push(origData[p4 + 2]);
            }
          }

          if (pureR.length >= 6) {
            cellBgR[cIdx] = getPercentile(pureR, 0.5);
            cellBgG[cIdx] = getPercentile(pureG, 0.5);
            cellBgB[cIdx] = getPercentile(pureB, 0.5);
          }
        }

        if (smoothNoises.length >= 8) {
          cellSurfNoise[cIdx] = getPercentile(smoothNoises, 0.5);
          let sumE = 0;
          for (let k = 0; k < smoothElas.length; k++) sumE += smoothElas[k];
          cellSurfEla[cIdx] = sumE / smoothElas.length;
        }
      }
    }

    const sheetMask = buildDocumentSheetMask(gridW, gridH, cellPaperRatio);
    const surfaceSamples = [];
    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const cIdx = gy * gridW + gx;
        if (sheetMask[cIdx] === 1 && Number.isFinite(cellBgR[cIdx])) {
          surfaceSamples.push({
            u: (gx / Math.max(1, gridW - 1)) * 2 - 1,
            v: (gy / Math.max(1, gridH - 1)) * 2 - 1,
            r: cellBgR[cIdx],
            g: cellBgG[cIdx],
            b: cellBgB[cIdx]
          });
        }
      }
    }

    const surfaceModel = fitRobustQuadraticRGB(surfaceSamples);
    const cellDeltaE = new Float32Array(numCells);
    const cellScores = new Float32Array(numCells);
    const cellActive = new Uint8Array(numCells);
    const cellTypeTag = new Uint8Array(numCells);

    const noiseStats = computeRobustStats(cellSurfNoise, 0.35);
    const elaStats = computeRobustStats(cellSurfEla, 0.55);

    if (surfaceModel) {
      const validDeltaEs = [];
      for (let gy = 0; gy < gridH; gy++) {
        for (let gx = 0; gx < gridW; gx++) {
          const cIdx = gy * gridW + gx;
          if (sheetMask[cIdx] !== 1 || !Number.isFinite(cellBgR[cIdx])) continue;

          const u = (gx / Math.max(1, gridW - 1)) * 2 - 1;
          const v = (gy / Math.max(1, gridH - 1)) * 2 - 1;
          const expR = evalQuad(surfaceModel.coefR, u, v);
          const expG = evalQuad(surfaceModel.coefG, u, v);
          const expB = evalQuad(surfaceModel.coefB, u, v);

          const dR = cellBgR[cIdx] - expR;
          const dG = cellBgG[cIdx] - expG;
          const dB = cellBgB[cIdx] - expB;
          const dChromaRB = (cellBgR[cIdx] - cellBgB[cIdx]) - (expR - expB);
          const dChromaRG = (cellBgR[cIdx] - cellBgG[cIdx]) - (expR - expG);

          const deltaE = Math.sqrt(
            dR * dR +
              dG * dG +
              dB * dB +
              1.4 * dChromaRB * dChromaRB +
              0.8 * dChromaRG * dChromaRG
          );
          cellDeltaE[cIdx] = deltaE;
          validDeltaEs.push(deltaE);
        }
      }

      const deltaEStats = computeRobustStats(validDeltaEs, 3.0);

      for (let gy = 0; gy < gridH; gy++) {
        for (let gx = 0; gx < gridW; gx++) {
          const cIdx = gy * gridW + gx;
          if (sheetMask[cIdx] !== 1 || !Number.isFinite(cellBgR[cIdx])) continue;

          const zColorPatch =
            cellDeltaE[cIdx] >= config.docMinDeltaE
              ? (cellDeltaE[cIdx] - deltaEStats.median) / deltaEStats.sigma
              : 0;

          let zNoiseDrop = 0;
          if (
            Number.isFinite(cellSurfNoise[cIdx]) &&
            noiseStats.median >= 0.72 &&
            cellSurfNoise[cIdx] < noiseStats.median * 0.44
          ) {
            zNoiseDrop =
              (noiseStats.median - cellSurfNoise[cIdx]) / Math.max(0.4, noiseStats.sigma);
          }

          let zElaSurf = 0;
          if (Number.isFinite(cellSurfEla[cIdx])) {
            zElaSurf =
              Math.abs(cellSurfEla[cIdx] - elaStats.median) / Math.max(0.95, elaStats.sigma);
          }

          const scorePatch =
            zColorPatch > 0 ? 0.78 * zColorPatch + 0.14 * zNoiseDrop + 0.08 * zElaSurf : 0;
          const scoreTipeX =
            zNoiseDrop >= 1.6 ? 0.65 * zNoiseDrop + 0.25 * zColorPatch + 0.1 * zElaSurf : 0;
          const scoreEla =
            zElaSurf >= 2.8 && (cellDeltaE[cIdx] >= 5.0 || zNoiseDrop >= 0.9)
              ? 0.65 * zElaSurf + 0.35 * Math.max(zColorPatch, zNoiseDrop)
              : 0;

          const bestScore = Math.max(scorePatch, scoreTipeX, scoreEla);
          cellScores[cIdx] = bestScore;

          if (bestScore >= config.docScoreThreshold) {
            cellActive[cIdx] = 1;
            if (scorePatch >= scoreTipeX && scorePatch >= scoreEla) {
              cellTypeTag[cIdx] = 1;
            } else if (scoreTipeX >= scoreEla) {
              cellTypeTag[cIdx] = 2;
            } else {
              cellTypeTag[cIdx] = 3;
            }
          }
        }
      }
    }

    const cleanedCells = new Uint8Array(numCells);
    for (let gy = 1; gy < gridH - 1; gy++) {
      for (let gx = 1; gx < gridW - 1; gx++) {
        const cIdx = gy * gridW + gx;
        const n4 =
          cellActive[(gy - 1) * gridW + gx] +
          cellActive[(gy + 1) * gridW + gx] +
          cellActive[gy * gridW + (gx - 1)] +
          cellActive[gy * gridW + (gx + 1)];

        if (cellActive[cIdx] === 1 && n4 >= 1) cleanedCells[cIdx] = 1;
        else if (cellActive[cIdx] === 0 && n4 >= 3) cleanedCells[cIdx] = 1;
      }
    }

    const thresholdImageData = new ImageData(width, height);
    const out = thresholdImageData.data;
    let activePixelCount = 0;

    for (let y = 0; y < height; y++) {
      const gy = Math.min(gridH - 1, Math.floor(y / cellSize));
      for (let x = 0; x < width; x++) {
        const gx = Math.min(gridW - 1, Math.floor(x / cellSize));
        const cIdx = gy * gridW + gx;
        const p4 = (y * width + x) * 4;

        if (cleanedCells[cIdx] === 1) {
          activePixelCount++;
          out[p4] = 239;
          out[p4 + 1] = 68;
          out[p4 + 2] = 68;
          out[p4 + 3] = 255;
        } else {
          const baseTone = clampByte(cellDeltaE[cIdx] * 3.5);
          out[p4] = baseTone;
          out[p4 + 1] = baseTone;
          out[p4 + 2] = clampByte(baseTone + 14);
          out[p4 + 3] = 255;
        }
      }
    }

    const visited = new Uint8Array(numCells);
    const rawRegions = [];
    const maxAreaPixels = Math.round(totalPixels * config.docMaxAreaRatio);
    const dirs4 = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const startIdx = gy * gridW + gx;
        if (cleanedCells[startIdx] === 1 && visited[startIdx] === 0) {
          const queue = [[gx, gy]];
          const compCells = [];
          visited[startIdx] = 1;

          let minGx = gx;
          let maxGx = gx;
          let minGy = gy;
          let maxGy = gy;
          let sumScore = 0;
          const typeCounts = [0, 0, 0, 0];

          while (queue.length > 0) {
            const [cx, cy] = queue.shift();
            const curIdx = cy * gridW + cx;
            compCells.push([cx, cy, curIdx]);
            sumScore += cellScores[curIdx];
            typeCounts[cellTypeTag[curIdx]]++;

            if (cx < minGx) minGx = cx;
            if (cx > maxGx) maxGx = cx;
            if (cy < minGy) minGy = cy;
            if (cy > maxGy) maxGy = cy;

            for (let d = 0; d < 4; d++) {
              const nx = cx + dirs4[d][0];
              const ny = cy + dirs4[d][1];
              if (nx >= 0 && nx < gridW && ny >= 0 && ny < gridH) {
                const nIdx = ny * gridW + nx;
                if (cleanedCells[nIdx] === 1 && visited[nIdx] === 0) {
                  visited[nIdx] = 1;
                  queue.push([nx, ny]);
                }
              }
            }
          }

          const cellCount = compCells.length;
          const boxGridW = maxGx - minGx + 1;
          const boxGridH = maxGy - minGy + 1;
          const solidity = cellCount / (boxGridW * boxGridH);

          const rx = minGx * cellSize;
          const ry = minGy * cellSize;
          const rw = Math.min(width - rx, boxGridW * cellSize);
          const rh = Math.min(height - ry, boxGridH * cellSize);
          const boxArea = rw * rh;

          const isLongThinRule = rw > width * 0.65 && rh < height * 0.08;

          if (
            isLongThinRule ||
            rw < config.docMinWidthPx ||
            rh < config.docMinHeightPx ||
            boxArea > maxAreaPixels ||
            solidity < config.docMinSolidity ||
            cellCount < 4
          ) {
            continue;
          }

          const inR = [];
          const inG = [];
          const inB = [];
          const inNoise = [];
          const outR = [];
          const outG = [];
          const outB = [];
          const outNoise = [];
          const inSet = new Set(compCells.map((c) => c[2]));

          for (let i = 0; i < compCells.length; i++) {
            const idx = compCells[i][2];
            if (Number.isFinite(cellBgR[idx])) {
              inR.push(cellBgR[idx]);
              inG.push(cellBgG[idx]);
              inB.push(cellBgB[idx]);
            }
            if (Number.isFinite(cellSurfNoise[idx])) inNoise.push(cellSurfNoise[idx]);
          }

          const ringY0 = Math.max(0, minGy - 3);
          const ringY1 = Math.min(gridH - 1, maxGy + 3);
          const ringX0 = Math.max(0, minGx - 3);
          const ringX1 = Math.min(gridW - 1, maxGx + 3);

          for (let y = ringY0; y <= ringY1; y++) {
            for (let x = ringX0; x <= ringX1; x++) {
              if (x >= minGx && x <= maxGx && y >= minGy && y <= maxGy) continue;
              const idx = y * gridW + x;
              if (inSet.has(idx) || cleanedCells[idx] === 1) continue;
              if (Number.isFinite(cellBgR[idx])) {
                outR.push(cellBgR[idx]);
                outG.push(cellBgG[idx]);
                outB.push(cellBgB[idx]);
              }
              if (Number.isFinite(cellSurfNoise[idx])) outNoise.push(cellSurfNoise[idx]);
            }
          }

          let borderColorStep = 0;
          if (inR.length >= 3 && outR.length >= 6) {
            const dR = getPercentile(inR, 0.5) - getPercentile(outR, 0.5);
            const dG = getPercentile(inG, 0.5) - getPercentile(outG, 0.5);
            const dB = getPercentile(inB, 0.5) - getPercentile(outB, 0.5);
            borderColorStep = Math.sqrt(dR * dR + dG * dG + dB * dB);
          }

          let borderNoiseDrop = false;
          if (inNoise.length >= 3 && outNoise.length >= 6) {
            const mIn = getPercentile(inNoise, 0.5);
            const mOut = getPercentile(outNoise, 0.5);
            if (mOut >= 0.68 && mIn < mOut * 0.52) borderNoiseDrop = true;
          }

          if (!(borderColorStep >= config.docMinBorderStep || borderNoiseDrop)) continue;

          const avgScore = sumScore / cellCount;
          const confidence = Math.min(
            99,
            Math.max(58, Math.round(60 + (avgScore - config.docScoreThreshold) * 14))
          );

          let dominantType = 3;
          if (typeCounts[1] >= typeCounts[2] && typeCounts[1] >= typeCounts[3]) {
            dominantType = 1;
          } else if (typeCounts[2] >= typeCounts[3]) {
            dominantType = 2;
          }

          rawRegions.push({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            confidence,
            dominantType
          });
        }
      }
    }

    const mergedRegions = [];
    rawRegions.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const box of rawRegions) {
      let merged = false;
      for (const existing of mergedRegions) {
        const yOverlap =
          Math.min(box.y + box.height, existing.y + existing.height) -
          Math.max(box.y, existing.y);
        const minH = Math.min(box.height, existing.height);
        const xGap =
          Math.max(box.x, existing.x) -
          Math.min(box.x + box.width, existing.x + existing.width);

        if (yOverlap >= minH * 0.45 && xGap <= 18) {
          const nx = Math.min(box.x, existing.x);
          const ny = Math.min(box.y, existing.y);
          const nx2 = Math.max(box.x + box.width, existing.x + existing.width);
          const ny2 = Math.max(box.y + box.height, existing.y + existing.height);
          existing.x = nx;
          existing.y = ny;
          existing.width = nx2 - nx;
          existing.height = ny2 - ny;
          existing.confidence = Math.max(existing.confidence, box.confidence);
          if (box.dominantType === 1) existing.dominantType = 1;
          merged = true;
          break;
        }
      }
      if (!merged) mergedRegions.push({ ...box });
    }

    mergedRegions.sort((a, b) => b.confidence - a.confidence);
    const regions = mergedRegions.slice(0, 6).map((item, idx) => {
      let level = "Rendah";
      if (item.confidence >= 76) level = "Tinggi";
      else if (item.confidence >= 64) level = "Sedang";

      let findingNote = "Ketidakkonsistenan residu kompresi (ELA) dan derau lokal pada bidang kertas";
      if (item.dominantType === 1) {
        findingNote = "Terdeteksi tempelan / penimpaan bidang latar berbeda terhadap permukaan kertas asli";
      } else if (item.dominantType === 2) {
        findingNote = "Indikasi tipe-x / kuas digital (hilangnya tekstur derau kertas alami pada area)";
      }

      return {
        code: `Area #${idx + 1}`,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        areaPercent: (((item.width * item.height) / totalPixels) * 100).toFixed(2),
        confidence: item.confidence,
        level,
        findingNote
      };
    });

    return {
      thresholdImageData,
      regions,
      suspiciousRatioPercent: ((activePixelCount / totalPixels) * 100).toFixed(2)
    };
  }

  async function analyze(sourceCanvas, sensitivityKey = "medium") {
    const config = SENSITIVITY_CONFIG[sensitivityKey] || SENSITIVITY_CONFIG.medium;
    const width = sourceCanvas.width;
    const height = sourceCanvas.height;

    const elaRes = await computeMultiELA(sourceCanvas);
    const sobelRes = computeSobelAndNoise(width, height, elaRes.gray);
    const thresholdResult = analyzeDocument(width, height, elaRes, sobelRes, config);

    return {
      diffImageData: elaRes.imageData,
      edgeImageData: sobelRes.imageData,
      thresholdImageData: thresholdResult.thresholdImageData,
      regions: thresholdResult.regions,
      suspiciousRatioPercent: thresholdResult.suspiciousRatioPercent
    };
  }

  window.DocForensics = {
    maxDimension: MAX_PROCESS_DIMENSION,
    analyze
  };
})();