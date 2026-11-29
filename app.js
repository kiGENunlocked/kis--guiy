(() => {
  const MAX_BYTES = 15 * 1024 * 1024;
  let apiUrl = "";
  let serverOnline = false;
  let selectedFile = null;
  let previewObjectUrl = null;
  let resultObjectUrl = null;
  let activeJobId = null;

  const serverBadge = document.getElementById("serverBadge");
  const serverStatusText = document.getElementById("serverStatusText");
  const refreshStatusBtn = document.getElementById("refreshStatusBtn");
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

  function updateSubmitState() {
    const ready = serverOnline && Boolean(selectedFile) && promptInput.value.trim().length > 0 && !activeJobId;
    submitBtn.disabled = !ready;
  }

  function setStatus(mode, text) {
    serverBadge.className = `status-pill ${mode}`;
    serverStatusText.textContent = text;
  }

  async function loadServerConfig() {
    try {
      const resp = await fetch(`server-config.json?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return "";
      const data = await resp.json();
      const rawUrl = (data.apiUrl || "").trim().replace(/\/+$/, "");
      if (data.updatedAt) {
        footerInfo.textContent = `Tunnel aktualisiert: ${new Date(data.updatedAt).toLocaleString("de-DE")}`;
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
      setStatus("status-offline", "Server aktuell Offline");
      updateSubmitState();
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
      if (info.comfyui_ready) {
        serverOnline = true;
        const qText = info.queue_length > 0 ? ` • Warteschlange: ${info.queue_length}` : "";
        setStatus("status-online", `GPU Server Online${qText}`);
      } else {
        serverOnline = false;
        setStatus("status-checking", "GPU Server startet noch…");
      }
    } catch {
      serverOnline = false;
      setStatus("status-offline", "Server aktuell Offline");
    }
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

  async function pollJob(jobId) {
    while (activeJobId === jobId) {
      try {
        const resp = await fetch(`${apiUrl}/api/jobs/${jobId}`, { cache: "no-store" });
        if (!resp.ok) {
          throw new Error("Statusabfrage fehlgeschlagen.");
        }
        const job = await resp.json();

        if (job.status === "queued") {
          progressLabel.textContent = `Warteschlange: Position #${job.position}`;
          progressPercent.textContent = "Wartet";
          progressFill.style.width = "6%";
          queueMeta.textContent = "Auf der RTX 3080 wird immer 1 Bild gleichzeitig berechnet.";
        } else if (job.status === "processing") {
          const pct = Math.max(5, Math.min(99, job.progress || 5));
          progressLabel.textContent =
            job.total_steps > 0 && job.step > 0
              ? `Wird auf RTX 3080 berechnet… (Schritt ${job.step}/${job.total_steps})`
              : "Modell lädt & Bild wird auf RTX 3080 berechnet…";
          progressPercent.textContent = `${pct}%`;
          progressFill.style.width = `${pct}%`;
          queueMeta.textContent = "Ultra-realistische Bearbeitung läuft…";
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
          activeJobId = null;
          updateSubmitState();
          checkHealth();
          return;
        } else if (job.status === "failed") {
          throw new Error(job.error || "Unbekannter Fehler bei der Generierung.");
        }
      } catch (err) {
        setError(err.message || "Verbindung zum GPU-Server unterbrochen.");
        progressState.classList.add("hidden");
        activeJobId = null;
        updateSubmitState();
        return;
      }

      await new Promise((r) => setTimeout(r, 1000));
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
    queueMeta.textContent = "Übertrage Bild verschlüsselt an deinen GPU-Server…";

    try {
      submitBtn.disabled = true;
      const resp = await fetch(`${apiUrl}/api/edit`, {
        method: "POST",
        body: formData,
      });
      const payload = await resp.json();
      if (!resp.ok) {
        throw new Error(payload.detail || "Upload fehlgeschlagen.");
      }
      activeJobId = payload.job_id;
      pollJob(activeJobId);
    } catch (err) {
      setError(err.message || "Server nicht erreichbar.");
      progressState.classList.add("hidden");
      idleState.classList.remove("hidden");
      activeJobId = null;
      updateSubmitState();
    }
  });

  checkHealth();
  setInterval(checkHealth, 15000);
})();
