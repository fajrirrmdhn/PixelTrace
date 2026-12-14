(() => {
  "use strict";

  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
  const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

  const SENSITIVITY_LABELS = {
    low: "Rendah",
    medium: "Sedang",
    high: "Tinggi"
  };

  const MODE_META = {
    document: {
      label: "Berkas / Dokumen",
      desc: "Untuk kuitansi, surat, formulir, atau pindaian dokumen. Fokus pada tipe-x digital, penimpaan bidang latar, dan tempelan teks/nominal."
    },
    photo: {
      label: "Gambar / Foto Berwarna",
      desc: "Untuk foto berwarna atau pemandangan. Fokus pada objek tempelan (splicing) menggunakan kontras cincin lokal RGB-ELA, Chroma-ELA, dan derau sensor."
    }
  };

  const state = {
    sourceImage: null,
    fileName: "",
    fileSizeBytes: 0,
    naturalWidth: 0,
    naturalHeight: 0,
    analysisMode: "document", // "document" | "photo"
    sensitivity: "medium",
    isProcessing: false,
    lastReportData: null,
    toastTimer: null,
    pendingConfirmCallback: null
  };

  const dom = {
    imageFileInput: document.getElementById("imageFileInput"),
    dropZone: document.getElementById("dropZone"),
    dropZoneEmpty: document.getElementById("dropZoneEmpty"),
    dropZonePreview: document.getElementById("dropZonePreview"),
    previewThumbnail: document.getElementById("previewThumbnail"),
    fileNameBadge: document.getElementById("fileNameBadge"),
    chooseImageBtn: document.getElementById("chooseImageBtn"),
    changeImageBtn: document.getElementById("changeImageBtn"),
    removeImageBtn: document.getElementById("removeImageBtn"),
    sampleManipulatedBtn: document.getElementById("sampleManipulatedBtn"),
    sampleAuthenticBtn: document.getElementById("sampleAuthenticBtn"),
    samplePhotoSplicedBtn: document.getElementById("samplePhotoSplicedBtn"),

    sensButtons: document.querySelectorAll(".sens-btn"),
    modeButtons: document.querySelectorAll(".pt-mode-btn"),
    modeHelperText: document.getElementById("analysisModeHelper"),
    statusBadge: document.getElementById("statusBadge"),
    metaResolution: document.getElementById("metaResolution"),
    metaFileSize: document.getElementById("metaFileSize"),
    metaProcessTime: document.getElementById("metaProcessTime"),
    metaIndicationLevel: document.getElementById("metaIndicationLevel"),

    processingBox: document.getElementById("processingBox"),
    startAnalysisBtn: document.getElementById("startAnalysisBtn"),
    reanalyzeBtn: document.getElementById("reanalyzeBtn"),
    resetBtn: document.getElementById("resetBtn"),

    resultsSection: document.getElementById("hasil-analisis"),
    downloadResultBtn: document.getElementById("downloadResultBtn"),
    downloadReportBtn: document.getElementById("downloadReportBtn"),

    summaryStatusPill: document.getElementById("summaryStatusPill"),
    summaryDescription: document.getElementById("summaryDescription"),
    kpiDetectedCount: document.getElementById("kpiDetectedCount"),
    kpiIndicationLevel: document.getElementById("kpiIndicationLevel"),
    kpiSuspiciousPercent: document.getElementById("kpiSuspiciousPercent"),
    kpiSensitivityUsed: document.getElementById("kpiSensitivityUsed"),

    originalCanvas: document.getElementById("originalCanvas"),
    detectedCanvas: document.getElementById("detectedCanvas"),
    differenceCanvas: document.getElementById("differenceCanvas"),
    edgeCanvas: document.getElementById("edgeCanvas"),
    thresholdCanvas: document.getElementById("thresholdCanvas"),

    tabButtons: document.querySelectorAll(".tab-btn"),
    sideBySideView: document.getElementById("sideBySideView"),
    sliderView: document.getElementById("sliderView"),
    sliderBaseCanvas: document.getElementById("sliderBaseCanvas"),
    sliderTopCanvas: document.getElementById("sliderTopCanvas"),
    sliderOverlayClip: document.getElementById("sliderOverlayClip"),
    sliderDivider: document.getElementById("sliderDivider"),
    compareRange: document.getElementById("compareRange"),

    detailCountLabel: document.getElementById("detailCountLabel"),
    noDetectionNotice: document.getElementById("noDetectionNotice"),
    detailTableWrapper: document.getElementById("detailTableWrapper"),
    detailTableBody: document.getElementById("detailTableBody"),

    toastBanner: document.getElementById("toastBanner"),
    toastIcon: document.getElementById("toastIcon"),
    toastMessage: document.getElementById("toastMessage"),

    confirmModal: document.getElementById("confirmModal"),
    modalTitle: document.getElementById("modalTitle"),
    modalMessage: document.getElementById("modalMessage"),
    modalCancelBtn: document.getElementById("modalCancelBtn"),
    modalConfirmBtn: document.getElementById("modalConfirmBtn"),

    navLinks: document.querySelectorAll(".nav-link")
  };

  function ensureModeButtonsClickable() {
    const styleEl = document.createElement("style");
    styleEl.textContent = `
      #analysisModeBlock,
      #analysisModeBlock .mode-cards,
      #analysisModeBlock .pt-mode-btn {
        pointer-events: auto !important;
        position: relative;
        z-index: 20;
        cursor: pointer;
      }
      #analysisModeBlock .pt-mode-btn.active {
        outline: 2px solid rgba(56, 189, 248, 0.75);
      }
    `;
    document.head.appendChild(styleEl);

    const buttons = document.querySelectorAll(".pt-mode-btn");
    buttons.forEach((btn) => {
      btn.disabled = false;
      btn.style.pointerEvents = "auto";
      btn.style.cursor = "pointer";
    });
  }

  function setActiveMode(modeKey) {
    if (!MODE_META[modeKey]) return;
    state.analysisMode = modeKey;

    const buttons = document.querySelectorAll(".pt-mode-btn");
    buttons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === modeKey);
    });

    const helper = document.getElementById("analysisModeHelper");
    if (helper) {
      helper.textContent = MODE_META[modeKey].desc;
    }
  }

  function formatFileSize(bytes) {
    if (!bytes || bytes <= 0) return "-";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function clampByte(val) {
    return val < 0 ? 0 : val > 255 ? 255 : val;
  }

  function showToast(message, type = "info") {
    if (!dom.toastBanner || !dom.toastMessage) return;
    if (state.toastTimer) clearTimeout(state.toastTimer);

    dom.toastBanner.className = `toast-banner toast-${type}`;
    if (dom.toastIcon) {
      dom.toastIcon.textContent = type === "success" ? "✓" : type === "error" ? "!" : "i";
    }
    dom.toastMessage.textContent = message;
    dom.toastBanner.classList.remove("hidden");

    state.toastTimer = setTimeout(() => {
      dom.toastBanner.classList.add("hidden");
    }, 4500);
  }

  function setSystemStatus(mode, text) {
    if (!dom.statusBadge) return;
    dom.statusBadge.className = `status-badge status-${mode}`;
    dom.statusBadge.textContent = text;
  }

  function openConfirmModal(title, message, confirmLabel, onConfirm) {
    dom.modalTitle.textContent = title;
    dom.modalMessage.textContent = message;
    dom.modalConfirmBtn.textContent = confirmLabel;
    state.pendingConfirmCallback = onConfirm;
    dom.confirmModal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    dom.confirmModal.classList.add("hidden");
    state.pendingConfirmCallback = null;
  }

  function validateImageFile(file) {
    if (!file) return false;
    const ext = file.name.split(".").pop().toLowerCase();
    const validExt = ["jpg", "jpeg", "png", "webp"].includes(ext);

    if (!ALLOWED_TYPES.includes(file.type) && !validExt) {
      showToast("Format gambar tidak didukung. Silakan gunakan JPG, PNG, atau WEBP.", "error");
      setSystemStatus("error", "Terjadi Kesalahan");
      return false;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      showToast("Ukuran berkas melebihi batas maksimal 15 MB. Silakan pilih gambar lain.", "error");
      setSystemStatus("error", "Terjadi Kesalahan");
      return false;
    }

    return true;
  }

  function loadImageFromDataUrl(dataUrl, fileName, fileSizeBytes) {
    const img = new Image();
    img.onload = () => {
      state.sourceImage = img;
      state.fileName = fileName;
      state.fileSizeBytes = fileSizeBytes;
      state.naturalWidth = img.naturalWidth;
      state.naturalHeight = img.naturalHeight;
      state.lastReportData = null;

      dom.previewThumbnail.src = dataUrl;
      dom.fileNameBadge.textContent = fileName;
      dom.dropZoneEmpty.classList.add("hidden");
      dom.dropZonePreview.classList.remove("hidden");

      dom.metaResolution.textContent = `${img.naturalWidth} × ${img.naturalHeight} piksel`;
      dom.metaFileSize.textContent = formatFileSize(fileSizeBytes);
      dom.metaProcessTime.textContent = "-";
      dom.metaIndicationLevel.textContent = "-";

      dom.startAnalysisBtn.disabled = false;
      dom.reanalyzeBtn.disabled = true;
      dom.resetBtn.disabled = false;
      dom.resultsSection.classList.add("hidden");

      setSystemStatus("idle", "Gambar Siap Dianalisis");
      showToast("Gambar berhasil diunggah.", "success");
    };

    img.onerror = () => {
      showToast("Terjadi kesalahan saat memproses gambar. Silakan coba kembali.", "error");
      setSystemStatus("error", "Terjadi Kesalahan");
    };

    img.src = dataUrl;
  }

  function handleFileSelection(file) {
    if (!validateImageFile(file)) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      loadImageFromDataUrl(event.target.result, file.name, file.size);
    };
    reader.onerror = () => {
      showToast("Terjadi kesalahan saat memproses gambar. Silakan coba kembali.", "error");
      setSystemStatus("error", "Terjadi Kesalahan");
    };
    reader.readAsDataURL(file);
  }

  function generateSyntheticDocument(isManipulated) {
    const width = 760;
    const height = 500;

    const baseCanvas = document.createElement("canvas");
    baseCanvas.width = width;
    baseCanvas.height = height;
    const bCtx = baseCanvas.getContext("2d");

    const paperGrad = bCtx.createLinearGradient(0, 0, width, height);
    paperGrad.addColorStop(0, "#eee7d3");
    paperGrad.addColorStop(1, "#dfd6bc");
    bCtx.fillStyle = paperGrad;
    bCtx.fillRect(0, 0, width, height);

    bCtx.strokeStyle = "#52525b";
    bCtx.lineWidth = 2;
    bCtx.strokeRect(36, 32, width - 72, height - 64);

    bCtx.fillStyle = "#18181b";
    bCtx.font = "bold 24px serif";
    bCtx.fillText("KUITANSI PEMBAYARAN", 240, 82);
    bCtx.font = "16px serif";
    bCtx.fillText("No. 018/KW/2026", 540, 82);
    bCtx.fillText("Sudah Terima Dari : PT Nusantara Mandiri", 68, 150);
    bCtx.fillText("Untuk Pembayaran : Pengadaan Perangkat Kerja", 68, 200);
    bCtx.fillText("Jumlah Nominal   : Rp 1.500.000,-", 68, 252);
    bCtx.fillText("Jakarta, 14 Mei 2026", 510, 345);
    bCtx.fillText("Bendahara", 540, 425);

    bCtx.beginPath();
    bCtx.moveTo(68, 102);
    bCtx.lineTo(width - 68, 102);
    bCtx.moveTo(68, 442);
    bCtx.lineTo(width - 68, 442);
    bCtx.stroke();

    bCtx.strokeStyle = "#1d4ed8";
    bCtx.lineWidth = 3;
    bCtx.beginPath();
    bCtx.arc(210, 375, 44, 0, Math.PI * 2);
    bCtx.stroke();
    bCtx.fillStyle = "#1d4ed8";
    bCtx.font = "bold 14px sans-serif";
    bCtx.fillText("LUNAS", 186, 380);

    const imgData = bCtx.getImageData(0, 0, width, height);
    const d = imgData.data;
    let seed = 4242;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const grain = (seed / 2147483647 - 0.5) * 14;
      d[i] = clampByte(d[i] + grain);
      d[i + 1] = clampByte(d[i + 1] + grain);
      d[i + 2] = clampByte(d[i + 2] + grain);
    }
    bCtx.putImageData(imgData, 0, 0);

    const firstPassUrl = baseCanvas.toDataURL("image/jpeg", 0.88);
    const firstImg = new Image();

    firstImg.onload = () => {
      const finalCanvas = document.createElement("canvas");
      finalCanvas.width = width;
      finalCanvas.height = height;
      const fCtx = finalCanvas.getContext("2d");
      fCtx.drawImage(firstImg, 0, 0);

      if (isManipulated) {
        fCtx.fillStyle = "#e8eaec";
        fCtx.fillRect(218, 224, 198, 42);
        fCtx.fillStyle = "#111827";
        fCtx.font = "bold 20px sans-serif";
        fCtx.fillText("Rp 7.500.000,-", 238, 252);

        const finalUrl = finalCanvas.toDataURL("image/jpeg", 0.94);
        const approxBytes = Math.round((finalUrl.length * 3) / 4);
        loadImageFromDataUrl(finalUrl, "contoh-berkas-terindikasi-tempelan.jpg", approxBytes);
      } else {
        const finalUrl = finalCanvas.toDataURL("image/jpeg", 0.94);
        const approxBytes = Math.round((finalUrl.length * 3) / 4);
        loadImageFromDataUrl(finalUrl, "contoh-berkas-asli.jpg", approxBytes);
      }
    };

    firstImg.src = firstPassUrl;
  }

  function generateSyntheticColorPhoto(isManipulated) {
    const width = 880;
    const height = 580;

    const baseCanvas = document.createElement("canvas");
    baseCanvas.width = width;
    baseCanvas.height = height;
    const ctx = baseCanvas.getContext("2d");

    const skyGrad = ctx.createLinearGradient(0, 0, 0, 320);
    skyGrad.addColorStop(0, "#6e9ec9");
    skyGrad.addColorStop(1, "#cfe0ec");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, 320);

    ctx.fillStyle = "#4d6b3c";
    ctx.beginPath();
    ctx.moveTo(0, 300);
    ctx.quadraticCurveTo(250, 240, 490, 295);
    ctx.quadraticCurveTo(700, 255, width, 305);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#6c7075";
    ctx.beginPath();
    ctx.moveTo(290, height);
    ctx.lineTo(460, 320);
    ctx.lineTo(520, 320);
    ctx.lineTo(740, height);
    ctx.closePath();
    ctx.fill();

    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;
    let seed = 8821;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const g = (seed / 2147483647 - 0.5) * 16;
      d[i] = clampByte(d[i] + g);
      d[i + 1] = clampByte(d[i + 1] + g);
      d[i + 2] = clampByte(d[i + 2] + g);
    }
    ctx.putImageData(imgData, 0, 0);

    const baseUrl = baseCanvas.toDataURL("image/jpeg", 0.65);
    const baseImg = new Image();

    baseImg.onload = () => {
      const finalCanvas = document.createElement("canvas");
      finalCanvas.width = width;
      finalCanvas.height = height;
      const fCtx = finalCanvas.getContext("2d");
      fCtx.drawImage(baseImg, 0, 0);

      if (isManipulated) {
        fCtx.save();
        const bodyGrad = fCtx.createLinearGradient(550, 100, 740, 165);
        bodyGrad.addColorStop(0, "#d9534f");
        bodyGrad.addColorStop(0.5, "#8b2635");
        bodyGrad.addColorStop(1, "#2b192e");
        fCtx.fillStyle = bodyGrad;
        fCtx.beginPath();
        fCtx.ellipse(645, 134, 92, 22, 0.06, 0, Math.PI * 2);
        fCtx.fill();

        fCtx.fillStyle = "#f8fafc";
        fCtx.fillRect(565, 131, 160, 5);

        const domeGrad = fCtx.createRadialGradient(635, 112, 4, 645, 120, 44);
        domeGrad.addColorStop(0, "#f1f5f9");
        domeGrad.addColorStop(1, "#334155");
        fCtx.fillStyle = domeGrad;
        fCtx.beginPath();
        fCtx.ellipse(645, 120, 46, 19, 0.05, Math.PI, Math.PI * 2);
        fCtx.fill();
        fCtx.restore();
      }

      const finalUrl = finalCanvas.toDataURL("image/png");
      const approxBytes = Math.round((finalUrl.length * 3) / 4);
      loadImageFromDataUrl(finalUrl, "contoh-foto-berwarna-tempelan.png", approxBytes);
    };

    baseImg.src = baseUrl;
  }

  function renderDetectedOverlay(targetCanvas, sourceCanvas, regions) {
    const width = sourceCanvas.width;
    const height = sourceCanvas.height;
    targetCanvas.width = width;
    targetCanvas.height = height;

    const ctx = targetCanvas.getContext("2d");
    ctx.drawImage(sourceCanvas, 0, 0);

    regions.forEach((region) => {
      const strokeColor =
        region.level === "Tinggi"
          ? "#ef4444"
          : region.level === "Sedang"
          ? "#f59e0b"
          : "#38bdf8";

      ctx.save();
      ctx.fillStyle =
        region.level === "Tinggi"
          ? "rgba(239, 68, 68, 0.14)"
          : "rgba(245, 158, 11, 0.14)";
      ctx.fillRect(region.x, region.y, region.width, region.height);

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(2, Math.round(width / 320));
      ctx.strokeRect(region.x, region.y, region.width, region.height);

      const fontSize = Math.max(11, Math.round(width / 62));
      ctx.font = `bold ${fontSize}px sans-serif`;
      const labelText = `${region.code} (${region.confidence}%)`;
      const textWidth = ctx.measureText(labelText).width;
      const badgeH = fontSize + 7;
      const badgeY = region.y >= badgeH ? region.y - badgeH : region.y;
      const badgeX = Math.min(width - textWidth - 12, Math.max(0, region.x));

      ctx.fillStyle = strokeColor;
      ctx.fillRect(badgeX, badgeY, textWidth + 10, badgeH);

      ctx.fillStyle = "#ffffff";
      ctx.fillText(labelText, badgeX + 5, badgeY + fontSize);
      ctx.restore();
    });
  }

  function syncSliderCanvases() {
    const w = dom.originalCanvas.width;
    const h = dom.originalCanvas.height;

    dom.sliderBaseCanvas.width = w;
    dom.sliderBaseCanvas.height = h;
    dom.sliderBaseCanvas.getContext("2d").drawImage(dom.detectedCanvas, 0, 0);

    dom.sliderTopCanvas.width = w;
    dom.sliderTopCanvas.height = h;
    dom.sliderTopCanvas.getContext("2d").drawImage(dom.originalCanvas, 0, 0);

    updateSliderPosition(dom.compareRange.value);
  }

  function updateSliderPosition(percentValue) {
    const clamped = Math.max(0, Math.min(100, Number(percentValue)));
    dom.sliderOverlayClip.style.width = `${clamped}%`;
    dom.sliderDivider.style.left = `${clamped}%`;
  }

  function updateResultsUI(analysisResult, elapsedMs) {
    const { regions, suspiciousRatioPercent } = analysisResult;
    const sensLabel = SENSITIVITY_LABELS[state.sensitivity] || "Sedang";
    const modeLabel = MODE_META[state.analysisMode].label;

    let overallLevel = "Tidak Terdeteksi";
    let pillClass = "indication-low";
    let summaryText = `Fitur aktif: ${modeLabel}. Tidak ditemukan area yang memenuhi ambang batas deteksi. Distribusi kompresi, tekstur, dan derau piksel terlihat konsisten pada sensitivitas saat ini.`;

    if (regions.length > 0) {
      const hasHigh = regions.some((r) => r.level === "Tinggi");
      const hasMedium = regions.some((r) => r.level === "Sedang");

      if (hasHigh) {
        overallLevel = "Tinggi";
        pillClass = "indication-high";
        summaryText = `Fitur aktif: ${modeLabel}. Terdeteksi ${regions.length} Area Mencurigakan dengan indikasi manipulasi yang menonjol. Periksa koordinat dan keterangan temuan pada tabel Detail Area di bawah.`;
      } else if (hasMedium) {
        overallLevel = "Sedang";
        pillClass = "indication-medium";
        summaryText = `Fitur aktif: ${modeLabel}. Terdeteksi ${regions.length} Area Mencurigakan dengan anomali kompresi atau permukaan lokal yang moderat dibandingkan area sekitarnya.`;
      } else {
        overallLevel = "Rendah";
        pillClass = "indication-low";
        summaryText = `Fitur aktif: ${modeLabel}. Terdeteksi ${regions.length} area minor yang melewati ambang batas bawah. Disarankan memeriksa kesesuaian visual pada perbandingan geser.`;
      }
    }

    dom.metaProcessTime.textContent = `${elapsedMs} md`;
    dom.metaIndicationLevel.textContent = overallLevel;

    dom.summaryStatusPill.className = `indication-pill ${pillClass}`;
    dom.summaryStatusPill.textContent = `Tingkat Indikasi: ${overallLevel}`;
    dom.summaryDescription.textContent = summaryText;

    dom.kpiDetectedCount.textContent = `${regions.length} Area`;
    dom.kpiIndicationLevel.textContent = overallLevel;
    dom.kpiSuspiciousPercent.textContent = `${suspiciousRatioPercent}%`;
    dom.kpiSensitivityUsed.textContent = `${sensLabel} • ${modeLabel}`;
    dom.detailCountLabel.textContent = `${regions.length} Area Terdeteksi`;

    dom.detailTableBody.innerHTML = "";

    if (regions.length === 0) {
      dom.noDetectionNotice.classList.remove("hidden");
      dom.detailTableWrapper.classList.add("hidden");
    } else {
      dom.noDetectionNotice.classList.add("hidden");
      dom.detailTableWrapper.classList.remove("hidden");

      regions.forEach((region) => {
        const tr = document.createElement("tr");
        const badgeClass =
          region.level === "Tinggi"
            ? "indication-high"
            : region.level === "Sedang"
            ? "indication-medium"
            : "indication-low";

        tr.innerHTML = `
          <td><strong>${region.code}</strong></td>
          <td>X: ${region.x}, Y: ${region.y}</td>
          <td>${region.width} × ${region.height} piksel</td>
          <td>${region.areaPercent}%</td>
          <td>${region.confidence}%</td>
          <td><span class="indication-pill ${badgeClass}">${region.level}</span></td>
          <td>${region.findingNote}</td>
        `;
        dom.detailTableBody.appendChild(tr);
      });
    }

    state.lastReportData = {
      timestamp: new Date().toLocaleString("id-ID", {
        dateStyle: "full",
        timeStyle: "medium"
      }),
      fileName: state.fileName,
      resolution: `${state.naturalWidth} × ${state.naturalHeight} piksel`,
      fileSize: formatFileSize(state.fileSizeBytes),
      processTime: `${elapsedMs} milidetik`,
      modeLabel,
      sensitivity: sensLabel,
      overallLevel,
      suspiciousRatioPercent: `${suspiciousRatioPercent}%`,
      summaryText,
      regions
    };
  }

  async function runImageAnalysis() {
    if (!state.sourceImage || state.isProcessing) return;

    const moduleObj =
      state.analysisMode === "document" ? window.DocForensics : window.PhotoForensics;

    if (!moduleObj || typeof moduleObj.analyze !== "function") {
      showToast("Modul analisis belum termuat. Pastikan doc-forensics.js dan photo-forensics.js dimuat di HTML.", "error");
      return;
    }

    state.isProcessing = true;
    dom.startAnalysisBtn.disabled = true;
    dom.reanalyzeBtn.disabled = true;
    dom.processingBox.classList.remove("hidden");

    setSystemStatus("processing", "Sedang Memproses");
    showToast("Sedang menganalisis gambar, harap tunggu.", "info");

    await new Promise((resolve) => setTimeout(resolve, 60));

    try {
      const startTime = performance.now();
      const maxDim = moduleObj.maxDimension || 960;

      let procW = state.naturalWidth;
      let procH = state.naturalHeight;
      if (Math.max(procW, procH) > maxDim) {
        const ratio = maxDim / Math.max(procW, procH);
        procW = Math.round(procW * ratio);
        procH = Math.round(procH * ratio);
      }

      dom.originalCanvas.width = procW;
      dom.originalCanvas.height = procH;
      const origCtx = dom.originalCanvas.getContext("2d");
      origCtx.drawImage(state.sourceImage, 0, 0, procW, procH);

      const result = await moduleObj.analyze(dom.originalCanvas, state.sensitivity);

      dom.differenceCanvas.width = procW;
      dom.differenceCanvas.height = procH;
      dom.differenceCanvas.getContext("2d").putImageData(result.diffImageData, 0, 0);

      dom.edgeCanvas.width = procW;
      dom.edgeCanvas.height = procH;
      dom.edgeCanvas.getContext("2d").putImageData(result.edgeImageData, 0, 0);

      dom.thresholdCanvas.width = procW;
      dom.thresholdCanvas.height = procH;
      dom.thresholdCanvas.getContext("2d").putImageData(result.thresholdImageData, 0, 0);

      renderDetectedOverlay(dom.detectedCanvas, dom.originalCanvas, result.regions);
      syncSliderCanvases();

      const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));
      updateResultsUI(result, elapsedMs);

      dom.resultsSection.classList.remove("hidden");
      setSystemStatus("done", "Analisis Selesai");

      if (result.regions.length === 0) {
        showToast("Tidak ditemukan area yang memenuhi ambang batas deteksi.", "info");
      } else {
        showToast("Analisis berhasil diselesaikan.", "success");
      }

      dom.resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      console.error(error);
      setSystemStatus("error", "Terjadi Kesalahan");
      showToast("Terjadi kesalahan saat memproses gambar. Silakan coba kembali.", "error");
    } finally {
      state.isProcessing = false;
      dom.processingBox.classList.add("hidden");
      dom.startAnalysisBtn.disabled = false;
      dom.reanalyzeBtn.disabled = false;
    }
  }

  function downloadVisualResult() {
    if (!state.lastReportData) return;

    const w = dom.originalCanvas.width;
    const h = dom.originalCanvas.height;
    const padding = 20;
    const headerH = 54;

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = w * 2 + padding * 3;
    exportCanvas.height = h * 2 + headerH + padding * 3;

    const ctx = exportCanvas.getContext("2d");
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(
      `PixelTrace — Hasil Pengolahan Citra (${state.fileName} • ${state.lastReportData.modeLabel})`,
      padding,
      34
    );

    const panels = [
      { canvas: dom.detectedCanvas, title: "Area yang Terindikasi", x: padding, y: headerH },
      { canvas: dom.differenceCanvas, title: "Peta Perbedaan (ELA)", x: w + padding * 2, y: headerH },
      { canvas: dom.edgeCanvas, title: "Peta Tepi (Sobel)", x: padding, y: headerH + h + padding },
      { canvas: dom.thresholdCanvas, title: "Peta Ambang Batas", x: w + padding * 2, y: headerH + h + padding }
    ];

    panels.forEach((panel) => {
      ctx.drawImage(panel.canvas, panel.x, panel.y, w, h);
      ctx.fillStyle = "rgba(11, 17, 32, 0.82)";
      ctx.fillRect(panel.x, panel.y, 210, 28);
      ctx.fillStyle = "#38bdf8";
      ctx.font = "bold 13px sans-serif";
      ctx.fillText(panel.title, panel.x + 10, panel.y + 19);
    });

    const link = document.createElement("a");
    link.download = `Hasil-Analisis-PixelTrace-${Date.now()}.png`;
    link.href = exportCanvas.toDataURL("image/png");
    link.click();

    showToast("Hasil pengolahan citra berhasil diunduh.", "success");
  }

  function downloadHtmlReport() {
    if (!state.lastReportData) return;

    const r = state.lastReportData;
    const detectedImgData = dom.detectedCanvas.toDataURL("image/png");
    const diffImgData = dom.differenceCanvas.toDataURL("image/png");
    const edgeImgData = dom.edgeCanvas.toDataURL("image/png");
    const threshImgData = dom.thresholdCanvas.toDataURL("image/png");

    const rowsHtml =
      r.regions.length === 0
        ? `<tr><td colspan="6" style="text-align:center;">Tidak ditemukan area yang memenuhi ambang batas deteksi.</td></tr>`
        : r.regions
            .map(
              (item) => `
          <tr>
            <td><strong>${item.code}</strong></td>
            <td>X: ${item.x}, Y: ${item.y}</td>
            <td>${item.width} × ${item.height} piksel</td>
            <td>${item.areaPercent}%</td>
            <td>${item.confidence}% (${item.level})</td>
            <td>${item.findingNote}</td>
          </tr>`
            )
            .join("");

    const reportHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Laporan Analisis PixelTrace — ${r.fileName}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1e293b; margin: 32px; line-height: 1.5; }
    h1 { color: #0f172a; margin-bottom: 4px; }
    .sub { color: #475569; margin-bottom: 24px; }
    .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
    figure { margin: 0; border: 1px solid #cbd5e1; padding: 10px; border-radius: 8px; }
    img { width: 100%; height: auto; display: block; }
    figcaption { font-weight: bold; margin-top: 8px; font-size: 13px; }
  </style>
</head>
<body>
  <h1>Laporan Pemeriksaan Forensik Citra Digital — PixelTrace</h1>
  <p class="sub">Waktu Pembuatan Laporan: ${r.timestamp}</p>

  <div class="box">
    <h2>Informasi Berkas &amp; Parameter</h2>
    <table>
      <tr><th>Nama Berkas</th><td>${r.fileName}</td><th>Resolusi Gambar</th><td>${r.resolution}</td></tr>
      <tr><th>Ukuran Berkas</th><td>${r.fileSize}</td><th>Waktu Pemrosesan</th><td>${r.processTime}</td></tr>
      <tr><th>Jenis Pemeriksaan</th><td>${r.modeLabel}</td><th>Sensitivitas Deteksi</th><td>${r.sensitivity}</td></tr>
      <tr><th>Tingkat Indikasi</th><td colspan="3"><strong>${r.overallLevel}</strong></td></tr>
    </table>
  </div>

  <div class="box">
    <h2>Ringkasan Analisis</h2>
    <p>${r.summaryText}</p>
    <p><strong>Jumlah Area Terdeteksi:</strong> ${r.regions.length} Area (${r.suspiciousRatioPercent} dari total piksel)</p>
  </div>

  <div class="box">
    <h2>Hasil Pengolahan Citra</h2>
    <div class="grid">
      <figure><img src="${detectedImgData}" alt="Area yang Terindikasi" /><figcaption>Area yang Terindikasi</figcaption></figure>
      <figure><img src="${diffImgData}" alt="Peta Perbedaan" /><figcaption>Peta Perbedaan (Multi-Quality ELA)</figcaption></figure>
      <figure><img src="${edgeImgData}" alt="Peta Tepi" /><figcaption>Peta Tepi (Sobel)</figcaption></figure>
      <figure><img src="${threshImgData}" alt="Peta Ambang Batas" /><figcaption>Peta Ambang Batas (Thresholding)</figcaption></figure>
    </div>
  </div>

  <div class="box">
    <h2>Detail Area</h2>
    <table>
      <thead>
        <tr>
          <th>Kode Area</th>
          <th>Koordinat</th>
          <th>Dimensi</th>
          <th>Proporsi Luas</th>
          <th>Tingkat Indikasi</th>
          <th>Keterangan Temuan</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
</body>
</html>`;

    const blob = new Blob([reportHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan-PixelTrace-${Date.now()}.html`;
    link.click();
    URL.revokeObjectURL(url);

    showToast("Laporan analisis berhasil diunduh.", "success");
  }

  function clearWorkspaceState() {
    state.sourceImage = null;
    state.fileName = "";
    state.fileSizeBytes = 0;
    state.naturalWidth = 0;
    state.naturalHeight = 0;
    state.lastReportData = null;

    dom.imageFileInput.value = "";
    dom.previewThumbnail.removeAttribute("src");
    dom.dropZonePreview.classList.add("hidden");
    dom.dropZoneEmpty.classList.remove("hidden");

    dom.metaResolution.textContent = "-";
    dom.metaFileSize.textContent = "-";
    dom.metaProcessTime.textContent = "-";
    dom.metaIndicationLevel.textContent = "-";

    dom.startAnalysisBtn.disabled = true;
    dom.reanalyzeBtn.disabled = true;
    dom.resetBtn.disabled = true;
    dom.resultsSection.classList.add("hidden");

    setSystemStatus("idle", "Siap Menganalisis");
  }

  function bindEvents() {
    ensureModeButtonsClickable();

    document.querySelectorAll(".pt-mode-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        setActiveMode(btn.dataset.mode);
        if (state.lastReportData) {
          showToast(
            `Mode diubah ke ${MODE_META[state.analysisMode].label}. Klik Analisis Ulang untuk memperbarui hasil.`,
            "info"
          );
        }
      });
    });

    dom.chooseImageBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dom.imageFileInput.click();
    });

    dom.changeImageBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dom.imageFileInput.click();
    });

    dom.dropZone.addEventListener("click", () => {
      if (!state.sourceImage) {
        dom.imageFileInput.click();
      }
    });

    dom.dropZone.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !state.sourceImage) {
        e.preventDefault();
        dom.imageFileInput.click();
      }
    });

    dom.imageFileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleFileSelection(file);
    });

    ["dragenter", "dragover"].forEach((evtName) => {
      dom.dropZone.addEventListener(evtName, (e) => {
        e.preventDefault();
        dom.dropZone.classList.add("drag-over");
      });
    });

    ["dragleave", "drop"].forEach((evtName) => {
      dom.dropZone.addEventListener(evtName, (e) => {
        e.preventDefault();
        dom.dropZone.classList.remove("drag-over");
      });
    });

    dom.dropZone.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFileSelection(file);
    });

    dom.sampleManipulatedBtn.addEventListener("click", () => {
      setActiveMode("document");
      generateSyntheticDocument(true);
    });

    dom.sampleAuthenticBtn.addEventListener("click", () => {
      setActiveMode("document");
      generateSyntheticDocument(false);
    });

    if (dom.samplePhotoSplicedBtn) {
      dom.samplePhotoSplicedBtn.addEventListener("click", () => {
        setActiveMode("photo");
        generateSyntheticColorPhoto(true);
      });
    }

    dom.sensButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        dom.sensButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.sensitivity = btn.dataset.sensitivity;
      });
    });

    dom.startAnalysisBtn.addEventListener("click", runImageAnalysis);
    dom.reanalyzeBtn.addEventListener("click", runImageAnalysis);

    dom.removeImageBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openConfirmModal(
        "Hapus Gambar",
        "Apakah Anda yakin ingin menghapus gambar yang saat ini dimuat?",
        "Ya, Hapus Gambar",
        () => {
          clearWorkspaceState();
          showToast("Gambar telah dihapus dari area kerja.", "info");
        }
      );
    });

    dom.resetBtn.addEventListener("click", () => {
      openConfirmModal(
        "Atur Ulang",
        "Seluruh gambar dan hasil analisis saat ini akan dibersihkan. Lanjutkan?",
        "Ya, Atur Ulang",
        () => {
          clearWorkspaceState();
          showToast("Tampilan dan data analisis telah diatur ulang.", "info");
        }
      );
    });

    dom.modalCancelBtn.addEventListener("click", closeConfirmModal);
    dom.modalConfirmBtn.addEventListener("click", () => {
      const callback = state.pendingConfirmCallback;
      closeConfirmModal();
      if (typeof callback === "function") callback();
    });

    dom.tabButtons.forEach((tab) => {
      tab.addEventListener("click", () => {
        dom.tabButtons.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");

        if (tab.dataset.view === "slider") {
          dom.sideBySideView.classList.add("hidden");
          dom.sliderView.classList.remove("hidden");
          syncSliderCanvases();
        } else {
          dom.sliderView.classList.add("hidden");
          dom.sideBySideView.classList.remove("hidden");
        }
      });
    });

    dom.compareRange.addEventListener("input", (e) => {
      updateSliderPosition(e.target.value);
    });

    dom.downloadResultBtn.addEventListener("click", downloadVisualResult);
    dom.downloadReportBtn.addEventListener("click", downloadHtmlReport);

    dom.navLinks.forEach((link) => {
      link.addEventListener("click", () => {
        dom.navLinks.forEach((l) => l.classList.remove("active"));
        link.classList.add("active");
      });
    });
  }

  bindEvents();
})();