(() => {
  "use strict";

  const MAX_DIMENSION = 1280;

  const SENSITIVITY_CONFIG = {
    low: {
      photoSeedThreshold: 2.95,
      photoGrowThreshold: 1.95,
      photoMinRingRatio: 1.55,
      photoMinWidthPx: 28,
      photoMinHeightPx: 20,
      photoMaxAreaRatio: 0.32,
      photoMinSolidity: 0.28
    },
    medium: {
      photoSeedThreshold: 2.35,
      photoGrowThreshold: 1.55,
      photoMinRingRatio: 1.38,
      photoMinWidthPx: 24,
      photoMinHeightPx: 16,
      photoMaxAreaRatio: 0.36,
      photoMinSolidity: 0.24
    },
    high: {
      photoSeedThreshold: 1.9,
      photoGrowThreshold: 1.25,
      photoMinRingRatio: 1.25,
      photoMinWidthPx: 20,
      photoMinHeightPx: 14,
      photoMaxAreaRatio: 0.42,
      photoMinSolidity: 0.2
    }
  };

  function clampByte(val) {
    return val < 0 ? 0 : val > 255 ? 255 : val;
  }

  function clampNum(val, minVal, maxVal) {
    return val < minVal ? minVal : val > maxVal ? maxVal : val;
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
      img.onerror = () => reject(new Error("Gagal melakukan kompresi ulang ELA foto"));
      img.src = url;
    });
  }

  async function computeELA(sourceCanvas) {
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
    const rgbEla90 = new Float32Array(totalPixels);
    const rgbEla75 = new Float32Array(totalPixels);
    const chromaEla90 = new Float32Array(totalPixels);
    const visEla = new Float32Array(totalPixels);

    for (let i = 0, p = 0; i < origData.length; i += 4, p++) {
      const r1 = origData[i];
      const g1 = origData[i + 1];
      const b1 = origData[i + 2];

      const r90 = comp90[i];
      const g90 = comp90[i + 1];
      const b90 = comp90[i + 2];

      const r75 = comp75[i];
      const g75 = comp75[i + 1];
      const b75 = comp75[i + 2];

      gray[p] = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;

      const dr90 = r1 - r90;
      const dg90 = g1 - g90;
      const db90 = b1 - b90;
      const eRgb90 = Math.sqrt(dr90 * dr90 + dg90 * dg90 + db90 * db90);

      const dr75 = r1 - r75;
      const dg75 = g1 - g75;
      const db75 = b1 - b75;
      const eRgb75 = Math.sqrt(dr75 * dr75 + dg75 * dg75 + db75 * db75);

      const cb1 = -0.1687 * r1 - 0.3313 * g1 + 0.5 * b1;
      const cr1 = 0.5 * r1 - 0.4187 * g1 - 0.0813 * b1;
      const cb90 = -0.1687 * r90 - 0.3313 * g90 + 0.5 * b90;
      const cr90 = 0.5 * r90 - 0.4187 * g90 - 0.0813 * b90;
      const eChroma = Math.sqrt((cb1 - cb90) * (cb1 - cb90) + (cr1 - cr90) * (cr1 - cr90));

      rgbEla90[p] = eRgb90;
      rgbEla75[p] = eRgb75;
      chromaEla90[p] = eChroma;
      visEla[p] = 0.65 * eRgb90 + 0.35 * eRgb75;
    }

    const sortedVis = Float32Array.from(visEla).sort();
    const p98 = Math.max(2.5, sortedVis[Math.floor(totalPixels * 0.985)]);
    const autoGain = Math.min(48, 235 / p98);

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
      gray,
      rgbEla90,
      rgbEla75,
      chromaEla90
    };
  }

  function computeSobelAndNoise(width, height, gray) {
    const totalPixels = width * height;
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

        noiseMap[idx] =
          Math.abs(tl - 2 * tc + tr - 2 * ml + 4 * mc - 2 * mr + bl - 2 * bc + br) / 6;

        const p4 = idx * 4;
        out[p4] = clampByte(mag * 0.25);
        out[p4 + 1] = clampByte(mag * 0.88);
        out[p4 + 2] = clampByte(mag);
        out[p4 + 3] = 255;
      }
    }

    return {
      imageData: edgeImageData,
      noiseMap
    };
  }

  function detectRegions(width, height, elaRes, sobelRes, config) {
    const { gray, rgbEla90, rgbEla75, chromaEla90 } = elaRes;
    const { noiseMap } = sobelRes;
    const totalPixels = width * height;

    const cellSize = 8;
    const gridW = Math.ceil(width / cellSize);
    const gridH = Math.ceil(height / cellSize);
    const numCells = gridW * gridH;

    const cellRgbEla90 = new Float32Array(numCells);
    const cellRgbEla75 = new Float32Array(numCells);
    const cellChromaEla = new Float32Array(numCells);
    const cellNoise = new Float32Array(numCells);
    const cellBag = new Float32Array(numCells);

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const cIdx = gy * gridW + gx;
        const y0 = gy * cellSize;
        const y1 = Math.min(height, y0 + cellSize);
        const x0 = gx * cellSize;
        const x1 = Math.min(width, x0 + cellSize);

        let sumE90 = 0;
        let sumE75 = 0;
        let sumC90 = 0;
        let sumNoise = 0;
        let count = 0;

        for (let y = y0; y < y1; y++) {
          const row = y * width;
          for (let x = x0; x < x1; x++) {
            const p = row + x;
            sumE90 += rgbEla90[p];
            sumE75 += rgbEla75[p];
            sumC90 += chromaEla90[p];
            sumNoise += noiseMap[p];
            count++;
          }
        }

        const inv = 1 / Math.max(1, count);
        cellRgbEla90[cIdx] = sumE90 * inv;
        cellRgbEla75[cIdx] = sumE75 * inv;
        cellChromaEla[cIdx] = sumC90 * inv;
        cellNoise[cIdx] = sumNoise * inv;

        const bx = gx * cellSize;
        const by = gy * cellSize;
        let boundStep = 0;
        let innerStep = 0;
        let bCnt = 0;
        if (bx >= 2 && bx + 6 < width && by >= 2 && by + 6 < height) {
          for (let k = 0; k < cellSize; k++) {
            const yy = Math.min(height - 2, by + k);
            const xx = Math.min(width - 2, bx + k);
            boundStep += Math.abs(gray[yy * width + bx] - gray[yy * width + (bx - 1)]);
            innerStep += Math.abs(gray[yy * width + (bx + 4)] - gray[yy * width + (bx + 3)]);
            boundStep += Math.abs(gray[by * width + xx] - gray[(by - 1) * width + xx]);
            innerStep += Math.abs(gray[(by + 4) * width + xx] - gray[(by + 3) * width + xx]);
            bCnt += 2;
          }
        }
        cellBag[cIdx] = bCnt > 0 ? Math.max(0, boundStep - innerStep) / (innerStep + 16) : 0;
      }
    }

    const globRgbStats = computeRobustStats(cellRgbEla90, 0.95);
    const globChromaStats = computeRobustStats(cellChromaEla, 0.42);
    const globNoiseStats = computeRobustStats(cellNoise, 0.48);
    const globBagStats = computeRobustStats(cellBag, 0.08);

    const rawScores = new Float32Array(numCells);
    const cellTypeTag = new Uint8Array(numCells);

    for (let gy = 1; gy < gridH - 1; gy++) {
      for (let gx = 1; gx < gridW - 1; gx++) {
        const cIdx = gy * gridW + gx;
        const ringRgb = [];
        const ringChr = [];
        const ringNoi = [];
        const ringBag = [];

        for (let dy = -7; dy <= 7; dy += 2) {
          for (let dx = -7; dx <= 7; dx += 2) {
            if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) continue;
            const nx = gx + dx;
            const ny = gy + dy;
            if (nx >= 0 && nx < gridW && ny >= 0 && ny < gridH) {
              const nIdx = ny * gridW + nx;
              ringRgb.push(cellRgbEla90[nIdx]);
              ringChr.push(cellChromaEla[nIdx]);
              ringNoi.push(cellNoise[nIdx]);
              ringBag.push(cellBag[nIdx]);
            }
          }
        }

        if (ringRgb.length < 8) continue;

        const medRgb = getPercentile(ringRgb, 0.5);
        const medChr = getPercentile(ringChr, 0.5);
        const medNoi = getPercentile(ringNoi, 0.5);
        const medBag = getPercentile(ringBag, 0.5);

        const sigRgb = Math.max(0.85, globRgbStats.sigma * 0.72, medRgb * 0.32);
        const sigChr = Math.max(0.38, globChromaStats.sigma * 0.72, medChr * 0.34);
        const sigNoi = Math.max(0.42, globNoiseStats.sigma * 0.72, medNoi * 0.38);
        const sigBag = Math.max(0.08, globBagStats.sigma);

        const zRgb = clampNum(
          Math.max(0, cellRgbEla90[cIdx] - medRgb) / sigRgb,
          0,
          6.0
        );
        const zChr = clampNum(
          Math.max(0, cellChromaEla[cIdx] - medChr) / sigChr,
          0,
          6.0
        );
        const zNoi = clampNum(
          Math.abs(cellNoise[cIdx] - medNoi) / sigNoi,
          0,
          6.0
        );
        const zBag = clampNum(
          Math.max(0, cellBag[cIdx] - medBag) / sigBag,
          0,
          5.0
        );

        let score = 0.34 * zRgb + 0.34 * zChr + 0.22 * zNoi + 0.1 * zBag;

        let activeChannels = 0;
        if (zRgb >= 1.35) activeChannels++;
        if (zChr >= 1.35) activeChannels++;
        if (zNoi >= 1.35) activeChannels++;
        if (zBag >= 1.5) activeChannels++;

        if (activeChannels >= 3) {
          score *= 1.24;
        } else if (activeChannels === 2) {
          score *= 1.1;
        } else if (activeChannels <= 1) {
          score *= 0.48;
        }

        rawScores[cIdx] = score;

        if (zRgb + zChr >= zNoi * 1.4 && zRgb + zChr >= zBag * 1.5) {
          cellTypeTag[cIdx] = 1;
        } else if (zNoi >= zBag) {
          cellTypeTag[cIdx] = 2;
        } else {
          cellTypeTag[cIdx] = 3;
        }
      }
    }

    const smoothScores = new Float32Array(numCells);
    for (let gy = 1; gy < gridH - 1; gy++) {
      for (let gx = 1; gx < gridW - 1; gx++) {
        const cIdx = gy * gridW + gx;
        const nAvg =
          0.25 *
          (rawScores[(gy - 1) * gridW + gx] +
            rawScores[(gy + 1) * gridW + gx] +
            rawScores[gy * gridW + (gx - 1)] +
            rawScores[gy * gridW + (gx + 1)]);
        smoothScores[cIdx] = 0.62 * rawScores[cIdx] + 0.38 * nAvg;
      }
    }

    const cellActive = new Uint8Array(numCells);
    const isSeed = new Uint8Array(numCells);
    const hQueue = [];

    for (let gy = 1; gy < gridH - 1; gy++) {
      for (let gx = 1; gx < gridW - 1; gx++) {
        const cIdx = gy * gridW + gx;
        if (smoothScores[cIdx] >= config.photoSeedThreshold) {
          cellActive[cIdx] = 1;
          isSeed[cIdx] = 1;
          hQueue.push([gx, gy]);
        }
      }
    }

    const dirs8 = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ];

    while (hQueue.length > 0) {
      const [cx, cy] = hQueue.shift();
      for (let d = 0; d < dirs8.length; d++) {
        const nx = cx + dirs8[d][0];
        const ny = cy + dirs8[d][1];
        if (nx >= 1 && nx < gridW - 1 && ny >= 1 && ny < gridH - 1) {
          const nIdx = ny * gridW + nx;
          if (cellActive[nIdx] === 0 && smoothScores[nIdx] >= config.photoGrowThreshold) {
            cellActive[nIdx] = 1;
            hQueue.push([nx, ny]);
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
          const heat = clampByte(smoothScores[cIdx] * 46);
          out[p4] = clampByte(heat * 0.55);
          out[p4 + 1] = clampByte(heat * 0.7);
          out[p4 + 2] = clampByte(heat + 16);
          out[p4 + 3] = 255;
        }
      }
    }

    const visited = new Uint8Array(numCells);
    const rawRegions = [];
    const maxAreaPixels = Math.round(totalPixels * config.photoMaxAreaRatio);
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
          let peakScore = 0;
          let seedCount = 0;
          const typeCounts = [0, 0, 0, 0];

          while (queue.length > 0) {
            const [cx, cy] = queue.shift();
            const curIdx = cy * gridW + cx;
            compCells.push([cx, cy, curIdx]);
            const sc = smoothScores[curIdx];
            sumScore += sc;
            if (sc > peakScore) peakScore = sc;
            if (isSeed[curIdx] === 1) seedCount++;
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
          const aspect = Math.max(rw / Math.max(1, rh), rh / Math.max(1, rw));

          if (
            seedCount < 2 ||
            rw < config.photoMinWidthPx ||
            rh < config.photoMinHeightPx ||
            boxArea > maxAreaPixels ||
            solidity < config.photoMinSolidity ||
            aspect > 8.5 ||
            cellCount < 5
          ) {
            continue;
          }

          const inRgbList = [];
          const inChrList = [];
          for (let i = 0; i < compCells.length; i++) {
            const idx = compCells[i][2];
            inRgbList.push(cellRgbEla90[idx]);
            inChrList.push(cellChromaEla[idx]);
          }

          const ringRgbList = [];
          const ringChrList = [];
          const ringY0 = Math.max(1, minGy - 5);
          const ringY1 = Math.min(gridH - 2, maxGy + 5);
          const ringX0 = Math.max(1, minGx - 5);
          const ringX1 = Math.min(gridW - 2, maxGx + 5);

          for (let y = ringY0; y <= ringY1; y++) {
            for (let x = ringX0; x <= ringX1; x++) {
              if (x >= minGx - 1 && x <= maxGx + 1 && y >= minGy - 1 && y <= maxGy + 1) continue;
              const idx = y * gridW + x;
              if (cleanedCells[idx] === 1) continue;
              ringRgbList.push(cellRgbEla90[idx]);
              ringChrList.push(cellChromaEla[idx]);
            }
          }

          let ringContrastBonus = 0;
          if (ringRgbList.length >= 6) {
            const inRgbMed = getPercentile(inRgbList, 0.5);
            const ringRgbMed = getPercentile(ringRgbList, 0.5);
            const inChrMed = getPercentile(inChrList, 0.5);
            const ringChrMed = getPercentile(ringChrList, 0.5);

            const rgbRatio = inRgbMed / Math.max(0.5, ringRgbMed);
            const chrRatio = inChrMed / Math.max(0.28, ringChrMed);
            const combinedRatio = 0.5 * rgbRatio + 0.5 * chrRatio;

            if (combinedRatio < config.photoMinRingRatio) {
              continue;
            }
            ringContrastBonus = Math.min(14, Math.max(0, (combinedRatio - 1.35) * 8));
          }

          const interiorAvg = sumScore / cellCount;
          const confidence = Math.min(
            99,
            Math.max(
              60,
              Math.round(
                58 +
                  (interiorAvg - config.photoGrowThreshold) * 16 +
                  Math.max(0, peakScore - config.photoSeedThreshold) * 6 +
                  ringContrastBonus
              )
            )
          );

          let dominantType = 1;
          if (typeCounts[2] > typeCounts[1] && typeCounts[2] >= typeCounts[3]) {
            dominantType = 2;
          } else if (typeCounts[3] > typeCounts[1] && typeCounts[3] > typeCounts[2]) {
            dominantType = 3;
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
    rawRegions.sort((a, b) => b.confidence - a.confidence);
    for (const box of rawRegions) {
      let merged = false;
      for (const existing of mergedRegions) {
        const pad = 26;
        const overlapX =
          box.x <= existing.x + existing.width + pad &&
          box.x + box.width + pad >= existing.x;
        const overlapY =
          box.y <= existing.y + existing.height + pad &&
          box.y + box.height + pad >= existing.y;

        if (overlapX && overlapY) {
          const nx = Math.min(box.x, existing.x);
          const ny = Math.min(box.y, existing.y);
          const nx2 = Math.max(box.x + box.width, existing.x + existing.width);
          const ny2 = Math.max(box.y + box.height, existing.y + existing.height);
          existing.x = nx;
          existing.y = ny;
          existing.width = nx2 - nx;
          existing.height = ny2 - ny;
          existing.confidence = Math.max(existing.confidence, box.confidence);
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

      let findingNote =
        "Indikasi objek tempelan (splicing): residu RGB-ELA dan Chroma-ELA menyimpang signifikan terhadap latar foto";
      if (item.dominantType === 2) {
        findingNote =
          "Ketidakkonsistenan profil derau sensor kamera / tekstur sintetis dibandingkan area sekitarnya";
      } else if (item.dominantType === 3) {
        findingNote =
          "Anomali struktur kisi blok JPEG 8×8 dan batas kompresi objek tempelan";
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

    const elaRes = await computeELA(sourceCanvas);
    const sobelRes = computeSobelAndNoise(width, height, elaRes.gray);
    const thresholdResult = detectRegions(width, height, elaRes, sobelRes, config);

    return {
      diffImageData: elaRes.imageData,
      edgeImageData: sobelRes.imageData,
      thresholdImageData: thresholdResult.thresholdImageData,
      regions: thresholdResult.regions,
      suspiciousRatioPercent: thresholdResult.suspiciousRatioPercent
    };
  }

  window.PhotoForensics = {
    maxDimension: MAX_DIMENSION,
    analyze
  };
})();