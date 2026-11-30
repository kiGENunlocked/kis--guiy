(() => {
  const MAX_BYTES = 15 * 1024 * 1024;
  let apiUrl = "";
  let serverOnline = false;
  let chatReady = false;
  let selectedFile = null;
  let previewObjectUrl = null;
  let resultObjectUrl = null;
  let activeJobId = null;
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
  const progressLabel = document.getElementById("progressLabel");
  const progressPercent = document.getElementById("progressPercent");
  const progressFill = document.getElementById("progressFill");
  const queueMeta = document.getElementById("queueMeta");
  const resultState = document.getElementById("resultState");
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
    submitBtn.textContent = activeJobId ? "Wird bearbeitet…" : "Bild bearbeiten";
    const ready = serverOnline && Boolean(selectedFile) && promptInput.value.trim().length > 0 && !activeJobId;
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

  function setMeter(meterEl, fillEl, pct) {
    if (!meterEl || !fillEl) return;
    fillEl.classList.remove("meter-low", "meter-mid", "meter-high");
    if (typeof pct !== "number" || Number.isNaN(pct)) {
      fillEl.style.width = "0%";
      meterEl.setAttribute("aria-valuenow", "0");
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    fillEl.style.width = `${Math.max(4, clamped)}%`;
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
    beforeImage.src = previewObjectUrl;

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

  function resetAfterJobEnd() {
    activeJobId = null;
    updateSubmitState();
    checkHealth();
  }

  async function pollJob(jobId) {
    let transientErrors = 0;
    try {
      while (activeJobId === jobId) {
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
            progressFill.style.width = "6%";
            queueMeta.textContent = "Es wird immer 1 Bild gleichzeitig gerendert. Dein Bild ist gleich dran.";
          } else if (job.status === "processing") {
            const pct = Math.max(3, Math.min(99, job.progress || 3));
            progressLabel.textContent =
              job.total_steps > 0 && job.step > 0
                ? `Wird gerendert… (Schritt ${job.step}/${job.total_steps})`
                : job.stage || "Wird gerendert…";
            progressPercent.textContent = `${pct}%`;
            progressFill.style.width = `${pct}%`;
            queueMeta.textContent = "Dein Bild wird gerade gerendert…";
          } else if (job.status === "completed") {
            progressLabel.textContent = "Fertig!";
            progressPercent.textContent = "100%";
            progressFill.style.width = "100%";

            const imgResp = await fetch(`${apiUrl}${job.result_url}`);
            if (!imgResp.ok) throw new Error("Ergebnisbild konnte nicht geladen werden.");
            const blob = await imgResp.blob();
            if (resultObjectUrl) URL.revokeObjectURL(resultObjectUrl);
            resultObjectUrl = URL.createObjectURL(blob);

            afterImage.src = resultObjectUrl;
            downloadBtn.href = resultObjectUrl;
            downloadBtn.download = `ki_bearbeitet_${jobId.slice(0, 8)}.png`;

            progressState.classList.add("hidden");
            resultState.classList.remove("hidden");
            return;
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
          setError(err.message || "Verbindung zum Server unterbrochen. Bitte versuche es erneut.");
          progressState.classList.add("hidden");
          if (!resultObjectUrl) {
            idleState.classList.remove("hidden");
          } else {
            resultState.classList.remove("hidden");
          }
          return;
        }

        await new Promise((r) => setTimeout(r, 1000));
      }
    } finally {
      resetAfterJobEnd();
    }
  }

  submitBtn.addEventListener("click", async () => {
    if (!selectedFile || !apiUrl || !serverOnline || activeJobId) return;
    setError("");

    const formData = new FormData();
    formData.append("image", selectedFile);
    formData.append("prompt", promptInput.value.trim());
    formData.append("steps", stepsRange.value);
    formData.append("guidance", guidanceRange.value);

    idleState.classList.add("hidden");
    resultState.classList.add("hidden");
    progressState.classList.remove("hidden");
    progressLabel.textContent = "Bild wird hochgeladen…";
    progressPercent.textContent = "0%";
    progressFill.style.width = "3%";
    queueMeta.textContent = "Bild wird hochgeladen…";

    try {
      submitBtn.disabled = true;
      submitBtn.textContent = "Wird hochgeladen…";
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
      activeJobId = payload.job_id;
      updateSubmitState();
      pollJob(activeJobId);
    } catch (err) {
      setError(err.message || "Server nicht erreichbar.");
      progressState.classList.add("hidden");
      if (!resultObjectUrl) {
        idleState.classList.remove("hidden");
      } else {
        resultState.classList.remove("hidden");
      }
      resetAfterJobEnd();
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
