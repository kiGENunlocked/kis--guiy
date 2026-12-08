(() => {
  const MAX_BYTES = 15 * 1024 * 1024;
  const MAX_FILES = 10;
  const MAX_RESULTS = 20;

  let apiUrl = "";
  let serverOnline = false;
  let chatReady = false;

  let fileSeq = 0;
  let selectedFiles = [];
  let completedResults = [];
  let resultSeq = 0;
  let batchRunning = false;
  let batchCancelled = false;

  let chatHistory = [];
  let chatStreaming = false;
  let savedScrollY = 0;
  let viewportSyncTimers = [];

  const serverBadge = document.getElementById("serverBadge");
  const serverStatusText = document.getElementById("serverStatusText");
  const refreshStatusBtn = document.getElementById("refreshStatusBtn");
  const ramMeter = document.getElementById("ramMeter");
  const ramBarFill = document.getElementById("ramBarFill");
  const vramMeter = document.getElementById("vramMeter");
  const vramBarFill = document.getElementById("vramBarFill");
  const openChatTopBtn = document.getElementById("openChatTopBtn");
  const bgCanvas = document.getElementById("bgCanvas");

  const chatModal = document.getElementById("chatModal");
  const chatDialog = document.getElementById("chatDialog");
  const closeChatBtn = document.getElementById("closeChatBtn");
  const clearChatBtn = document.getElementById("clearChatBtn");
  const chatModePill = document.getElementById("chatModePill");
  const chatRamMeter = document.getElementById("chatRamMeter");
  const chatRamBarFill = document.getElementById("chatRamBarFill");
  const chatVramMeter = document.getElementById("chatVramMeter");
  const chatVramBarFill = document.getElementById("chatVramBarFill");
  const chatMessages = document.getElementById("chatMessages");
  const chatErrorBox = document.getElementById("chatErrorBox");
  const chatComposer = document.querySelector(".chat-composer");
  const chatInput = document.getElementById("chatInput");
  const sendChatBtn = document.getElementById("sendChatBtn");

  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("fileInput");
  const dropPlaceholder = document.getElementById("dropPlaceholder");
  const previewWrapper = document.getElementById("previewWrapper");
  const selectedCountBadge = document.getElementById("selectedCountBadge");
  const addMoreImagesBtn = document.getElementById("addMoreImagesBtn");
  const clearImagesBtn = document.getElementById("clearImagesBtn");
  const selectedThumbs = document.getElementById("selectedThumbs");
  const promptInput = document.getElementById("promptInput");
  const stepsRange = document.getElementById("stepsRange");
  const stepsValue = document.getElementById("stepsValue");
  const guidanceRange = document.getElementById("guidanceRange");
  const guidanceValue = document.getElementById("guidanceValue");
  const submitBtn = document.getElementById("submitBtn");
  const errorBox = document.getElementById("errorBox");

  const idleState = document.getElementById("idleState");
  const progressState = document.getElementById("progressState");
  const batchOverallBlock = document.getElementById("batchOverallBlock");
  const batchOverallLabel = document.getElementById("batchOverallLabel");
  const batchOverallPercent = document.getElementById("batchOverallPercent");
  const batchProgressFill = document.getElementById("batchProgressFill");
  const cancelBatchBtn = document.getElementById("cancelBatchBtn");
  const progressLabel = document.getElementById("progressLabel");
  const progressPercent = document.getElementById("progressPercent");
  const progressFill = document.getElementById("progressFill");
  const queueMeta = document.getElementById("queueMeta");
  const batchQueueList = document.getElementById("batchQueueList");

  const resultsSection = document.getElementById("resultsSection");
  const resultsCountBadge = document.getElementById("resultsCountBadge");
  const downloadAllBtn = document.getElementById("downloadAllBtn");
  const clearResultsBtn = document.getElementById("clearResultsBtn");
  const resultsGrid = document.getElementById("resultsGrid");
  const toastStack = document.getElementById("toastStack");
  const imageLightbox = document.getElementById("imageLightbox");
  const closeLightboxBtn = document.getElementById("closeLightboxBtn");
  const lightboxImage = document.getElementById("lightboxImage");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const footerInfo = document.getElementById("footerInfo");

  /* === Interactive Background, Spotlight, Ripples, Toasts & Lightbox === */
  function showToast(message, type = "info") {
    if (!toastStack || !message) return;
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toastStack.appendChild(toast);
    while (toastStack.children.length > 3) {
      toastStack.firstElementChild.remove();
    }
    setTimeout(() => {
      toast.classList.add("is-hiding");
      setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  function initAmbientCanvas() {
    if (!bgCanvas) return;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const ctx = bgCanvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = null;
    const pointer = { x: -9999, y: -9999 };
    const particles = Array.from({ length: 34 }, (_, idx) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00038,
      vy: (Math.random() - 0.5) * 0.00038,
      r: 1.4 + (idx % 3) * 0.65,
      cyan: idx % 2 === 0,
    }));

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      bgCanvas.width = Math.round(width * dpr);
      bgCanvas.height = Math.round(height * dpr);
      bgCanvas.style.width = `${width}px`;
      bgCanvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function tick() {
      if (document.hidden) {
        rafId = null;
        return;
      }
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > 1) p.vx *= -1;
        if (p.y < 0 || p.y > 1) p.vy *= -1;

        const px = p.x * width;
        const py = p.y * height;

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = px - q.x * width;
          const dy = py - q.y * height;
          const dist = Math.hypot(dx, dy);
          if (dist < 115) {
            const alpha = (1 - dist / 115) * 0.14;
            ctx.strokeStyle = `rgba(129, 140, 248, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(q.x * width, q.y * height);
            ctx.stroke();
          }
        }

        const pDist = Math.hypot(px - pointer.x, py - pointer.y);
        if (pDist < 140) {
          const boost = (1 - pDist / 140) * 0.22;
          ctx.strokeStyle = `rgba(34, 211, 238, ${boost.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }

        ctx.fillStyle = p.cyan ? "rgba(34, 211, 238, 0.55)" : "rgba(129, 140, 248, 0.55)";
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = requestAnimationFrame(tick);
    }

    resize();
    rafId = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !rafId) {
        rafId = requestAnimationFrame(tick);
      }
    });
  }

  function attachRippleEffects() {
    document.addEventListener("pointerdown", (e) => {
      const target = e.target.closest(".primary-btn, .secondary-btn, .chat-hero-btn, .chip, .icon-btn");
      if (!target || target.disabled) return;
      target.classList.add("ripple-host");
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2.1;
      const wave = document.createElement("span");
      wave.className = "ripple-wave";
      wave.style.width = `${size}px`;
      wave.style.height = `${size}px`;
      wave.style.left = `${e.clientX - rect.left}px`;
      wave.style.top = `${e.clientY - rect.top}px`;
      target.appendChild(wave);
      setTimeout(() => wave.remove(), 560);
    });

    if (window.matchMedia && !window.matchMedia("(pointer: coarse)").matches) {
      document.querySelectorAll(".card").forEach((card) => {
        card.addEventListener("pointermove", (e) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
          card.style.setProperty("--my", `${e.clientY - rect.top}px`);
        });
      });
    }
  }

  function openLightbox(src, caption) {
    if (!imageLightbox || !src) return;
    lightboxImage.src = src;
    lightboxCaption.textContent = caption || "";
    imageLightbox.classList.remove("hidden");
  }

  function closeLightbox() {
    if (!imageLightbox) return;
    imageLightbox.classList.add("hidden");
    lightboxImage.src = "";
  }

  closeLightboxBtn.addEventListener("click", closeLightbox);
  imageLightbox.addEventListener("click", (e) => {
    if (e.target === imageLightbox) closeLightbox();
  });

  function setError(message) {
    if (!message) {
      errorBox.classList.add("hidden");
      errorBox.textContent = "";
      return;
    }
    errorBox.textContent = message;
    errorBox.classList.remove("hidden");
  }

  function setChatError(message) {
    if (!message) {
      chatErrorBox.classList.add("hidden");
      chatErrorBox.textContent = "";
      return;
    }
    chatErrorBox.textContent = message;
    chatErrorBox.classList.remove("hidden");
  }

  function setAnimatedBar(fillEl, pct) {
    if (!fillEl) return;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    fillEl.style.width = `${clamped}%`;
    fillEl.classList.toggle("is-empty", clamped <= 0);
  }

  function updateSubmitState() {
    if (batchRunning) {
      submitBtn.textContent = "Bearbeitung läuft…";
    } else if (selectedFiles.length > 1) {
      submitBtn.textContent = `${selectedFiles.length} Bilder nacheinander bearbeiten`;
    } else {
      submitBtn.textContent = "Bild bearbeiten";
    }

    const ready = serverOnline && selectedFiles.length > 0 && promptInput.value.trim().length > 0 && !batchRunning;
    submitBtn.disabled = !ready;
    addMoreImagesBtn.disabled = batchRunning || selectedFiles.length >= MAX_FILES;
    clearImagesBtn.disabled = batchRunning || selectedFiles.length === 0;
  }

  function updateChatSendState() {
    const ready = Boolean(apiUrl) && !chatStreaming && chatInput.value.trim().length > 0;
    sendChatBtn.disabled = !ready;
  }

  function setStatus(mode, text) {
    serverBadge.className = `status-pill ${mode}`;
    serverStatusText.textContent = text;
  }

  function setMeter(meterEl, fillEl, pct) {
    if (!meterEl || !fillEl) return;
    fillEl.classList.remove("meter-low", "meter-mid", "meter-high", "is-empty");
    if (typeof pct !== "number" || Number.isNaN(pct)) {
      fillEl.style.width = "0%";
      fillEl.classList.add("is-empty");
      meterEl.setAttribute("aria-valuenow", "0");
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    fillEl.style.width = `${Math.max(5, clamped)}%`;
    if (clamped >= 85) {
      fillEl.classList.add("meter-high");
    } else if (clamped >= 65) {
      fillEl.classList.add("meter-mid");
    } else {
      fillEl.classList.add("meter-low");
    }
    meterEl.setAttribute("aria-valuenow", String(clamped));
  }

  function updateLoadDisplay(info) {
    if (!info) {
      setMeter(ramMeter, ramBarFill, null);
      setMeter(vramMeter, vramBarFill, null);
      setMeter(chatRamMeter, chatRamBarFill, null);
      setMeter(chatVramMeter, chatVramBarFill, null);
      chatModePill.textContent = "Offline";
      return;
    }
    setMeter(ramMeter, ramBarFill, info.ram_percent);
    setMeter(vramMeter, vramBarFill, info.vram_percent);
    setMeter(chatRamMeter, chatRamBarFill, info.ram_percent);
    setMeter(chatVramMeter, chatVramBarFill, info.vram_percent);

    if (!info.chat_ready) {
      chatModePill.textContent = "Chat startet…";
    } else if (info.chat_mode === "ram") {
      chatModePill.textContent = "RAM-Ausweichmodus";
    } else if (info.chat_mode === "ondemand") {
      chatModePill.textContent = "Bereit (On-Demand)";
    } else {
      chatModePill.textContent = "Schnellmodus";
    }
  }

  async function loadServerConfig() {
    try {
      const resp = await fetch(`server-config.json?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return "";
      const data = await resp.json();
      const rawUrl = (data.apiUrl || "").trim().replace(/\/+$/, "");
      if (data.updatedAt) {
        footerInfo.textContent = `Status aktualisiert: ${new Date(data.updatedAt).toLocaleString("de-DE")}`;
      }
      return rawUrl;
    } catch {
      return "";
    }
  }

  async function checkHealth() {
    const latestUrl = await loadServerConfig();
    if (latestUrl) {
      apiUrl = latestUrl;
    }
    if (!apiUrl) {
      serverOnline = false;
      chatReady = false;
      setStatus("status-offline", "Server aktuell Offline");
      updateLoadDisplay(null);
      updateSubmitState();
      updateChatSendState();
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(`${apiUrl}/api/health`, {
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);
      if (!resp.ok) throw new Error("Healthcheck failed");
      const info = await resp.json();
      chatReady = Boolean(info.chat_ready);
      updateLoadDisplay(info);

      if (info.comfyui_ready) {
        serverOnline = true;
        if (info.prewarming) {
          setStatus("status-online", "Server Online • Modell wärmt vor…");
        } else {
          const qText = info.queue_length > 0 ? ` • Warteschlange: ${info.queue_length}` : "";
          setStatus("status-online", `Server Online${qText}`);
        }
      } else {
        serverOnline = false;
        setStatus("status-checking", "Server startet noch…");
      }
    } catch {
      serverOnline = false;
      chatReady = false;
      setStatus("status-offline", "Server aktuell Offline");
      updateLoadDisplay(null);
    }
    updateSubmitState();
    updateChatSendState();
  }

  /* === Multi-Image Selection (1 to 10) === */
  function renderSelectedFiles() {
    selectedThumbs.innerHTML = "";
    const count = selectedFiles.length;
    selectedCountBadge.textContent = `${count} / ${MAX_FILES} Bilder`;

    if (count === 0) {
      dropPlaceholder.classList.remove("hidden");
      previewWrapper.classList.add("hidden");
      updateSubmitState();
      return;
    }

    dropPlaceholder.classList.add("hidden");
    previewWrapper.classList.remove("hidden");

    selectedFiles.forEach((entry, index) => {
      const card = document.createElement("div");
      card.className = "thumb-item";

      const img = document.createElement("img");
      img.src = entry.url;
      img.alt = entry.name;

      const idxBadge = document.createElement("span");
      idxBadge.className = "thumb-index";
      idxBadge.textContent = String(index + 1);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "thumb-remove";
      removeBtn.textContent = "×";
      removeBtn.title = "Bild entfernen";
      removeBtn.setAttribute("aria-label", `${entry.name} entfernen`);
      removeBtn.disabled = batchRunning;
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (batchRunning) return;
        URL.revokeObjectURL(entry.url);
        selectedFiles = selectedFiles.filter((item) => item.id !== entry.id);
        renderSelectedFiles();
      });

      const caption = document.createElement("span");
      caption.className = "thumb-name";
      caption.textContent = entry.name;

      card.appendChild(img);
      card.appendChild(idxBadge);
      card.appendChild(removeBtn);
      card.appendChild(caption);
      selectedThumbs.appendChild(card);
    });

    updateSubmitState();
  }

  function addFiles(fileList) {
    if (batchRunning) return;
    setError("");
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const warnings = [];
    let skippedLimit = 0;
    let addedCount = 0;

    for (const file of incoming) {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        warnings.push(`„${file.name}“ übersprungen (nur PNG, JPG oder WebP).`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        warnings.push(`„${file.name}“ ist größer als 15 MB.`);
        continue;
      }
      if (selectedFiles.length >= MAX_FILES) {
        skippedLimit += 1;
        continue;
      }
      fileSeq += 1;
      addedCount += 1;
      selectedFiles.push({
        id: fileSeq,
        file,
        name: file.name || `bild_${fileSeq}.png`,
        url: URL.createObjectURL(file),
      });
    }

    if (skippedLimit > 0) {
      warnings.push(`Maximal ${MAX_FILES} Bilder gleichzeitig möglich (${skippedLimit} übersprungen).`);
    }
    if (warnings.length > 0) {
      setError(warnings[0]);
      showToast(warnings[0], "warn");
    } else if (addedCount > 0) {
      showToast(addedCount === 1 ? "1 Bild hinzugefügt" : `${addedCount} Bilder hinzugefügt`, "info");
    }

    renderSelectedFiles();
  }

  function clearAllSelectedFiles() {
    if (batchRunning) return;
    selectedFiles.forEach((entry) => URL.revokeObjectURL(entry.url));
    selectedFiles = [];
    fileInput.value = "";
    setError("");
    renderSelectedFiles();
  }

  dropZone.addEventListener("click", (e) => {
    if (batchRunning) return;
    if (e.target.closest(".thumb-remove") || e.target.closest("button")) return;
    if (selectedFiles.length === 0) {
      fileInput.click();
    }
  });

  dropZone.addEventListener("keydown", (e) => {
    if (batchRunning) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (selectedFiles.length < MAX_FILES) fileInput.click();
    }
  });

  addMoreImagesBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!batchRunning && selectedFiles.length < MAX_FILES) {
      fileInput.click();
    }
  });

  clearImagesBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    clearAllSelectedFiles();
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files.length > 0) {
      addFiles(fileInput.files);
    }
    fileInput.value = "";
  });

  dropZone.addEventListener("dragover", (e) => {
    if (batchRunning) return;
    e.preventDefault();
    dropZone.classList.add("dragover");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (batchRunning) return;
    if (e.dataTransfer?.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  });

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      promptInput.value = chip.dataset.prompt || "";
      promptInput.classList.remove("prompt-flash");
      void promptInput.offsetWidth;
      promptInput.classList.add("prompt-flash");
      updateSubmitState();
      promptInput.focus();
    });
  });

  promptInput.addEventListener("input", updateSubmitState);
  stepsRange.addEventListener("input", () => {
    stepsValue.textContent = stepsRange.value;
  });
  guidanceRange.addEventListener("input", () => {
    guidanceValue.textContent = Number(guidanceRange.value).toFixed(1);
  });

  refreshStatusBtn.addEventListener("click", () => {
    refreshStatusBtn.classList.remove("is-spinning");
    void refreshStatusBtn.offsetWidth;
    refreshStatusBtn.classList.add("is-spinning");
    setStatus("status-checking", "Prüfe Server-Status…");
    checkHealth();
  });

  async function parseJsonSafe(resp) {
    try {
      return await resp.json();
    } catch {
      return null;
    }
  }

  /* === Results Gallery === */
  function safeDownloadName(seq, originalName) {
    const stem = (originalName || "bild").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_");
    return `ki_bearbeitet_${seq}_${stem.slice(0, 28) || "bild"}.png`;
  }

  function renderResultsGallery() {
    resultsGrid.innerHTML = "";
    const count = completedResults.length;
    if (count === 0) {
      resultsSection.classList.add("hidden");
      downloadAllBtn.classList.add("hidden");
      resultsCountBadge.textContent = "0 fertig";
      return;
    }

    resultsSection.classList.remove("hidden");
    resultsCountBadge.textContent = `${count} fertig`;
    if (count >= 2) {
      downloadAllBtn.textContent = `Alle herunterladen (${count})`;
      downloadAllBtn.classList.remove("hidden");
    } else {
      downloadAllBtn.classList.add("hidden");
    }

    for (const res of completedResults) {
      const card = document.createElement("article");
      card.className = "result-item-card";

      const head = document.createElement("div");
      head.className = "result-item-head";

      const badge = document.createElement("span");
      badge.className = "value-tag";
      badge.textContent = `Bild #${res.seq}`;

      const nameEl = document.createElement("span");
      nameEl.className = "result-item-name";
      nameEl.textContent = res.name;

      head.appendChild(badge);
      head.appendChild(nameEl);

      const compare = document.createElement("div");
      compare.className = "compare-grid";

      const beforeFig = document.createElement("figure");
      beforeFig.className = "compare-item";
      const beforeCap = document.createElement("figcaption");
      beforeCap.textContent = "Vorher";
      const beforeImg = document.createElement("img");
      beforeImg.src = res.beforeUrl;
      beforeImg.alt = `Originalbild ${res.name}`;
      beforeImg.addEventListener("click", () => openLightbox(res.beforeUrl, `Vorher • ${res.name}`));
      beforeFig.appendChild(beforeCap);
      beforeFig.appendChild(beforeImg);

      const afterFig = document.createElement("figure");
      afterFig.className = "compare-item";
      const afterCap = document.createElement("figcaption");
      afterCap.textContent = "Nachher (KI)";
      const afterImg = document.createElement("img");
      afterImg.src = res.afterUrl;
      afterImg.alt = `Bearbeitetes Bild ${res.name}`;
      afterImg.addEventListener("click", () => openLightbox(res.afterUrl, `Nachher (KI) • ${res.name}`));
      afterFig.appendChild(afterCap);
      afterFig.appendChild(afterImg);

      compare.appendChild(beforeFig);
      compare.appendChild(afterFig);

      const actions = document.createElement("div");
      actions.className = "result-actions";
      const dl = document.createElement("a");
      dl.className = "primary-btn download-link";
      dl.href = res.afterUrl;
      dl.download = safeDownloadName(res.seq, res.name);
      dl.textContent = "Herunterladen";
      actions.appendChild(dl);

      card.appendChild(head);
      card.appendChild(compare);
      card.appendChild(actions);
      resultsGrid.appendChild(card);
    }
  }

  function addCompletedResult(fileObj, originalName, afterBlob) {
    resultSeq += 1;
    completedResults.push({
      seq: resultSeq,
      name: originalName,
      beforeUrl: URL.createObjectURL(fileObj),
      afterUrl: URL.createObjectURL(afterBlob),
    });

    while (completedResults.length > MAX_RESULTS) {
      const removed = completedResults.shift();
      if (removed) {
        URL.revokeObjectURL(removed.beforeUrl);
        URL.revokeObjectURL(removed.afterUrl);
      }
    }
    renderResultsGallery();
    showToast(`✨ Bild #${resultSeq} ist fertig!`, "success");
  }

  downloadAllBtn.addEventListener("click", () => {
    showToast(`Lade ${completedResults.length} Bilder herunter…`, "info");
    completedResults.forEach((res, idx) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = res.afterUrl;
        a.download = safeDownloadName(res.seq, res.name);
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 250);
    });
  });

  clearResultsBtn.addEventListener("click", () => {
    completedResults.forEach((res) => {
      URL.revokeObjectURL(res.beforeUrl);
      URL.revokeObjectURL(res.afterUrl);
    });
    completedResults = [];
    renderResultsGallery();
  });

  /* === Sequential Batch Runner (1 image at a time on backend) === */
  function renderBatchChips(batchItems) {
    if (batchItems.length <= 1) {
      batchQueueList.classList.add("hidden");
      batchQueueList.innerHTML = "";
      return;
    }
    batchQueueList.classList.remove("hidden");
    batchQueueList.innerHTML = "";

    const statusIcons = {
      queued: "⏳",
      processing: "⚡",
      completed: "✅",
      failed: "❌",
      cancelled: "⏹",
    };

    batchItems.forEach((item, idx) => {
      const chip = document.createElement("span");
      chip.className = `batch-chip is-${item.status}`;
      const icon = document.createElement("span");
      icon.textContent = `${statusIcons[item.status] || "•"} #${idx + 1}`;
      const name = document.createElement("span");
      name.className = "batch-chip-name";
      name.textContent = item.name;
      chip.appendChild(icon);
      chip.appendChild(name);
      batchQueueList.appendChild(chip);
    });
  }

  function updateOverallBatchBar(batchItems, activeIndex, activeItemPct) {
    if (batchItems.length <= 1) {
      batchOverallBlock.classList.add("hidden");
      return;
    }
    batchOverallBlock.classList.remove("hidden");
    const total = batchItems.length;
    const finishedCount = batchItems.filter((it) => ["completed", "failed", "cancelled"].includes(it.status)).length;
    const partial =
      activeIndex >= 0 && activeIndex < total && batchItems[activeIndex].status === "processing"
        ? activeItemPct / 100
        : 0;
    const overallPct = Math.min(100, Math.round(((finishedCount + partial) / total) * 100));

    batchOverallLabel.textContent = `Stapel: Bild ${Math.min(activeIndex + 1, total)} von ${total}`;
    batchOverallPercent.textContent = `${overallPct}%`;
    setAnimatedBar(batchProgressFill, overallPct);
  }

  async function pollSingleJob(jobId, onProgress) {
    let transientErrors = 0;
    while (true) {
      try {
        const resp = await fetch(`${apiUrl}/api/jobs/${jobId}`, { cache: "no-store" });
        if (!resp.ok) {
          const errPayload = await parseJsonSafe(resp);
          const msg = errPayload?.detail || "Statusabfrage fehlgeschlagen.";
          if (resp.status >= 500 && transientErrors < 3) {
            transientErrors += 1;
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          const fatalErr = new Error(msg);
          fatalErr.fatal = true;
          throw fatalErr;
        }
        const job = await parseJsonSafe(resp);
        if (!job) {
          if (transientErrors < 3) {
            transientErrors += 1;
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          const fatalErr = new Error("Ungültige Server-Antwort.");
          fatalErr.fatal = true;
          throw fatalErr;
        }
        transientErrors = 0;

        if (job.status === "queued") {
          progressLabel.textContent = `Warteschlange: Position #${job.position}`;
          progressPercent.textContent = "Wartet";
          setAnimatedBar(progressFill, 6);
          queueMeta.textContent = "Es wird immer 1 Bild gleichzeitig gerendert. Dein Bild ist gleich dran.";
          onProgress(6);
        } else if (job.status === "processing") {
          const pct = Math.max(4, Math.min(99, job.progress || 4));
          progressLabel.textContent =
            job.total_steps > 0 && job.step > 0
              ? `Wird gerendert… (Schritt ${job.step}/${job.total_steps})`
              : job.stage || "Wird gerendert…";
          progressPercent.textContent = `${pct}%`;
          setAnimatedBar(progressFill, pct);
          queueMeta.textContent = "Dein Bild wird gerade gerendert…";
          onProgress(pct);
        } else if (job.status === "completed") {
          progressLabel.textContent = "Fertig!";
          progressPercent.textContent = "100%";
          setAnimatedBar(progressFill, 100);
          onProgress(100);

          const imgResp = await fetch(`${apiUrl}${job.result_url}`);
          if (!imgResp.ok) throw new Error("Ergebnisbild konnte nicht geladen werden.");
          return await imgResp.blob();
        } else {
          const err = new Error(job.error || "Bei der Bildverarbeitung ist ein Fehler aufgetreten.");
          err.fatal = true;
          throw err;
        }
      } catch (err) {
        if (!err.fatal && transientErrors < 3 && err instanceof TypeError) {
          transientErrors += 1;
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw err;
      }

      await new Promise((r) => setTimeout(r, 900));
    }
  }

  cancelBatchBtn.addEventListener("click", () => {
    if (!batchRunning || batchCancelled) return;
    batchCancelled = true;
    cancelBatchBtn.disabled = true;
    cancelBatchBtn.textContent = "Stoppt nach aktuellem Bild…";
    showToast("Stapel wird nach aktuellem Bild gestoppt.", "warn");
  });

  submitBtn.addEventListener("click", async () => {
    if (selectedFiles.length === 0 || !apiUrl || !serverOnline || batchRunning) return;
    setError("");

    const promptText = promptInput.value.trim();
    const stepsVal = stepsRange.value;
    const guidanceVal = guidanceRange.value;
    const batchItems = selectedFiles.map((entry) => ({
      file: entry.file,
      name: entry.name,
      status: "queued",
    }));

    batchRunning = true;
    batchCancelled = false;
    cancelBatchBtn.disabled = false;
    cancelBatchBtn.textContent = "Abbrechen";
    renderSelectedFiles();
    updateSubmitState();

    idleState.classList.add("hidden");
    progressState.classList.remove("hidden");
    progressState.classList.add("is-active");
    renderBatchChips(batchItems);
    updateOverallBatchBar(batchItems, 0, 0);

    const failedMessages = [];

    try {
      for (let i = 0; i < batchItems.length; i++) {
        if (batchCancelled) {
          for (let j = i; j < batchItems.length; j++) {
            batchItems[j].status = "cancelled";
          }
          renderBatchChips(batchItems);
          updateOverallBatchBar(batchItems, i, 0);
          break;
        }

        const item = batchItems[i];
        item.status = "processing";
        renderBatchChips(batchItems);
        updateOverallBatchBar(batchItems, i, 3);

        progressLabel.textContent =
          batchItems.length > 1
            ? `Bild ${i + 1}/${batchItems.length} wird hochgeladen…`
            : "Bild wird hochgeladen…";
        progressPercent.textContent = "3%";
        setAnimatedBar(progressFill, 3);
        queueMeta.textContent = `${item.name} wird an den Server übertragen…`;

        try {
          const formData = new FormData();
          formData.append("image", item.file);
          formData.append("prompt", promptText);
          formData.append("steps", stepsVal);
          formData.append("guidance", guidanceVal);

          const resp = await fetch(`${apiUrl}/api/edit`, {
            method: "POST",
            body: formData,
          });
          const payload = await parseJsonSafe(resp);
          if (!resp.ok) {
            throw new Error(payload?.detail || "Server-Antwort ungültig. Bitte erneut versuchen.");
          }
          if (!payload?.job_id) {
            throw new Error("Ungültige Server-Antwort beim Hochladen.");
          }

          const resultBlob = await pollSingleJob(payload.job_id, (pct) => {
            updateOverallBatchBar(batchItems, i, pct);
          });

          item.status = "completed";
          renderBatchChips(batchItems);
          updateOverallBatchBar(batchItems, i, 100);
          addCompletedResult(item.file, item.name, resultBlob);
          checkHealth();
        } catch (err) {
          item.status = "failed";
          renderBatchChips(batchItems);
          updateOverallBatchBar(batchItems, i, 100);
          failedMessages.push(`${item.name}: ${err.message || "Fehler bei der Verarbeitung."}`);
        }
      }

      if (failedMessages.length > 0) {
        setError(failedMessages.join(" | "));
      }
    } finally {
      batchRunning = false;
      batchCancelled = false;
      progressState.classList.remove("is-active");
      progressState.classList.add("hidden");
      idleState.classList.remove("hidden");
      cancelBatchBtn.disabled = false;
      cancelBatchBtn.textContent = "Abbrechen";
      renderSelectedFiles();
      updateSubmitState();
      checkHealth();
    }
  });

  /* === Temporary Chat Modal (iPhone Safari + Desktop) === */
  function isCoarsePointer() {
    return window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  }

  function clearMobileViewportStyles() {
    chatModal.style.top = "";
    chatModal.style.left = "";
    chatModal.style.width = "";
    chatModal.style.height = "";
    chatModal.style.bottom = "";
    chatModal.style.right = "";
    if (chatDialog) {
      chatDialog.style.height = "";
      chatDialog.style.maxHeight = "";
    }
    if (chatComposer) {
      chatComposer.style.paddingBottom = "";
    }
  }

  function syncViewportHeight() {
    if (chatModal.classList.contains("hidden") || window.innerWidth > 720) {
      clearMobileViewportStyles();
      return;
    }
    const vv = window.visualViewport;
    if (vv) {
      chatModal.style.top = `${Math.max(0, Math.round(vv.offsetTop))}px`;
      chatModal.style.left = `${Math.max(0, Math.round(vv.offsetLeft))}px`;
      chatModal.style.width = `${Math.round(vv.width)}px`;
      chatModal.style.height = `${Math.round(vv.height)}px`;
      chatModal.style.bottom = "auto";
      chatModal.style.right = "auto";
      const keyboardOpen = window.innerHeight - vv.height > 120;
      if (chatComposer) {
        chatComposer.style.paddingBottom = keyboardOpen ? "8px" : "";
      }
    }
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function scheduleViewportSync() {
    viewportSyncTimers.forEach((id) => clearTimeout(id));
    viewportSyncTimers = [];
    syncViewportHeight();
    viewportSyncTimers.push(setTimeout(syncViewportHeight, 100));
    viewportSyncTimers.push(setTimeout(syncViewportHeight, 300));
  }

  function autoResizeChatInput() {
    chatInput.style.height = "auto";
    chatInput.style.height = `${Math.min(chatInput.scrollHeight, 112)}px`;
  }

  function openChatModal() {
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    document.body.classList.add("modal-open");
    document.body.style.position = "fixed";
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    window.scrollTo(0, 0);

    chatModal.classList.remove("hidden");
    scheduleViewportSync();
    checkHealth();
    if (!isCoarsePointer()) {
      chatInput.focus();
    }
  }

  function closeChatModal() {
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    viewportSyncTimers.forEach((id) => clearTimeout(id));
    viewportSyncTimers = [];
    chatModal.classList.add("hidden");
    clearMobileViewportStyles();
    document.body.classList.remove("modal-open");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    window.scrollTo(0, savedScrollY);
  }

  function appendBubble(role, text) {
    const welcome = chatMessages.querySelector(".chat-welcome");
    if (welcome) welcome.remove();
    const div = document.createElement("div");
    div.className = `chat-bubble ${role}`;
    div.textContent = text;
    chatMessages.appendChild(div);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return div;
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleViewportSync);
    window.visualViewport.addEventListener("scroll", scheduleViewportSync);
  }
  window.addEventListener("resize", scheduleViewportSync);
  chatInput.addEventListener("focus", scheduleViewportSync);
  chatInput.addEventListener("blur", scheduleViewportSync);

  openChatTopBtn.addEventListener("click", openChatModal);
  closeChatBtn.addEventListener("click", closeChatModal);
  chatModal.addEventListener("click", (e) => {
    if (e.target === chatModal) closeChatModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (imageLightbox && !imageLightbox.classList.contains("hidden")) {
        closeLightbox();
        return;
      }
      if (!chatModal.classList.contains("hidden")) {
        closeChatModal();
      }
    }
  });

  clearChatBtn.addEventListener("click", () => {
    if (chatStreaming) return;
    chatHistory = [];
    setChatError("");
    chatMessages.innerHTML = `
      <div class="chat-welcome">
        <p><strong>Temporärer Chat geleert.</strong></p>
        <p>Deine Nachrichten bleiben nur in diesem Browser-Tab und werden nirgendwo gespeichert.</p>
      </div>
    `;
  });

  chatInput.addEventListener("input", () => {
    autoResizeChatInput();
    updateChatSendState();
  });

  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !isCoarsePointer()) {
      e.preventDefault();
      if (!sendChatBtn.disabled) sendChatMessage();
    }
  });
  sendChatBtn.addEventListener("click", sendChatMessage);

  async function sendChatMessage() {
    const text = chatInput.value.trim();
    if (!text || !apiUrl || chatStreaming) return;

    setChatError("");
    chatInput.value = "";
    autoResizeChatInput();
    chatHistory.push({ role: "user", content: text });
    appendBubble("user", text);

    const assistantBubble = appendBubble("assistant", "…");
    let assistantText = "";
    chatStreaming = true;
    updateChatSendState();

    try {
      const resp = await fetch(`${apiUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: chatHistory, temperature: 0.7 }),
      });
      if (!resp.ok || !resp.body) {
        const errPayload = await parseJsonSafe(resp);
        throw new Error(errPayload?.detail || "Chat-Server momentan nicht erreichbar.");
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let sseBuffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() || "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (payloadStr === "[DONE]") continue;
          try {
            const evt = JSON.parse(payloadStr);
            if (evt.error) throw new Error(evt.error);
            if (evt.delta) {
              assistantText += evt.delta;
              assistantBubble.textContent = assistantText;
              chatMessages.scrollTop = chatMessages.scrollHeight;
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message && !innerErr.message.includes("JSON")) {
              throw innerErr;
            }
          }
        }
      }

      if (!assistantText) {
        assistantBubble.textContent = "(Keine Antwort erhalten)";
      } else {
        chatHistory.push({ role: "assistant", content: assistantText });
      }
    } catch (err) {
      assistantBubble.remove();
      chatHistory.pop();
      setChatError(err.message || "Chat-Verbindung unterbrochen.");
    } finally {
      chatStreaming = false;
      updateChatSendState();
      checkHealth();
    }
  }

  initAmbientCanvas();
  attachRippleEffects();
  updateSubmitState();
  checkHealth();
  setInterval(checkHealth, 15000);
})();
