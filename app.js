(() => {
  const MAX_BYTES = 15 * 1024 * 1024;
  const MAX_FILES = 10;
  const MAX_RESULTS = 20;
  const SESSION_TTL_MS = 60 * 60 * 1000;
  const SESSION_STORAGE_KEY = "ki_studio_session_v1";
  const DRAFT_STORAGE_KEY = "ki_studio_draft_v1";
  const SESSION_COOKIE_NAME = "ki_studio_sid";

  let apiUrl = "";
  let serverOnline = false;
  let chatReady = false;
  let healthCheckInFlight = false;
  let healthPollTimer = null;
  let lastGithubApiFallbackAt = 0;

  let fileSeq = 0;
  let selectedFiles = [];
  let completedResults = [];
  let resultSeq = 0;
  let batchRunning = false;
  let uploadingBatch = false;
  let syncInFlight = false;
  let initialSessionSyncDone = false;
  let hasPendingHydration = false;
  let sessionPollTimer = null;
  let currentSession = null;
  let latestSessionJobs = [];
  let localBeforeMap = new Map();
  let knownResultJobIds = new Set();
  let fetchingResultJobIds = new Set();

  let chatHistory = [];
  let chatStreaming = false;
  let chatThinkingEnabled = true;
  let chatLoadingTickTimer = null;
  let chatLoadState = null; // { elapsed, eta, totalEst, progress, syncedAt }
  let savedScrollY = 0;
  let viewportSyncTimers = [];

  const sessionTimerText = document.getElementById("sessionTimerText");
  const newSessionBtn = document.getElementById("newSessionBtn");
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
  const chatThinkingBtn = document.getElementById("chatThinkingBtn");
  const chatModePill = document.getElementById("chatModePill");
  const chatRamMeter = document.getElementById("chatRamMeter");
  const chatRamBarFill = document.getElementById("chatRamBarFill");
  const chatVramMeter = document.getElementById("chatVramMeter");
  const chatVramBarFill = document.getElementById("chatVramBarFill");
  const chatLoadingBanner = document.getElementById("chatLoadingBanner");
  const chatLoadingTitle = document.getElementById("chatLoadingTitle");
  const chatLoadingPct = document.getElementById("chatLoadingPct");
  const chatLoadingFill = document.getElementById("chatLoadingFill");
  const chatLoadingTimer = document.getElementById("chatLoadingTimer");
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
  const stepsFill = document.getElementById("stepsFill");
  const guidanceRange = document.getElementById("guidanceRange");
  const guidanceValue = document.getElementById("guidanceValue");
  const guidanceFill = document.getElementById("guidanceFill");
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

  /* === Helpers === */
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
      setTimeout(() => toast.remove(), 240);
    }, 3200);
  }

  function setError(message) {
    if (!message) {
      errorBox.textContent = "";
      errorBox.classList.add("hidden");
      return;
    }
    errorBox.textContent = message;
    errorBox.classList.remove("hidden");
  }

  function setChatError(message) {
    if (!message) {
      chatErrorBox.textContent = "";
      chatErrorBox.classList.add("hidden");
      return;
    }
    chatErrorBox.textContent = message;
    chatErrorBox.classList.remove("hidden");
  }

  function setAnimatedBar(fillEl, pct) {
    if (!fillEl) return;
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    fillEl.style.width = `${clamped}%`;
    fillEl.classList.toggle("is-empty", clamped <= 0);
  }

  function formatDuration(totalSeconds) {
    const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function isCoarsePointer() {
    return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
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
    lightboxImage.removeAttribute("src");
  }

  if (closeLightboxBtn) closeLightboxBtn.addEventListener("click", closeLightbox);
  if (imageLightbox) {
    imageLightbox.addEventListener("click", (e) => {
      if (e.target === imageLightbox) closeLightbox();
    });
  }

  /* === Sliders === */
  function syncSlider(rangeEl, valueEl, fillEl, decimals = 0) {
    if (!rangeEl || !valueEl || !fillEl) return;
    const min = Number(rangeEl.min);
    const max = Number(rangeEl.max);
    const val = Number(rangeEl.value);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    valueEl.textContent = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
    fillEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }

  function syncAllSliders() {
    syncSlider(stepsRange, stepsValue, stepsFill, 0);
    syncSlider(guidanceRange, guidanceValue, guidanceFill, 1);
  }

  stepsRange.addEventListener("input", () => {
    syncSlider(stepsRange, stepsValue, stepsFill, 0);
    saveDraftState();
  });
  guidanceRange.addEventListener("input", () => {
    syncSlider(guidanceRange, guidanceValue, guidanceFill, 1);
    saveDraftState();
  });
  promptInput.addEventListener("input", () => {
    saveDraftState();
    updateSubmitState();
  });

  document.querySelectorAll(".chip[data-prompt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      promptInput.value = chip.getAttribute("data-prompt") || "";
      promptInput.focus();
      saveDraftState();
      updateSubmitState();
      showToast("Vorlage übernommen", "info");
    });
  });

  /* === Bulletproof 1-Hour Session Persistence === */
  function generateSessionId() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function readCookieSession() {
    try {
      const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
      if (!m || !m[1]) return null;
      const raw = decodeURIComponent(m[1]).trim();
      const [idPart, expPart] = raw.split(".");
      if (!idPart || !/^[a-f0-9]{16,64}$/i.test(idPart)) return null;
      const expiresAt = Number(expPart) || (Date.now() + SESSION_TTL_MS);
      if (expiresAt <= Date.now()) return null;
      return {
        id: idPart.toLowerCase(),
        createdAt: Math.max(0, expiresAt - SESSION_TTL_MS),
        expiresAt,
      };
    } catch {
      return null;
    }
  }

  function writeCookieSession(session) {
    if (!session) return;
    try {
      const maxAge = Math.max(60, Math.floor((session.expiresAt - Date.now()) / 1000));
      const val = encodeURIComponent(`${session.id}.${Math.round(session.expiresAt)}`);
      document.cookie = `${SESSION_COOKIE_NAME}=${val}; Max-Age=${maxAge}; SameSite=Lax; path=/`;
    } catch {
      // Ignore cookie write errors
    }
  }

  function clearLocalBeforeUrls() {
    localBeforeMap.forEach((url) => URL.revokeObjectURL(url));
    localBeforeMap.clear();
  }

  function clearResultsState() {
    completedResults.forEach((res) => {
      if (res.beforeUrl) URL.revokeObjectURL(res.beforeUrl);
      if (res.afterUrl) URL.revokeObjectURL(res.afterUrl);
    });
    completedResults = [];
    resultSeq = 0;
    knownResultJobIds.clear();
    fetchingResultJobIds.clear();
    hasPendingHydration = false;
    clearLocalBeforeUrls();
    renderResultsGallery();
  }

  function saveDraftState() {
    if (!currentSession) return;
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          sessionId: currentSession.id,
          prompt: promptInput.value,
          steps: stepsRange.value,
          guidance: guidanceRange.value,
          chatHistory: chatHistory.slice(-24),
          chatThinkingEnabled,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }

  function updateSessionTimerDisplay() {
    if (!currentSession || !sessionTimerText) return;
    const msLeft = currentSession.expiresAt - Date.now();
    if (msLeft <= 0) {
      loadOrCreateSession({ forceNew: true, showRotateToast: true });
      return;
    }
    const minsLeft = Math.max(1, Math.ceil(msLeft / 60000));
    sessionTimerText.textContent = `Sitzung: ${minsLeft} Min`;
  }

  function resetChatUiToWelcome() {
    chatHistory = [];
    setChatError("");
    chatMessages.innerHTML = `
      <div class="chat-welcome">
        <div class="welcome-rule" aria-hidden="true"></div>
        <p class="welcome-title">Privater KI-Chat</p>
        <p class="welcome-sub">Bleibt für deine 1-Stunden-Sitzung im Browser gespeichert. Beim ersten Absenden wird das Sprachmodell automatisch gestartet – mit Live-Timer und Fortschrittsbalken.</p>
      </div>
    `;
  }

  function loadOrCreateSession({ forceNew = false, showRotateToast = false } = {}) {
    const now = Date.now();
    let candidate = null;

    if (!forceNew) {
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed &&
            typeof parsed.id === "string" &&
            /^[a-f0-9]{16,64}$/i.test(parsed.id) &&
            Number(parsed.expiresAt) > now
          ) {
            candidate = {
              id: parsed.id.toLowerCase(),
              createdAt: Number(parsed.createdAt) || now,
              expiresAt: Number(parsed.expiresAt),
            };
          }
        }
      } catch {
        candidate = null;
      }

      if (!candidate) {
        candidate = readCookieSession();
      }
    }

    if (!candidate) {
      stopSessionPolling();
      batchRunning = false;
      uploadingBatch = false;
      latestSessionJobs = [];
      initialSessionSyncDone = false;
      clearResultsState();
      resetChatUiToWelcome();
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      if (progressState && idleState) {
        progressState.classList.add("hidden");
        idleState.classList.remove("hidden");
      }
      candidate = {
        id: generateSessionId(),
        createdAt: now,
        expiresAt: now + SESSION_TTL_MS,
      };
      if (showRotateToast) {
        showToast("Neue 1-Stunden-Sitzung gestartet", "info");
      }
    }

    currentSession = candidate;
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(currentSession));
    } catch {
      // Ignore
    }
    writeCookieSession(currentSession);
    updateSessionTimerDisplay();
    updateSubmitState();
    return currentSession;
  }

  function ensureActiveSession({ showRotateToast = true } = {}) {
    if (!currentSession || Date.now() >= currentSession.expiresAt) {
      return loadOrCreateSession({ forceNew: true, showRotateToast });
    }
    return currentSession;
  }

  function restoreDraftState() {
    if (!currentSession) return;
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.sessionId !== currentSession.id) {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        return;
      }
      if (typeof parsed.prompt === "string" && parsed.prompt.length > 0) {
        promptInput.value = parsed.prompt;
      }
      if (parsed.steps !== undefined) stepsRange.value = String(parsed.steps);
      if (parsed.guidance !== undefined) guidanceRange.value = String(parsed.guidance);
      syncAllSliders();

      if (typeof parsed.chatThinkingEnabled === "boolean") {
        chatThinkingEnabled = parsed.chatThinkingEnabled;
      }
      updateThinkingToggleUi();

      if (Array.isArray(parsed.chatHistory) && parsed.chatHistory.length > 0) {
        chatHistory = [];
        for (const msg of parsed.chatHistory) {
          if (
            msg &&
            (msg.role === "user" || msg.role === "assistant") &&
            typeof msg.content === "string" &&
            msg.content.trim()
          ) {
            chatHistory.push({ role: msg.role, content: msg.content });
            appendBubble(msg.role, msg.content);
          }
        }
      }
      updateSubmitState();
    } catch {
      // Ignore malformed draft
    }
  }

  if (newSessionBtn) {
    newSessionBtn.addEventListener("click", async () => {
      const oldSid = currentSession?.id;
      loadOrCreateSession({ forceNew: true, showRotateToast: true });
      if (apiUrl && oldSid) {
        fetch(`${apiUrl}/api/sessions/${encodeURIComponent(oldSid)}/jobs`, { method: "DELETE" }).catch(() => null);
      }
    });
  }

  /* === Live Chat Model Loading Banner (Timer + Progress Bar) === */
  function renderChatLoadingBanner() {
    if (!chatLoadingBanner || !chatLoadState) return;
    const elapsedSec = Math.max(0, chatLoadState.elapsed + (Date.now() - chatLoadState.syncedAt) / 1000);
    const totalEst = Math.max(45, chatLoadState.totalEst || 185);
    const etaSec = Math.max(0, totalEst - elapsedSec);
    const smoothPct = elapsedSec < totalEst
      ? Math.max(chatLoadState.progress, Math.round(4 + (elapsedSec / totalEst) * 88))
      : Math.min(96, Math.max(chatLoadState.progress, Math.round(92 + Math.min(4, (elapsedSec - totalEst) / 25))));

    chatLoadingBanner.classList.remove("hidden");
    if (chatLoadingTitle) chatLoadingTitle.textContent = "Achtung: Chat-Modell startet";
    if (chatLoadingPct) chatLoadingPct.textContent = `${smoothPct}%`;
    if (chatLoadingFill) chatLoadingFill.style.width = `${Math.max(4, smoothPct)}%`;
    if (chatLoadingTimer) {
      chatLoadingTimer.textContent =
        etaSec > 0
          ? `noch ca. ${formatDuration(etaSec)} Min • ${formatDuration(elapsedSec)}`
          : `fast fertig • ${formatDuration(elapsedSec)}`;
    }
  }

  function showChatLoadingBanner(info) {
    chatLoadState = {
      elapsed: Number(info?.elapsed) || 0,
      eta: Number(info?.eta) || 185,
      totalEst: Number(info?.total_est) || 185,
      progress: Math.max(3, Math.min(98, Number(info?.progress) || 4)),
      syncedAt: Date.now(),
    };
    renderChatLoadingBanner();
    if (!chatLoadingTickTimer) {
      chatLoadingTickTimer = setInterval(renderChatLoadingBanner, 1000);
    }
  }

  function hideChatLoadingBanner() {
    if (chatLoadingTickTimer) {
      clearInterval(chatLoadingTickTimer);
      chatLoadingTickTimer = null;
    }
    chatLoadState = null;
    if (chatLoadingBanner) chatLoadingBanner.classList.add("hidden");
  }

  /* === Status, Meters & Mode Toggle === */
  function updateThinkingToggleUi() {
    if (!chatThinkingBtn) return;
    chatThinkingBtn.classList.toggle("is-thinking", chatThinkingEnabled);
    chatThinkingBtn.classList.toggle("is-fast", !chatThinkingEnabled);
    chatThinkingBtn.setAttribute("aria-pressed", String(chatThinkingEnabled));
    if (chatThinkingEnabled) {
      chatThinkingBtn.textContent = "Denk-Modus";
      chatThinkingBtn.title = "Denk-Modus aktiv: KI denkt vor der Antwort nach. Klicken für Schnellmodus.";
    } else {
      chatThinkingBtn.textContent = "Schnellmodus";
      chatThinkingBtn.title = "Schnellmodus aktiv: Direkte Antwort ohne Nachdenken. Klicken für Denk-Modus.";
    }
  }

  if (chatThinkingBtn) {
    chatThinkingBtn.addEventListener("click", () => {
      if (chatStreaming) return;
      chatThinkingEnabled = !chatThinkingEnabled;
      updateThinkingToggleUi();
      saveDraftState();
      showToast(chatThinkingEnabled ? "Denk-Modus aktiviert" : "Schnellmodus aktiviert", "info");
    });
  }

  function updateChatSendState() {
    const ready = Boolean(apiUrl) && !chatStreaming && chatInput.value.trim().length > 0;
    sendChatBtn.disabled = !ready;
  }

  function updateSubmitState() {
    const hasFiles = selectedFiles.length > 0;
    const hasPrompt = promptInput.value.trim().length > 0;
    submitBtn.disabled = !serverOnline || !hasFiles || !hasPrompt || batchRunning || uploadingBatch;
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
    if (clamped >= 85) fillEl.classList.add("meter-high");
    else if (clamped >= 65) fillEl.classList.add("meter-mid");
    else fillEl.classList.add("meter-low");
    meterEl.setAttribute("aria-valuenow", String(clamped));
  }

  function updateLoadDisplay(info) {
    if (!info) {
      setMeter(ramMeter, ramBarFill, null);
      setMeter(vramMeter, vramBarFill, null);
      setMeter(chatRamMeter, chatRamBarFill, null);
      setMeter(chatVramMeter, chatVramBarFill, null);
      chatModePill.textContent = "Offline";
      if (!chatStreaming) hideChatLoadingBanner();
      return;
    }
    setMeter(ramMeter, ramBarFill, info.ram_percent);
    setMeter(vramMeter, vramBarFill, info.vram_percent);
    setMeter(chatRamMeter, chatRamBarFill, info.ram_percent);
    setMeter(chatVramMeter, chatVramBarFill, info.vram_percent);

    if (info.chat_loading) {
      chatModePill.textContent = "Startet…";
      showChatLoadingBanner({
        elapsed: info.chat_load_elapsed,
        eta: info.chat_load_eta,
        total_est: info.chat_load_total_est,
        progress: info.chat_load_progress,
      });
    } else {
      if (!chatStreaming) hideChatLoadingBanner();
      if (!info.chat_ready) chatModePill.textContent = "Startet…";
      else if (info.chat_mode === "ram") chatModePill.textContent = "Bild aktiv";
      else if (info.chat_mode === "ondemand") chatModePill.textContent = "Auf Abruf";
      else chatModePill.textContent = "Bereit";
    }
  }

  /* === Multi-Source Server Config & Adaptive Polling === */
  async function loadServerConfig({ allowGithubApiFallback = false } = {}) {
    const bust = Date.now();
    const fetchTasks = [
      (async () => {
        const resp = await fetch(`server-config.json?t=${bust}`, { cache: "no-store" });
        if (!resp.ok) throw new Error("local config fetch failed");
        return resp.json();
      })(),
      (async () => {
        const resp = await fetch(
          `https://raw.githubusercontent.com/kiGENunlocked/kis--guiy/main/server-config.json?t=${bust}`,
          { cache: "no-store" },
        );
        if (!resp.ok) throw new Error("raw config fetch failed");
        return resp.json();
      })(),
    ];

    if (allowGithubApiFallback && Date.now() - lastGithubApiFallbackAt > 90000) {
      lastGithubApiFallbackAt = Date.now();
      fetchTasks.push(
        (async () => {
          const resp = await fetch(
            `https://api.github.com/repos/kiGENunlocked/kis--guiy/contents/server-config.json?t=${bust}`,
            { cache: "no-store" },
          );
          if (!resp.ok) throw new Error("github api config fetch failed");
          const envelope = await resp.json();
          const b64 = String(envelope?.content || "").replace(/\s+/g, "");
          if (!b64) throw new Error("empty github api config");
          return JSON.parse(atob(b64));
        })(),
      );
    }

    const results = await Promise.allSettled(fetchTasks);
    const byUrl = new Map();
    for (const res of results) {
      if (res.status !== "fulfilled" || !res.value) continue;
      const rawUrl = String(res.value.apiUrl || "").trim().replace(/\/+$/, "");
      if (!rawUrl.startsWith("https://")) continue;
      const updatedAt = res.value.updatedAt || "";
      const ts = updatedAt ? Date.parse(updatedAt) || 0 : 0;
      const existing = byUrl.get(rawUrl);
      if (!existing || ts > existing.ts) {
        byUrl.set(rawUrl, { apiUrl: rawUrl, updatedAt, ts });
      }
    }
    return Array.from(byUrl.values()).sort((a, b) => b.ts - a.ts);
  }

  async function probeHealthUrl(candidateUrl, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`${candidateUrl}/api/health`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!resp.ok) throw new Error("Healthcheck failed");
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function scheduleNextHealthCheck() {
    if (healthPollTimer) {
      clearTimeout(healthPollTimer);
      healthPollTimer = null;
    }
    const delayMs = serverOnline ? 15000 : 5000;
    healthPollTimer = setTimeout(() => checkHealth(), delayMs);
  }

  async function checkHealth() {
    if (healthCheckInFlight) return;
    healthCheckInFlight = true;
    const wasOnline = serverOnline;

    try {
      const candidates = await loadServerConfig({ allowGithubApiFallback: false });
      if (apiUrl && !candidates.some((c) => c.apiUrl === apiUrl)) {
        candidates.push({ apiUrl, updatedAt: "", ts: -1 });
      }
      if (candidates.length === 0) {
        const fb = await loadServerConfig({ allowGithubApiFallback: true });
        for (const item of fb) {
          if (!candidates.some((c) => c.apiUrl === item.apiUrl)) candidates.push(item);
        }
      }

      const tested = new Set();
      let matched = null;
      let info = null;
      for (const cand of candidates) {
        tested.add(cand.apiUrl);
        try {
          info = await probeHealthUrl(cand.apiUrl, 8000);
          matched = cand;
          break;
        } catch {
          // Try next URL
        }
      }

      if (!matched) {
        const fb = await loadServerConfig({ allowGithubApiFallback: true });
        for (const cand of fb) {
          if (tested.has(cand.apiUrl)) continue;
          tested.add(cand.apiUrl);
          try {
            info = await probeHealthUrl(cand.apiUrl, 8000);
            matched = cand;
            break;
          } catch {
            // Try next fallback URL
          }
        }
      }

      if (matched && info) {
        apiUrl = matched.apiUrl;
        if (matched.updatedAt) {
          footerInfo.textContent = `ATELIER KI • Aktualisiert ${new Date(matched.updatedAt).toLocaleString("de-DE")}`;
        }
        chatReady = Boolean(info.chat_ready);
        updateLoadDisplay(info);

        if (info.comfyui_ready) {
          serverOnline = true;
          if (info.prewarming) {
            setStatus("status-online", "Online • Modell lädt vor…");
          } else {
            const qText = info.queue_length > 0 ? ` • ${info.queue_length} aktiv` : "";
            setStatus("status-online", `Server Online${qText}`);
          }
          if (!initialSessionSyncDone || !wasOnline || hasPendingHydration) {
            syncSessionFromServer({ isInitialSync: !initialSessionSyncDone });
          }
        } else {
          serverOnline = false;
          setStatus("status-checking", "Server startet noch…");
        }
      } else {
        serverOnline = false;
        chatReady = false;
        setStatus("status-offline", "Server Offline");
        updateLoadDisplay(null);
      }
    } finally {
      healthCheckInFlight = false;
      updateSubmitState();
      updateChatSendState();
      scheduleNextHealthCheck();
    }
  }

  refreshStatusBtn.addEventListener("click", () => {
    refreshStatusBtn.classList.remove("is-spinning");
    void refreshStatusBtn.offsetWidth;
    refreshStatusBtn.classList.add("is-spinning");
    setStatus("status-checking", "Prüfe Server…");
    checkHealth();
  });

  async function parseJsonSafe(resp) {
    try {
      return await resp.json();
    } catch {
      return null;
    }
  }

  /* === Multi-Image Selection (1 to 10) === */
  function renderSelectedFiles() {
    selectedThumbs.innerHTML = "";
    const count = selectedFiles.length;
    selectedCountBadge.textContent = `${count} / ${MAX_FILES}`;
    if (count === 0) {
      dropPlaceholder.classList.remove("hidden");
      previewWrapper.classList.add("hidden");
      updateSubmitState();
      return;
    }
    dropPlaceholder.classList.add("hidden");
    previewWrapper.classList.remove("hidden");

    selectedFiles.forEach((entry, idx) => {
      const card = document.createElement("div");
      card.className = "thumb-item";

      const img = document.createElement("img");
      img.src = entry.url;
      img.alt = entry.name;

      const idxEl = document.createElement("span");
      idxEl.className = "thumb-index";
      idxEl.textContent = String(idx + 1);

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "thumb-remove";
      rmBtn.textContent = "×";
      rmBtn.setAttribute("aria-label", `${entry.name} entfernen`);
      rmBtn.disabled = batchRunning;
      rmBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (batchRunning) return;
        URL.revokeObjectURL(entry.url);
        selectedFiles = selectedFiles.filter((f) => f.id !== entry.id);
        renderSelectedFiles();
      });

      const cap = document.createElement("span");
      cap.className = "thumb-name";
      cap.textContent = entry.name;

      card.append(img, idxEl, rmBtn, cap);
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
    let skipped = 0;

    for (const file of incoming) {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        warnings.push(`„${file.name}“ übersprungen (nur PNG/JPG/WebP).`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        warnings.push(`„${file.name}“ ist größer als 15 MB.`);
        continue;
      }
      if (selectedFiles.length >= MAX_FILES) {
        skipped += 1;
        continue;
      }
      selectedFiles.push({
        id: ++fileSeq,
        file,
        name: file.name || "bild.png",
        url: URL.createObjectURL(file),
      });
    }
    if (skipped > 0) warnings.push(`Maximal ${MAX_FILES} Bilder gleichzeitig.`);
    if (warnings.length > 0) setError(warnings.join(" "));
    renderSelectedFiles();
  }

  dropZone.addEventListener("click", (e) => {
    if (batchRunning || e.target.closest("button")) return;
    fileInput.click();
  });
  dropZone.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !batchRunning) {
      e.preventDefault();
      fileInput.click();
    }
  });
  addMoreImagesBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!batchRunning) fileInput.click();
  });
  clearImagesBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (batchRunning) return;
    selectedFiles.forEach((f) => URL.revokeObjectURL(f.url));
    selectedFiles = [];
    renderSelectedFiles();
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files) addFiles(fileInput.files);
    fileInput.value = "";
  });
  ["dragenter", "dragover"].forEach((evtName) => {
    dropZone.addEventListener(evtName, (e) => {
      e.preventDefault();
      if (!batchRunning) dropZone.classList.add("is-dragover");
    });
  });
  ["dragleave", "drop"].forEach((evtName) => {
    dropZone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dropZone.classList.remove("is-dragover");
    });
  });
  dropZone.addEventListener("drop", (e) => {
    if (e.dataTransfer?.files) addFiles(e.dataTransfer.files);
  });

  /* === Results Gallery with Interactive Before/After Slider === */
  function safeDownloadName(seq, originalName) {
    const stem = (originalName || "bild").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_");
    return `atelier_ki_${seq}_${stem.slice(0, 28) || "bild"}.png`;
  }

  function attachBeforeAfterDrag(containerEl, afterWrapEl, dividerEl, handleEl) {
    let dragging = false;
    function setSplit(clientX) {
      const rect = containerEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      afterWrapEl.style.clipPath = `inset(0 0 0 ${pct}%)`;
      dividerEl.style.left = `${pct}%`;
      handleEl.style.left = `${pct}%`;
    }
    containerEl.addEventListener("pointerdown", (e) => {
      dragging = true;
      containerEl.setPointerCapture(e.pointerId);
      setSplit(e.clientX);
    });
    containerEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      setSplit(e.clientX);
    });
    ["pointerup", "pointercancel"].forEach((ev) => {
      containerEl.addEventListener(ev, () => {
        dragging = false;
      });
    });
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
      downloadAllBtn.textContent = `Alle laden (${count})`;
      downloadAllBtn.classList.remove("hidden");
    } else {
      downloadAllBtn.classList.add("hidden");
    }

    for (const res of completedResults) {
      const card = document.createElement("article");
      card.className = "result-card";

      const head = document.createElement("div");
      head.className = "result-head";
      const badge = document.createElement("span");
      badge.className = "tag mono";
      badge.textContent = `#${String(res.seq).padStart(2, "0")}`;
      const nameEl = document.createElement("span");
      nameEl.className = "result-name";
      nameEl.textContent = res.name;
      head.append(badge, nameEl);

      const compare = document.createElement("div");
      compare.className = "ba-compare";

      const beforeImg = document.createElement("img");
      beforeImg.className = "ba-img";
      beforeImg.src = res.beforeUrl;
      beforeImg.alt = `Vorher ${res.name}`;

      const afterWrap = document.createElement("div");
      afterWrap.className = "ba-after-wrap";
      const afterImg = document.createElement("img");
      afterImg.className = "ba-img";
      afterImg.src = res.afterUrl;
      afterImg.alt = `Nachher ${res.name}`;
      afterWrap.appendChild(afterImg);

      const divider = document.createElement("div");
      divider.className = "ba-divider";
      const handle = document.createElement("div");
      handle.className = "ba-handle";
      handle.textContent = "↔";

      const lblLeft = document.createElement("span");
      lblLeft.className = "ba-label left";
      lblLeft.textContent = "Vorher";
      const lblRight = document.createElement("span");
      lblRight.className = "ba-label right";
      lblRight.textContent = "Nachher";

      compare.append(beforeImg, afterWrap, divider, handle, lblLeft, lblRight);
      attachBeforeAfterDrag(compare, afterWrap, divider, handle);

      const footerActions = document.createElement("div");
      footerActions.className = "result-footer-actions";
      const dl = document.createElement("a");
      dl.className = "btn-primary";
      dl.href = res.afterUrl;
      dl.download = safeDownloadName(res.seq, res.name);
      dl.textContent = "Herunterladen";

      const zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className = "btn-ghost";
      zoomBtn.textContent = "Vollbild";
      zoomBtn.addEventListener("click", () => openLightbox(res.afterUrl, `Nachher • ${res.name}`));

      footerActions.append(dl, zoomBtn);
      card.append(head, compare, footerActions);
      resultsGrid.appendChild(card);
    }
  }

  async function hydrateCompletedJob(job, { silentRestore = false } = {}) {
    if (!job?.job_id || !job.result_url) return false;
    if (knownResultJobIds.has(job.job_id) || fetchingResultJobIds.has(job.job_id)) return false;

    const sessionIdAtStart = currentSession?.id;
    fetchingResultJobIds.add(job.job_id);
    try {
      const afterResp = await fetch(`${apiUrl}${job.result_url}`, { cache: "no-store" });
      if (!afterResp.ok) {
        hasPendingHydration = true;
        return false;
      }
      const afterBlob = await afterResp.blob();

      let beforeUrl = localBeforeMap.get(job.job_id) || "";
      if (beforeUrl) {
        localBeforeMap.delete(job.job_id);
      } else if (job.input_url) {
        try {
          const beforeResp = await fetch(`${apiUrl}${job.input_url}`, { cache: "no-store" });
          if (beforeResp.ok) beforeUrl = URL.createObjectURL(await beforeResp.blob());
        } catch {
          beforeUrl = "";
        }
      }
      const afterUrl = URL.createObjectURL(afterBlob);
      if (!beforeUrl) beforeUrl = URL.createObjectURL(afterBlob);

      if (!currentSession || currentSession.id !== sessionIdAtStart || knownResultJobIds.has(job.job_id)) {
        URL.revokeObjectURL(beforeUrl);
        URL.revokeObjectURL(afterUrl);
        return false;
      }

      knownResultJobIds.add(job.job_id);
      resultSeq += 1;
      completedResults.push({
        jobId: job.job_id,
        seq: resultSeq,
        createdAt: Number(job.created_at) || Date.now() / 1000,
        name: job.original_name || "bild.png",
        beforeUrl,
        afterUrl,
      });

      completedResults.sort((a, b) => a.createdAt - b.createdAt);
      completedResults.forEach((item, idx) => { item.seq = idx + 1; });
      resultSeq = completedResults.length;

      while (completedResults.length > MAX_RESULTS) {
        const removed = completedResults.shift();
        if (removed) {
          URL.revokeObjectURL(removed.beforeUrl);
          URL.revokeObjectURL(removed.afterUrl);
        }
      }

      renderResultsGallery();
      if (!silentRestore) {
        showToast(`Bild #${completedResults.length} ist fertig`, "success");
      }
      return true;
    } catch {
      hasPendingHydration = true;
      return false;
    } finally {
      fetchingResultJobIds.delete(job.job_id);
    }
  }

  downloadAllBtn.addEventListener("click", () => {
    showToast(`Lade ${completedResults.length} Bilder…`, "info");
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

  clearResultsBtn.addEventListener("click", async () => {
    clearResultsState();
    const sid = currentSession?.id;
    if (apiUrl && sid) {
      fetch(`${apiUrl}/api/sessions/${encodeURIComponent(sid)}/jobs`, { method: "DELETE" }).catch(() => null);
    }
  });

  /* === Background-Resilient 1-Hour Session Queue & Recovery === */
  function stopSessionPolling() {
    if (sessionPollTimer) {
      clearInterval(sessionPollTimer);
      sessionPollTimer = null;
    }
  }

  function startSessionPolling() {
    if (sessionPollTimer) return;
    sessionPollTimer = setInterval(() => syncSessionFromServer({ isInitialSync: false }), 1300);
  }

  function renderBatchChips(batchItems) {
    if (batchItems.length <= 1) {
      batchQueueList.classList.add("hidden");
      batchQueueList.innerHTML = "";
      return;
    }
    batchQueueList.classList.remove("hidden");
    batchQueueList.innerHTML = "";
    const labels = { queued: "Wartet", processing: "Läuft", completed: "Fertig", failed: "Fehler", cancelled: "Stopp" };
    batchItems.forEach((item, idx) => {
      const chip = document.createElement("span");
      chip.className = `batch-chip is-${item.status}`;
      const num = document.createElement("span");
      num.className = "mono";
      num.textContent = `#${idx + 1} ${labels[item.status] || ""}`.trim();
      const name = document.createElement("span");
      name.className = "batch-chip-name";
      name.textContent = item.name;
      chip.append(num, name);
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
    const finished = batchItems.filter((it) => ["completed", "failed", "cancelled"].includes(it.status)).length;
    const partial =
      activeIndex >= 0 && activeIndex < total && batchItems[activeIndex].status === "processing"
        ? activeItemPct / 100
        : 0;
    const pct = Math.min(100, Math.round(((finished + partial) / total) * 100));
    batchOverallLabel.textContent = `Stapel ${Math.min(finished + 1, total)} von ${total}`;
    batchOverallPercent.textContent = `${pct}%`;
    setAnimatedBar(batchProgressFill, pct);
  }

  async function syncSessionFromServer({ isInitialSync = false } = {}) {
    if (syncInFlight || !apiUrl) return;
    const session = ensureActiveSession({ showRotateToast: !isInitialSync });
    syncInFlight = true;
    try {
      const resp = await fetch(`${apiUrl}/api/sessions/${encodeURIComponent(session.id)}/jobs`, { cache: "no-store" });
      if (!resp.ok) return;
      const data = await parseJsonSafe(resp);
      const serverJobs = Array.isArray(data?.jobs) ? data.jobs : [];
      latestSessionJobs = serverJobs;
      initialSessionSyncDone = true;

      const completedToFetch = serverJobs.filter(
        (j) => j.status === "completed" && !knownResultJobIds.has(j.job_id) && !fetchingResultJobIds.has(j.job_id),
      );
      if (completedToFetch.length > 0) {
        hasPendingHydration = false;
        const results = await Promise.all(
          completedToFetch.map((job) => hydrateCompletedJob(job, { silentRestore: isInitialSync })),
        );
        const restored = results.filter(Boolean).length;
        if (isInitialSync && restored > 0) {
          showToast(
            `${restored === 1 ? "1 Bild" : `${restored} Bilder`} aus deiner 1-Std.-Sitzung wiederhergestellt`,
            "success",
          );
        }
      } else {
        hasPendingHydration = false;
      }

      if (uploadingBatch) return;

      const activeJobs = serverJobs.filter((j) => j.status === "queued" || j.status === "processing");
      if (activeJobs.length > 0) {
        const wasRunning = batchRunning;
        batchRunning = true;
        idleState.classList.add("hidden");
        progressState.classList.remove("hidden");

        const waveAnchor = Number(activeJobs[0].created_at) || 0;
        const waveJobs = serverJobs.filter(
          (j) =>
            j.status === "queued" ||
            j.status === "processing" ||
            (Number(j.created_at) || 0) >= waveAnchor - 45,
        );
        const batchItems = waveJobs.map((j) => ({ name: j.original_name || "bild.png", status: j.status }));
        const procJob = activeJobs.find((j) => j.status === "processing") || activeJobs[0];

        let activePct = 6;
        if (procJob.status === "processing") {
          activePct = Math.max(4, Math.min(99, procJob.progress || 4));
          progressLabel.textContent =
            procJob.total_steps > 0 && procJob.step > 0
              ? `Wird gerendert… (Schritt ${procJob.step}/${procJob.total_steps})`
              : procJob.stage || "Wird gerendert…";
          progressPercent.textContent = `${activePct}%`;
          setAnimatedBar(progressFill, activePct);
          queueMeta.textContent = "Dein Bild wird bearbeitet – du kannst die Seite schließen, alles bleibt 1 Std. erhalten.";
        } else {
          progressLabel.textContent = `Warteschlange: Position #${procJob.position}`;
          progressPercent.textContent = "Wartet";
          setAnimatedBar(progressFill, 6);
          queueMeta.textContent = "Sitzung bleibt 60 Minuten aktiv – Ergebnisse erscheinen automatisch.";
        }

        const activeIdx = waveJobs.findIndex((j) => j.job_id === procJob.job_id);
        renderBatchChips(batchItems);
        updateOverallBatchBar(batchItems, activeIdx >= 0 ? activeIdx : 0, activePct);

        const hasQueued = activeJobs.some((j) => j.status === "queued");
        cancelBatchBtn.disabled = !hasQueued;
        cancelBatchBtn.textContent = hasQueued ? "Wartende abbrechen" : "Bild läuft…";
        if (!wasRunning) {
          renderSelectedFiles();
          updateSubmitState();
        }
        startSessionPolling();
      } else {
        stopSessionPolling();
        if (batchRunning) {
          batchRunning = false;
          progressState.classList.add("hidden");
          idleState.classList.remove("hidden");
          cancelBatchBtn.disabled = false;
          cancelBatchBtn.textContent = "Abbrechen";

          const recentFailed = serverJobs.filter((j) => j.status === "failed" && j.error);
          if (recentFailed.length > 0 && !isInitialSync) {
            setError(recentFailed.slice(-2).map((j) => `${j.original_name}: ${j.error}`).join(" | "));
          }
          renderSelectedFiles();
          updateSubmitState();
          checkHealth();
        }
      }
    } catch {
      // Retry cleanly on next poll or focus/visibility event
    } finally {
      syncInFlight = false;
    }
  }

  cancelBatchBtn.addEventListener("click", async () => {
    const sid = currentSession?.id;
    if (!apiUrl || !sid || uploadingBatch) return;
    const queued = latestSessionJobs.filter((j) => j.status === "queued");
    if (!queued.length) return;
    cancelBatchBtn.disabled = true;
    cancelBatchBtn.textContent = "Bricht ab…";
    await Promise.all(
      queued.map((j) =>
        fetch(`${apiUrl}/api/jobs/${j.job_id}/cancel?session_id=${encodeURIComponent(sid)}`, {
          method: "POST",
        }).catch(() => null),
      ),
    );
    showToast("Wartende Bilder abgebrochen", "warn");
    syncSessionFromServer({ isInitialSync: false });
  });

  submitBtn.addEventListener("click", async () => {
    if (selectedFiles.length === 0 || !apiUrl || !serverOnline || batchRunning || uploadingBatch) return;
    setError("");

    const session = ensureActiveSession({ showRotateToast: false });
    const promptText = promptInput.value.trim();
    const stepsVal = stepsRange.value;
    const guidanceVal = guidanceRange.value;
    const filesToQueue = [...selectedFiles];
    const batchItems = filesToQueue.map((entry) => ({ file: entry.file, name: entry.name, status: "queued" }));

    uploadingBatch = true;
    batchRunning = true;
    renderSelectedFiles();
    updateSubmitState();

    idleState.classList.add("hidden");
    progressState.classList.remove("hidden");
    renderBatchChips(batchItems);
    updateOverallBatchBar(batchItems, 0, 0);
    cancelBatchBtn.disabled = true;
    cancelBatchBtn.textContent = "Reiht ein…";

    let queuedCount = 0;
    const failedMessages = [];

    try {
      for (let i = 0; i < filesToQueue.length; i++) {
        const entry = filesToQueue[i];
        progressLabel.textContent =
          filesToQueue.length > 1
            ? `Bild ${i + 1}/${filesToQueue.length} wird übergeben…`
            : "Bild wird übergeben…";
        const uploadPct = Math.round(((i + 0.4) / filesToQueue.length) * 100);
        progressPercent.textContent = `${uploadPct}%`;
        setAnimatedBar(progressFill, uploadPct);

        try {
          const fd = new FormData();
          fd.append("image", entry.file);
          fd.append("prompt", promptText);
          fd.append("steps", stepsVal);
          fd.append("guidance", guidanceVal);
          fd.append("session_id", session.id);

          const resp = await fetch(`${apiUrl}/api/edit`, { method: "POST", body: fd });
          const payload = await parseJsonSafe(resp);
          if (!resp.ok || !payload?.job_id) {
            throw new Error(payload?.detail || "Upload fehlgeschlagen.");
          }
          localBeforeMap.set(payload.job_id, URL.createObjectURL(entry.file));
          queuedCount += 1;
        } catch (err) {
          batchItems[i].status = "failed";
          renderBatchChips(batchItems);
          failedMessages.push(`${entry.name}: ${err.message || "Fehler beim Einreihen."}`);
        }
      }
      if (failedMessages.length > 0) setError(failedMessages.join(" | "));
    } finally {
      uploadingBatch = false;
      if (queuedCount > 0) {
        showToast(
          queuedCount > 1
            ? `${queuedCount} Bilder eingereiht – Sitzung speichert 1 Std.`
            : "Bild eingereiht – wird bearbeitet",
          "info",
        );
        startSessionPolling();
        await syncSessionFromServer({ isInitialSync: false });
        checkHealth();
      } else {
        batchRunning = false;
        progressState.classList.add("hidden");
        idleState.classList.remove("hidden");
        cancelBatchBtn.disabled = false;
        cancelBatchBtn.textContent = "Abbrechen";
        renderSelectedFiles();
        updateSubmitState();
      }
    }
  });

  /* === Chat Modal (Apple iOS Safari + Samsung Android Chrome Optimized) === */
  function clearMobileViewportStyles() {
    chatModal.style.top = "";
    chatModal.style.left = "";
    chatModal.style.width = "";
    chatModal.style.height = "";
    chatModal.style.bottom = "";
    chatModal.style.right = "";
    if (chatComposer) chatComposer.style.paddingBottom = "";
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
      if (chatComposer) chatComposer.style.paddingBottom = keyboardOpen ? "8px" : "";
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
    if (!isCoarsePointer()) chatInput.focus();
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
      if (imageLightbox && !imageLightbox.classList.contains("hidden")) closeLightbox();
      else if (!chatModal.classList.contains("hidden")) closeChatModal();
    }
  });

  clearChatBtn.addEventListener("click", () => {
    if (chatStreaming) return;
    resetChatUiToWelcome();
    saveDraftState();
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
    saveDraftState();
    appendBubble("user", text);

    const assistantBubble = appendBubble("assistant", "");
    const textSpan = document.createElement("span");
    textSpan.className = "chat-bubble-text";
    textSpan.textContent = "…";
    assistantBubble.appendChild(textSpan);

    let searchBadge = null;
    let thinkingBox = null;
    let thinkingSummary = null;
    let thinkingContentEl = null;
    let thinkingText = "";
    let thinkingStartMs = 0;
    let thinkingFinalized = false;
    let assistantText = "";

    chatStreaming = true;
    updateChatSendState();

    function ensureThinkingBox() {
      if (thinkingBox) return;
      thinkingStartMs = Date.now();
      thinkingBox = document.createElement("details");
      thinkingBox.className = "chat-thinking-box";
      thinkingSummary = document.createElement("summary");
      thinkingSummary.textContent = "Denkt nach…";
      thinkingContentEl = document.createElement("div");
      thinkingContentEl.className = "chat-thinking-content";
      thinkingBox.append(thinkingSummary, thinkingContentEl);
      assistantBubble.insertBefore(thinkingBox, textSpan);
    }

    function finalizeThinkingSummary() {
      if (!thinkingBox || !thinkingSummary || thinkingFinalized) return;
      thinkingFinalized = true;
      const secs = Math.max(0.1, (Date.now() - thinkingStartMs) / 1000).toFixed(1).replace(".", ",");
      thinkingSummary.textContent = `Gedankengang anzeigen (${secs} s)`;
    }

    function upsertSearchBadge(searchEvt) {
      if (!searchBadge) {
        searchBadge = document.createElement("div");
        searchBadge.className = "chat-search-badge";
        assistantBubble.insertBefore(searchBadge, thinkingBox || textSpan);
      }
      searchBadge.innerHTML = "";
      searchBadge.classList.remove("is-error");
      const label = document.createElement("span");
      const q = searchEvt.query || "";
      if (searchEvt.status === "searching") {
        label.textContent = `Suche im Web: „${q}“…`;
        searchBadge.appendChild(label);
      } else if (searchEvt.status === "done") {
        label.textContent = `Websuche: „${q}“`;
        searchBadge.appendChild(label);
        if (Array.isArray(searchEvt.sources) && searchEvt.sources.length > 0) {
          const list = document.createElement("div");
          list.className = "chat-search-sources";
          searchEvt.sources.slice(0, 3).forEach((src) => {
            if (!src?.url || !/^https?:\/\//i.test(src.url)) return;
            const a = document.createElement("a");
            a.className = "chat-search-source";
            a.href = src.url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = src.domain || "Quelle";
            a.title = src.title || src.url;
            list.appendChild(a);
          });
          if (list.children.length > 0) searchBadge.appendChild(list);
        }
      } else {
        searchBadge.classList.add("is-error");
        label.textContent = `Websuche nicht verfügbar: „${q}“`;
        searchBadge.appendChild(label);
      }
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    try {
      const resp = await fetch(`${apiUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: chatHistory, thinking: chatThinkingEnabled }),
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
            if (evt.loading) {
              if (evt.loading.status === "ready") {
                hideChatLoadingBanner();
                chatModePill.textContent = "Bereit";
                if (!assistantText && !thinkingText) textSpan.textContent = "…";
              } else {
                showChatLoadingBanner(evt.loading);
                chatModePill.textContent = "Startet…";
                if (!assistantText && !thinkingText) {
                  textSpan.textContent = "Modell startet – deine Antwort beginnt automatisch…";
                }
              }
            }
            if (evt.search) upsertSearchBadge(evt.search);
            if (evt.reasoning) {
              hideChatLoadingBanner();
              ensureThinkingBox();
              thinkingText += evt.reasoning;
              thinkingContentEl.textContent = thinkingText;
              if (!assistantText) textSpan.textContent = "";
              chatMessages.scrollTop = chatMessages.scrollHeight;
            }
            if (evt.delta) {
              hideChatLoadingBanner();
              finalizeThinkingSummary();
              assistantText += evt.delta;
              textSpan.textContent = assistantText;
              chatMessages.scrollTop = chatMessages.scrollHeight;
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message && !innerErr.message.includes("JSON")) {
              throw innerErr;
            }
          }
        }
      }

      finalizeThinkingSummary();
      if (!assistantText) {
        textSpan.textContent = "(Keine Antwort erhalten)";
      } else {
        chatHistory.push({ role: "assistant", content: assistantText });
        saveDraftState();
      }
    } catch (err) {
      assistantBubble.remove();
      chatHistory.pop();
      saveDraftState();
      setChatError(err.message || "Chat-Verbindung unterbrochen.");
    } finally {
      hideChatLoadingBanner();
      chatStreaming = false;
      updateChatSendState();
      checkHealth();
    }
  }

  /* === Lifecycle Wake-Up Listeners === */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      updateSessionTimerDisplay();
      syncSessionFromServer({ isInitialSync: !initialSessionSyncDone });
      checkHealth();
    }
  });
  window.addEventListener("pageshow", () => {
    updateSessionTimerDisplay();
    syncSessionFromServer({ isInitialSync: !initialSessionSyncDone });
    checkHealth();
  });
  window.addEventListener("focus", () => {
    updateSessionTimerDisplay();
    syncSessionFromServer({ isInitialSync: !initialSessionSyncDone });
  });
  window.addEventListener("online", () => {
    checkHealth();
    syncSessionFromServer({ isInitialSync: !initialSessionSyncDone });
  });

  loadOrCreateSession();
  syncAllSliders();
  restoreDraftState();
  updateThinkingToggleUi();
  updateSubmitState();
  checkHealth();
  setInterval(updateSessionTimerDisplay, 30000);
})();
