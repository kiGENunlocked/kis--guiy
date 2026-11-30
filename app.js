(() => {
  const MAX_BYTES = 15 * 1024 * 1024;
  const MAX_ACTIVE_JOBS = 2;
  const MAX_COMPLETED_RESULTS = 4;

  let apiUrl = "";
  let serverOnline = false;
  let chatReady = false;
  let selectedFile = null;
  let previewObjectUrl = null;
  let isUploading = false;
  let jobSeq = 0;
  let activeJobs = [];
  let completedResults = [];
  let selectedResultId = null;

  let chatHistory = [];
  let chatStreaming = false;

  const serverBadge = document.getElementById("serverBadge");
  const serverStatusText = document.getElementById("serverStatusText");
  const refreshStatusBtn = document.getElementById("refreshStatusBtn");
  const ramLoadPill = document.getElementById("ramLoadPill");
  const vramLoadPill = document.getElementById("vramLoadPill");
  const openChatTopBtn = document.getElementById("openChatTopBtn");
  const chatPromoPopup = document.getElementById("chatPromoPopup");
  const dismissPromoBtn = document.getElementById("dismissPromoBtn");
  const openChatPromoBtn = document.getElementById("openChatPromoBtn");

  const chatModal = document.getElementById("chatModal");
  const chatDialog = document.getElementById("chatDialog");
  const closeChatBtn = document.getElementById("closeChatBtn");
  const clearChatBtn = document.getElementById("clearChatBtn");
  const chatModePill = document.getElementById("chatModePill");
  const chatRamPill = document.getElementById("chatRamPill");
  const chatVramPill = document.getElementById("chatVramPill");
  const chatMessages = document.getElementById("chatMessages");
  const chatErrorBox = document.getElementById("chatErrorBox");
  const chatInput = document.getElementById("chatInput");
  const sendChatBtn = document.getElementById("sendChatBtn");

  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("fileInput");
  const dropPlaceholder = document.getElementById("dropPlaceholder");
  const previewWrapper = document.getElementById("previewWrapper");
  const previewImage = document.getElementById("previewImage");
  const changeImageBtn = document.getElementById("changeImageBtn");
  const promptInput = document.getElementById("promptInput");
  const stepsRange = document.getElementById("stepsRange");
  const stepsValue = document.getElementById("stepsValue");
  const guidanceRange = document.getElementById("guidanceRange");
  const guidanceValue = document.getElementById("guidanceValue");
  const submitBtn = document.getElementById("submitBtn");
  const errorBox = document.getElementById("errorBox");
  const idleState = document.getElementById("idleState");
  const progressState = document.getElementById("progressState");
  const queueList = document.getElementById("queueList");
  const queueMeta = document.getElementById("queueMeta");
  const resultState = document.getElementById("resultState");
  const resultTabs = document.getElementById("resultTabs");
  const beforeImage = document.getElementById("beforeImage");
  const afterImage = document.getElementById("afterImage");
  const downloadBtn = document.getElementById("downloadBtn");
  const footerInfo = document.getElementById("footerInfo");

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

  function updateSubmitState() {
    if (isUploading) {
      submitBtn.textContent = "Wird eingereiht…";
    } else if (activeJobs.length === 0) {
      submitBtn.textContent = "Bild bearbeiten";
    } else if (activeJobs.length === 1) {
      submitBtn.textContent = "2. Bild in Warteschlange einreihen (1/2)";
    } else {
      submitBtn.textContent = "Warteschlange voll (2/2) – bitte warten";
    }

    const ready =
      serverOnline &&
      Boolean(selectedFile) &&
      promptInput.value.trim().length > 0 &&
      activeJobs.length < MAX_ACTIVE_JOBS &&
      !isUploading;
    submitBtn.disabled = !ready;
  }

  function updateChatSendState() {
    const ready = Boolean(apiUrl) && !chatStreaming && chatInput.value.trim().length > 0;
    sendChatBtn.disabled = !ready;
  }

  function setStatus(mode, text) {
    serverBadge.className = `status-pill ${mode}`;
    serverStatusText.textContent = text;
  }

  function updateLoadDisplay(info) {
    if (!info) {
      ramLoadPill.textContent = "RAM: --%";
      vramLoadPill.textContent = "Render-Speicher: --%";
      chatRamPill.textContent = "RAM: --%";
      chatVramPill.textContent = "Render-Speicher: --%";
      chatModePill.textContent = "Offline";
      return;
    }
    const ramText = typeof info.ram_percent === "number" ? `RAM: ${info.ram_percent}%` : "RAM: --%";
    const vramText =
      typeof info.vram_percent === "number" ? `Render-Speicher: ${info.vram_percent}%` : "Render-Speicher: --%";
    ramLoadPill.textContent = ramText;
    vramLoadPill.textContent = vramText;
    chatRamPill.textContent = ramText;
    chatVramPill.textContent = vramText;

    if (!info.chat_ready) {
      chatModePill.textContent = "Chat startet…";
    } else if (info.chat_mode === "ram") {
      chatModePill.textContent = "RAM-Ausweichmodus";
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
        const qText = info.queue_length > 0 ? ` • Warteschlange: ${info.queue_length}` : "";
        setStatus("status-online", `Server Online${qText}`);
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

  function renderPanelVisibility() {
    if (activeJobs.length > 0) {
      progressState.classList.remove("hidden");
    } else {
      progressState.classList.add("hidden");
    }

    if (completedResults.length > 0) {
      resultState.classList.remove("hidden");
    } else {
      resultState.classList.add("hidden");
    }

    if (activeJobs.length === 0 && completedResults.length === 0) {
      idleState.classList.remove("hidden");
    } else {
      idleState.classList.add("hidden");
    }
  }

  function renderQueue() {
    queueList.innerHTML = "";
    for (const item of activeJobs) {
      const card = document.createElement("div");
      card.className = "queue-job-item";

      const head = document.createElement("div");
      head.className = "queue-job-head";

      const title = document.createElement("span");
      title.className = "progress-title";
      title.textContent = `Bild #${item.seq} – ${item.label}`;

      const tag = document.createElement("span");
      tag.className = "value-tag";
      tag.textContent = item.tagText;

      head.appendChild(title);
      head.appendChild(tag);

      const promptLine = document.createElement("p");
      promptLine.className = "queue-job-prompt";
      promptLine.textContent = item.prompt;

      const track = document.createElement("div");
      track.className = "progress-track";
      const fill = document.createElement("div");
      fill.className = "progress-fill";
      fill.style.width = `${item.percent}%`;
      track.appendChild(fill);

      card.appendChild(head);
      card.appendChild(promptLine);
      card.appendChild(track);
      queueList.appendChild(card);
    }

    if (activeJobs.length >= 2) {
      queueMeta.textContent = "Beide Plätze belegt (2/2). Es wird immer 1 Bild nach dem anderen gerendert.";
    } else {
      queueMeta.textContent = "Du kannst noch ein 2. Bild direkt in die Warteschlange legen.";
    }
    renderPanelVisibility();
  }

  function renderResults() {
    if (completedResults.length === 0) {
      resultTabs.classList.add("hidden");
      resultTabs.innerHTML = "";
      renderPanelVisibility();
      return;
    }

    let current = completedResults.find((r) => r.jobId === selectedResultId);
    if (!current) {
      current = completedResults[completedResults.length - 1];
      selectedResultId = current.jobId;
    }

    beforeImage.src = current.beforeUrl;
    afterImage.src = current.afterUrl;
    downloadBtn.href = current.afterUrl;
    downloadBtn.download = `ki_bearbeitet_${current.jobId.slice(0, 8)}.png`;

    resultTabs.innerHTML = "";
    if (completedResults.length > 1) {
      for (const res of completedResults) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.role = "tab";
        const isActive = res.jobId === selectedResultId;
        btn.className = `result-tab${isActive ? " active" : ""}`;
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
        btn.textContent = `Bild #${res.seq}`;
        btn.addEventListener("click", () => {
          selectedResultId = res.jobId;
          renderResults();
        });
        resultTabs.appendChild(btn);
      }
      resultTabs.classList.remove("hidden");
    } else {
      resultTabs.classList.add("hidden");
    }

    renderPanelVisibility();
  }

  function addCompletedResult(entry, afterUrl) {
    completedResults.push({
      jobId: entry.jobId,
      seq: entry.seq,
      beforeUrl: entry.beforeUrl,
      afterUrl,
    });
    selectedResultId = entry.jobId;

    while (completedResults.length > MAX_COMPLETED_RESULTS) {
      const removed = completedResults.shift();
      if (removed) {
        URL.revokeObjectURL(removed.beforeUrl);
        URL.revokeObjectURL(removed.afterUrl);
      }
    }
    renderResults();
  }

  function removeActiveJob(jobId, revokeBeforeUrl) {
    const idx = activeJobs.findIndex((item) => item.jobId === jobId);
    if (idx !== -1) {
      const [removed] = activeJobs.splice(idx, 1);
      if (revokeBeforeUrl && removed?.beforeUrl) {
        URL.revokeObjectURL(removed.beforeUrl);
      }
    }
    renderQueue();
    updateSubmitState();
  }

  function handleFile(file) {
    setError("");
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Bitte nur PNG, JPG oder WebP auswählen.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Die Datei ist größer als 15 MB.");
      return;
    }

    selectedFile = file;
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = URL.createObjectURL(file);
    previewImage.src = previewObjectUrl;

    dropPlaceholder.classList.add("hidden");
    previewWrapper.classList.remove("hidden");
    updateSubmitState();
  }

  dropZone.addEventListener("click", (e) => {
    if (e.target === changeImageBtn) return;
    fileInput.click();
  });

  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  changeImageBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files[0]) {
      handleFile(fileInput.files[0]);
    }
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer?.files?.[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  });

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      promptInput.value = chip.dataset.prompt || "";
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

  async function pollJob(entry) {
    let transientErrors = 0;
    while (activeJobs.some((j) => j.jobId === entry.jobId)) {
      try {
        const resp = await fetch(`${apiUrl}/api/jobs/${entry.jobId}`, { cache: "no-store" });
        if (!resp.ok) {
          const errPayload = await parseJsonSafe(resp);
          const msg = errPayload?.detail || "Statusabfrage fehlgeschlagen.";
          if (resp.status >= 500 && transientErrors < 3) {
            transientErrors += 1;
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          throw new Error(msg);
        }
        const job = await parseJsonSafe(resp);
        if (!job) {
          if (transientErrors < 3) {
            transientErrors += 1;
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          throw new Error("Ungültige Server-Antwort.");
        }
        transientErrors = 0;

        if (job.status === "queued") {
          entry.label = `Warteschlange (#${job.position})`;
          entry.tagText = "Wartet";
          entry.percent = 6;
          renderQueue();
        } else if (job.status === "processing") {
          const pct = Math.max(3, Math.min(99, job.progress || 3));
          entry.label =
            job.total_steps > 0 && job.step > 0
              ? `Wird gerendert… (${job.step}/${job.total_steps})`
              : job.stage || "Wird gerendert…";
          entry.tagText = `${pct}%`;
          entry.percent = pct;
          renderQueue();
        } else if (job.status === "completed") {
          entry.label = "Fertig!";
          entry.tagText = "100%";
          entry.percent = 100;
          renderQueue();

          const imgResp = await fetch(`${apiUrl}${job.result_url}`);
          if (!imgResp.ok) throw new Error("Ergebnisbild konnte nicht geladen werden.");
          const blob = await imgResp.blob();
          const afterUrl = URL.createObjectURL(blob);

          removeActiveJob(entry.jobId, false);
          addCompletedResult(entry, afterUrl);
          checkHealth();
          return;
        } else if (job.status === "failed") {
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
        setError(err.message || "Verbindung zum Server unterbrochen. Bitte versuche es erneut.");
        removeActiveJob(entry.jobId, true);
        renderPanelVisibility();
        return;
      }

      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  submitBtn.addEventListener("click", async () => {
    if (!selectedFile || !apiUrl || !serverOnline || isUploading || activeJobs.length >= MAX_ACTIVE_JOBS) return;
    setError("");

    const promptText = promptInput.value.trim();
    const beforeSnapshotUrl = URL.createObjectURL(selectedFile);
    const formData = new FormData();
    formData.append("image", selectedFile);
    formData.append("prompt", promptText);
    formData.append("steps", stepsRange.value);
    formData.append("guidance", guidanceRange.value);

    isUploading = true;
    updateSubmitState();

    try {
      const resp = await fetch(`${apiUrl}/api/edit`, {
        method: "POST",
        body: formData,
      });
      const payload = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(payload?.detail || "Server-Antwort ungültig. Bitte versuche es erneut.");
      }
      if (!payload?.job_id) {
        throw new Error("Ungültige Server-Antwort beim Hochladen.");
      }

      jobSeq += 1;
      const entry = {
        jobId: payload.job_id,
        seq: jobSeq,
        prompt: promptText,
        beforeUrl: beforeSnapshotUrl,
        label: payload.position > 1 ? `Warteschlange (#${payload.position})` : "Wird vorbereitet…",
        tagText: payload.position > 1 ? "Wartet" : "3%",
        percent: payload.position > 1 ? 6 : 3,
      };
      activeJobs.push(entry);
      isUploading = false;
      renderQueue();
      updateSubmitState();
      checkHealth();
      pollJob(entry);
    } catch (err) {
      URL.revokeObjectURL(beforeSnapshotUrl);
      isUploading = false;
      setError(err.message || "Server nicht erreichbar.");
      renderPanelVisibility();
      updateSubmitState();
    }
  });

  /* === Temporary Chat Modal (Mobile + Desktop) === */
  function isCoarsePointer() {
    return window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  }

  function syncViewportHeight() {
    if (!chatDialog) return;
    if (chatModal.classList.contains("hidden") || window.innerWidth > 720 || !window.visualViewport) {
      chatDialog.style.height = "";
      chatDialog.style.maxHeight = "";
      return;
    }
    const vh = Math.round(window.visualViewport.height);
    chatDialog.style.height = `${vh}px`;
    chatDialog.style.maxHeight = `${vh}px`;
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function autoResizeChatInput() {
    chatInput.style.height = "auto";
    chatInput.style.height = `${Math.min(chatInput.scrollHeight, 120)}px`;
  }

  function openChatModal() {
    chatPromoPopup.classList.add("hidden");
    chatModal.classList.remove("hidden");
    document.body.classList.add("modal-open");
    syncViewportHeight();
    checkHealth();
    if (!isCoarsePointer()) {
      chatInput.focus();
    }
  }

  function closeChatModal() {
    chatModal.classList.add("hidden");
    document.body.classList.remove("modal-open");
    if (chatDialog) {
      chatDialog.style.height = "";
      chatDialog.style.maxHeight = "";
    }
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
    window.visualViewport.addEventListener("resize", syncViewportHeight);
    window.visualViewport.addEventListener("scroll", syncViewportHeight);
  }
  window.addEventListener("resize", syncViewportHeight);

  openChatTopBtn.addEventListener("click", openChatModal);
  openChatPromoBtn.addEventListener("click", openChatModal);
  dismissPromoBtn.addEventListener("click", () => {
    chatPromoPopup.classList.add("hidden");
  });
  closeChatBtn.addEventListener("click", closeChatModal);
  chatModal.addEventListener("click", (e) => {
    if (e.target === chatModal) closeChatModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !chatModal.classList.contains("hidden")) {
      closeChatModal();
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

  updateSubmitState();
  checkHealth();
  setInterval(checkHealth, 15000);
})();
