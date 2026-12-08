const actionButtons = document.querySelectorAll(".site-nav .action-button");
const contentSections = document.querySelectorAll(".content-section");
const rhythmFilter = document.querySelector("#rhythm-filter");
const rhythmCards = document.querySelectorAll(".rhythm-card");
const practicePanel = document.querySelector("#practice-panel");
const closePracticeButton = document.querySelector("#close-practice");
const practiceImage = document.querySelector("#practice-image");
const practiceStatus = document.querySelector("#practice-status");
const practiceFeedback = document.querySelector("#practice-feedback");
const startPracticeButton = document.querySelector("#start-practice");
const helpRhythmButton = document.querySelector("#help-rhythm");
const aiHelp = document.querySelector("#ai-help");
const aiHelpStatus = document.querySelector("#ai-help-status");
const aiDraftActions = document.querySelector("#ai-draft-actions");
const approveAiDraftButton = document.querySelector("#approve-ai-draft");
const rejectAiDraftButton = document.querySelector("#reject-ai-draft");
const regenerateAiDraftButton = document.querySelector("#regenerate-ai-draft");

const BEAT_INTERVAL = 0.5;
const COUNT_IN_BEATS = 4;
const TIMING_TOLERANCE_MS = 150;
const LATE_WINDOW_MS = 250;

let selectedRhythm = null;
let audioContext = null;
let clickBus = null;
let noteTimes = [];
let nextNoteIndex = 0;
let practiceActive = false;
let sessionId = 0;
let startTimer = null;
let missTimer = null;
let stopTimer = null;
let aiRequestId = 0;
let currentAiDraftSessionId = null;
let currentAiDraftText = "";
let currentAiDraftWasSaved = false;
let currentSavedAnalysis = "";

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "The request could not be completed.");
  }
  return result;
}

function closeSections() {
  contentSections.forEach((section) => {
    section.hidden = true;
    section.classList.add("is-hidden");
  });

  actionButtons.forEach((button) => {
    button.setAttribute("aria-expanded", "false");
  });
}

function scheduleClick(when) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.25, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.08);
  oscillator.connect(gain);
  gain.connect(clickBus);
  oscillator.start(when);
  oscillator.stop(when + 0.08);
}

function stopMetronome() {
  if (clickBus) {
    clickBus.disconnect();
    clickBus = null;
  }
}

function resetPractice() {
  sessionId += 1;
  aiRequestId += 1;
  if (currentAiDraftSessionId) {
    postJson("/api/ai/counting", {
      action: "cancel",
      session_id: currentAiDraftSessionId,
    }).catch((error) => console.error("Could not discard the AI draft:", error));
  }
  currentAiDraftSessionId = null;
  currentAiDraftText = "";
  currentAiDraftWasSaved = false;
  currentSavedAnalysis = "";
  aiDraftActions.querySelectorAll("button").forEach((button) => {
    button.disabled = false;
  });
  window.clearTimeout(startTimer);
  window.clearTimeout(missTimer);
  window.clearTimeout(stopTimer);
  startTimer = null;
  missTimer = null;
  stopTimer = null;
  stopMetronome();
  practiceActive = false;
  nextNoteIndex = 0;
  noteTimes = [];
  startPracticeButton.disabled = false;
  helpRhythmButton.disabled = false;
  helpRhythmButton.hidden = false;
  aiDraftActions.classList.add("is-hidden");
  practiceStatus.textContent = "Choose Practice to begin.";
  aiHelpStatus.textContent = "";
  aiHelp.textContent = "";
}

function closePractice() {
  resetPractice();
  practicePanel.hidden = true;
  practicePanel.classList.add("is-hidden");
}

function openPractice(card) {
  resetPractice();
  selectedRhythm = {
    id: card.dataset.rhythmId,
    title: card.dataset.rhythmTitle,
    ref: card.dataset.rhythmRef,
    beats: JSON.parse(card.dataset.rhythmBeats),
  };
  practiceImage.src = selectedRhythm.ref;
  practiceImage.alt = selectedRhythm.title;
  practiceFeedback.textContent = "";
  aiHelpStatus.textContent = "";
  aiHelp.textContent = "";
  helpRhythmButton.disabled = false;
  practicePanel.hidden = false;
  practicePanel.classList.remove("is-hidden");
  practicePanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function advanceNote(result) {
  practiceFeedback.textContent = result;
  nextNoteIndex += 1;
}

function settleOverdueNotes(now) {
  while (nextNoteIndex < noteTimes.length && now >= noteTimes[nextNoteIndex] + LATE_WINDOW_MS) {
    advanceNote("Missed");
  }
}

function armMissTimer() {
  window.clearTimeout(missTimer);
  missTimer = null;

  if (!practiceActive || nextNoteIndex >= noteTimes.length) {
    return;
  }

  const delay = noteTimes[nextNoteIndex] + LATE_WINDOW_MS - performance.now();
  missTimer = window.setTimeout(() => {
    missTimer = null;
    settleOverdueNotes(performance.now());
    afterNoteChange();
  }, Math.max(0, delay));
}

function afterNoteChange() {
  if (nextNoteIndex >= noteTimes.length) {
    finishPractice();
  } else {
    armMissTimer();
  }
}

function finishPractice() {
  if (!practiceActive) {
    return;
  }

  practiceActive = false;
  window.clearTimeout(missTimer);
  missTimer = null;
  const finalNoteRemaining = noteTimes[noteTimes.length - 1] - performance.now();
  stopTimer = window.setTimeout(() => {
    stopTimer = null;
    stopMetronome();
  }, Math.max(100, finalNoteRemaining + 100));
  practiceStatus.textContent = "Practice complete.";
  startPracticeButton.disabled = false;
}

async function requestRhythmHelp() {
  if (!selectedRhythm || helpRhythmButton.disabled) {
    return;
  }

  helpRhythmButton.disabled = true;
  const requestId = ++aiRequestId;
  aiHelpStatus.textContent = "Analyzing this rhythm...";
  try {
    const result = await postJson("/api/ai/counting", {
      action: "generate",
      rhythm_id: Number(selectedRhythm.id),
    });
    if (requestId !== aiRequestId) {
      postJson("/api/ai/counting", {
        action: "cancel",
        session_id: result.session_id,
      }).catch((error) => console.error("Could not discard the AI draft:", error));
      return;
    }

    currentAiDraftSessionId = result.session_id;
    currentAiDraftText = result.analysis;
    currentAiDraftWasSaved = result.is_saved;
    currentSavedAnalysis = result.is_saved ? result.analysis : "";
    aiDraftActions.querySelectorAll("button").forEach((button) => {
      button.disabled = false;
    });
    aiHelp.textContent = result.analysis;
    aiHelpStatus.textContent = result.is_saved
      ? "Saved counting guidance. Save, reject, or regenerate it."
      : "Review this suggestion before saving.";
    helpRhythmButton.hidden = true;
    aiDraftActions.classList.remove("is-hidden");
  } catch (error) {
    if (requestId === aiRequestId) {
      aiHelpStatus.textContent =
        error instanceof Error
          ? error.message
          : "Could not get counting help. Please try again.";
    }
  } finally {
    if (requestId === aiRequestId) {
      helpRhythmButton.disabled = false;
    }
  }
}

async function handleAiDraftAction(action) {
  const draftSessionId = currentAiDraftSessionId;
  if (!draftSessionId) {
    return;
  }

  const draftWasSaved = currentAiDraftWasSaved;
  const actionButtons = aiDraftActions.querySelectorAll("button");
  actionButtons.forEach((button) => {
    button.disabled = true;
  });
  const requestId = ++aiRequestId;
  aiHelpStatus.textContent =
    action === "regenerate"
      ? "Regenerating suggestion..."
      : action === "save"
        ? "Saving suggestion..."
        : "Rejecting suggestion...";

  try {
    let result;
    if (action === "save") {
      result = await postJson("/api/ai/counting/approve", {
        session_id: draftSessionId,
      });
    } else if (action === "reject" && draftWasSaved) {
      result = await postJson("/api/ai/counting/approve", {
        session_id: draftSessionId,
        decision: "reject",
      });
    } else {
      result = await postJson("/api/ai/counting", {
        action: action === "reject" ? "cancel" : action,
        session_id: draftSessionId,
        rhythm_id: Number(selectedRhythm.id),
      });
    }

    if (requestId !== aiRequestId) {
      if (action === "regenerate") {
        postJson("/api/ai/counting", {
          action: "cancel",
          session_id: draftSessionId,
        }).catch((error) => console.error("Could not discard the AI draft:", error));
      }
      return;
    }

    if (action === "regenerate") {
      currentAiDraftText = result.analysis;
      currentAiDraftWasSaved = result.is_saved;
      aiHelp.textContent = result.analysis;
      aiHelpStatus.textContent = "Review this suggestion before saving.";
    } else {
      currentAiDraftSessionId = null;
      currentAiDraftWasSaved = false;
      actionButtons.forEach((button) => {
        button.disabled = false;
      });
      aiDraftActions.classList.add("is-hidden");
      helpRhythmButton.hidden = false;
      if (action === "save") {
        aiHelp.textContent = result.analysis;
        currentSavedAnalysis = result.analysis;
        aiHelpStatus.textContent = "Counting guidance saved.";
      } else {
        currentSavedAnalysis = draftWasSaved
          ? result.analysis || ""
          : currentSavedAnalysis;
        aiHelp.textContent = currentSavedAnalysis;
        currentAiDraftText = "";
        aiHelpStatus.textContent = currentSavedAnalysis
          ? "Suggestion rejected. The previously saved guidance is unchanged."
          : "Counting guidance rejected.";
      }
    }
  } catch (error) {
    if (requestId === aiRequestId) {
      aiHelp.textContent = currentAiDraftText;
      aiHelpStatus.textContent =
        error instanceof Error
          ? error.message
          : "Could not update the counting suggestion.";
    }
  } finally {
    if (requestId === aiRequestId && currentAiDraftSessionId === draftSessionId) {
      actionButtons.forEach((button) => {
        button.disabled = false;
      });
    }
  }
}

function handlePracticeKeydown(event) {
  if (!practiceActive || event.repeat) {
    return;
  }

  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
    return;
  }

  const now = performance.now();
  settleOverdueNotes(now);

  if (nextNoteIndex >= noteTimes.length) {
    afterNoteChange();
    return;
  }

  event.preventDefault();
  const difference = now - noteTimes[nextNoteIndex];

  if (difference < -TIMING_TOLERANCE_MS) {
    practiceFeedback.textContent = "Early";
  } else if (difference <= TIMING_TOLERANCE_MS) {
    advanceNote("On time");
  } else {
    advanceNote("Late");
  }

  afterNoteChange();
}

async function beginPractice() {
  if (!selectedRhythm || practiceActive) {
    return;
  }

  resetPractice();
  const session = sessionId;
  startPracticeButton.disabled = true;
  practiceStatus.textContent = "Get ready...";
  practiceFeedback.textContent = "";

  audioContext = audioContext || new AudioContext();
  await audioContext.resume();

  if (session !== sessionId) {
    return;
  }

  startCountInAndRhythm(session);
}

function startCountInAndRhythm(session) {
  const LEAD_SECONDS = 0.1;
  const countInEnd = (COUNT_IN_BEATS - 1) * BEAT_INTERVAL;
  const latencyMs = (audioContext.outputLatency || audioContext.baseLatency || 0) * 1000;

  const firstClickAudio = audioContext.currentTime + LEAD_SECONDS;
  const firstClickPerf = performance.now() + LEAD_SECONDS * 1000 + latencyMs;
  const rhythmRefPerf = firstClickPerf + countInEnd * 1000;

  let totalSeconds = 0;
  noteTimes = selectedRhythm.beats.map((beat) => {
    totalSeconds += Number(beat);
    return rhythmRefPerf + totalSeconds * 1000;
  });

  clickBus = audioContext.createGain();
  clickBus.connect(audioContext.destination);

  const lastNoteSeconds = countInEnd + totalSeconds;
  const clickCount = Math.floor(lastNoteSeconds / BEAT_INTERVAL + 1e-6);
  for (let i = 0; i <= clickCount; i += 1) {
    scheduleClick(firstClickAudio + i * BEAT_INTERVAL);
  }

  startTimer = window.setTimeout(() => {
    if (session !== sessionId) {
      return;
    }

    startTimer = null;
    practiceActive = true;
    practiceStatus.textContent = "Press any key in time with the rhythm.";
    armMissTimer();
  }, rhythmRefPerf - performance.now());
}

actionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const targetSection = document.querySelector(`#${button.dataset.section}`);
    const isOpen = button.getAttribute("aria-expanded") === "true";

    closeSections();
    closePractice();

    if (!isOpen && targetSection) {
      targetSection.hidden = false;
      targetSection.classList.remove("is-hidden");
      button.setAttribute("aria-expanded", "true");
      targetSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
});

rhythmCards.forEach((card) => {
  card.addEventListener("click", () => openPractice(card));
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPractice(card);
    }
  });
});

rhythmFilter.addEventListener("input", () => {
  const searchTerm = rhythmFilter.value.trim().toLowerCase();

  rhythmCards.forEach((card) => {
    card.hidden = !card.textContent.toLowerCase().includes(searchTerm);
  });
});

startPracticeButton.addEventListener("click", beginPractice);
helpRhythmButton.addEventListener("click", requestRhythmHelp);
approveAiDraftButton.addEventListener("click", () => handleAiDraftAction("save"));
rejectAiDraftButton.addEventListener("click", () => handleAiDraftAction("reject"));
regenerateAiDraftButton.addEventListener("click", () => handleAiDraftAction("regenerate"));
closePracticeButton.addEventListener("click", closePractice);
document.addEventListener("keydown", handlePracticeKeydown);