/* =========================================================
   MINDMATE - COGNITIVE CARE COMPANION
   Fullstack Frontend Engine
========================================================= */

const API_BASE = window.MINDMATE_API_BASE || ((window.location.protocol === "file:" || ["localhost","127.0.0.1"].includes(window.location.hostname)) ? "http://localhost:5000/api" : `${window.location.origin}/api`);
let sessionToken = localStorage.getItem("mindmateToken") || "";

// Global App State
let currentProfile = {
  name: "Komal",
  email: "komal@mindmate.app",
  bio: "BCA Student • MINDMATE demo profile",
  avatar: "",
  phone: "+91 98765 43210",
  emergencyContact: "Caregiver / Family (+91 98765 43210)",
  age: 21,
  cognitiveScore: 78,
  activitiesToday: 0,
  streak: 1,
  points: 120
};

let activeGame = {
  id: "",
  name: "",
  level: 1,
  points: 0,
  data: null,
  userChoices: [],
  timer: null,
  countdown: null
};

let recognitionInstance = null;
let isListening = false;
let audioCtx = null;

/* =========================================================
   AUDIO FEEDBACK (SYNTHESIZER)
========================================================= */
function playTone(freq, type = "sine", duration = 0.15) {
  try {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) {
    // Audio context not allowed or unsupported
  }
}

function playSuccessSound() {
  playTone(523.25, "sine", 0.12); // C5
  setTimeout(() => playTone(659.25, "sine", 0.14), 100); // E5
  setTimeout(() => playTone(783.99, "triangle", 0.22), 220); // G5
}

function playErrorSound() {
  playTone(280, "sawtooth", 0.18);
  setTimeout(() => playTone(220, "sawtooth", 0.25), 120);
}

function playClickSound() {
  playTone(800, "sine", 0.05);
}

/* =========================================================
   PAGE INITIALIZATION & LOADER
========================================================= */
window.addEventListener("DOMContentLoaded", async () => {
  // Set today's date in header
  const todayEl = document.getElementById("today");
  if (todayEl) {
    const options = { weekday: "short", month: "short", day: "numeric" };
    todayEl.innerText = new Date().toLocaleDateString("en-US", options);
  }

  // Load saved preferences
  initPreferences();

  // Establish a real short-lived demo JWT for local preview, then load user data.
  await ensureSession();
  await loadProfileData();

  // Load progress, memories, and reminders
  loadProgressData();
  loadMemories();
  loadReminders();
  generateCoach();

  // Setup click outside modal listeners
  setupModalListeners();

  // Hide loader smoothly
  setTimeout(() => {
    const loader = document.getElementById("loader");
    if (loader) {
      loader.classList.add("hide");
      setTimeout(() => { loader.style.display = "none"; }, 500);
    }
  }, 900);
});

/* =========================================================
   API COMMUNICATION LAYER (WITH LOCALSTORAGE FALLBACK)
========================================================= */
async function ensureSession() {
  if (sessionToken) return true;
  try {
    const res = await fetch(`${API_BASE}/auth/demo`, { method: "POST", headers: { "Content-Type": "application/json" } });
    if (!res.ok) return false;
    const data = await res.json();
    sessionToken = data.token || "";
    if (sessionToken) localStorage.setItem("mindmateToken", sessionToken);
    return !!sessionToken;
  } catch { return false; }
}

async function apiRequest(endpoint, method = "GET", body = null, retry = true) {
  if (!sessionToken && endpoint !== "/auth/demo") await ensureSession();
  const options = {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(sessionToken ? { "Authorization": `Bearer ${sessionToken}` } : {})
    }
  };
  if (body) {
    options.body = JSON.stringify(body);
  }

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, options);
    if (res.status === 401 && retry) {
      sessionToken = "";
      localStorage.removeItem("mindmateToken");
      if (await ensureSession()) return apiRequest(endpoint, method, body, false);
    }
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn(`Backend request to ${endpoint} unavailable, using local store fallback.`);
  }
  return null;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[ch]));
}

/* =========================================================
   NAVIGATION & SEARCH
========================================================= */
function showPage(pageId, navButton) {
  document.querySelectorAll(".page").forEach(page => page.classList.remove("active"));
  const targetPage = document.getElementById(pageId);
  if (targetPage) {
    targetPage.classList.add("active");
  }

  document.querySelectorAll(".sidebar nav .nav").forEach(btn => btn.classList.remove("active"));
  if (navButton) {
    navButton.classList.add("active");
  } else {
    // Find matching nav button
    const matchingNav = Array.from(document.querySelectorAll(".sidebar nav .nav")).find(btn =>
      btn.getAttribute("onclick") && btn.getAttribute("onclick").includes(pageId)
    );
    if (matchingNav) matchingNav.classList.add("active");
  }

  window.scrollTo({ top: 0, behavior: "smooth" });

  // If mobile, close sidebar
  const sidebar = document.getElementById("sidebar");
  if (sidebar && window.innerWidth <= 900) {
    sidebar.classList.remove("open");
  }
}

function toggleSidebar() {
  const sidebar = document.getElementById("sidebar");
  if (sidebar) sidebar.classList.toggle("open");
}

function searchApp(query) {
  if (!query) return;
  const q = query.toLowerCase().trim();

  if (q.includes("game") || q.includes("puzzle") || q.includes("memory") || q.includes("play")) {
    showPage("games");
  } else if (q.includes("progress") || q.includes("score") || q.includes("stat")) {
    showPage("progress");
  } else if (q.includes("coach") || q.includes("ai") || q.includes("guide")) {
    showPage("coach");
  } else if (q.includes("care") || q.includes("routine") || q.includes("remind")) {
    showPage("care");
  } else if (q.includes("caregiver") || q.includes("note") || q.includes("family")) {
    showPage("caregiver");
  } else if (q.includes("profile") || q.includes("setting") || q.includes("dp") || q.includes("avatar")) {
    showPage("profile");
  } else if (q.includes("book") || q.includes("photo")) {
    showPage("memory");
  }
}

/* =========================================================
   MODALS UTILITY
========================================================= */
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.add("show");
  }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove("show");
  }
  if (modalId === "gameModal") {
    clearActiveGame();
  }
  if (modalId === "voiceModal") {
    stopListening();
  }
}

function setupModalListeners() {
  document.querySelectorAll(".modal").forEach(modal => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        closeModal(modal.id);
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal.show").forEach(m => closeModal(m.id));
    }
  });
}

function showToast(message) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    document.body.appendChild(toast);
  }
  toast.innerText = message;
  toast.style.opacity = "1";
  toast.style.transform = "translateY(0)";

  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
  }, 2800);
}

/* =========================================================
   PROFILE & DP (AVATAR) MANAGEMENT
========================================================= */
async function loadProfileData() {
  // Try loading from backend first
  const serverProfile = await apiRequest("/profile");
  if (serverProfile) {
    currentProfile = { ...currentProfile, ...serverProfile };
  } else {
    // Fallback to localStorage
    const saved = localStorage.getItem("mindmateProfile");
    if (saved) {
      try {
        currentProfile = { ...currentProfile, ...JSON.parse(saved) };
      } catch (e) {}
    }
  }

  applyProfileToUI();
}

function applyProfileToUI() {
  const name = currentProfile.name || "Komal";
  const bio = currentProfile.bio || "BCA Student • MINDMATE demo profile";
  const email = currentProfile.email || "komal@mindmate.app";
  const contact = currentProfile.emergencyContact || "Parent / Caregiver (+91 98765 43210)";
  const avatar = currentProfile.avatar || "";

  // 1. Topbar Avatar
  const topAvatar = document.getElementById("topAvatar");
  if (topAvatar) {
    renderAvatarInto(topAvatar, avatar, name);
  }

  // 2. Hero Greeting
  const heroNameEl = document.getElementById("heroUserName");
  if (heroNameEl) {
    heroNameEl.innerText = `${name}.`;
  }

  // 3. Profile Card Elements
  const profileCardName = document.getElementById("profileCardName");
  if (profileCardName) profileCardName.innerText = name;

  const profileCardBio = document.getElementById("profileCardBio");
  if (profileCardBio) profileCardBio.innerText = bio;

  const profileCardEmail = document.getElementById("profileCardEmail");
  if (profileCardEmail) profileCardEmail.innerText = `📧 ${email}`;

  const profileCardContact = document.getElementById("profileCardContact");
  if (profileCardContact) profileCardContact.innerText = `📞 Emergency: ${contact}`;

  const profileAvatarDisplay = document.getElementById("profileAvatarDisplay");
  if (profileAvatarDisplay) {
    renderAvatarInto(profileAvatarDisplay, avatar, name);
  }

  // 4. Populate Form Inputs
  const nameInput = document.getElementById("profileNameInput");
  if (nameInput) nameInput.value = name;

  const bioInput = document.getElementById("profileBioInput");
  if (bioInput) bioInput.value = bio;

  const emailInput = document.getElementById("profileEmailInput");
  if (emailInput) emailInput.value = email;

  const phoneInput = document.getElementById("profilePhoneInput");
  if (phoneInput) phoneInput.value = currentProfile.phone || "";

  const contactInput = document.getElementById("profileContactInput");
  if (contactInput) contactInput.value = contact;

  const ageInput = document.getElementById("profileAgeInput");
  if (ageInput) ageInput.value = currentProfile.age || 21;

  // 5. Modal DP Preview
  const dpModalPreview = document.getElementById("dpModalPreview");
  if (dpModalPreview) {
    renderAvatarInto(dpModalPreview, avatar, name);
  }
  const dpPreviewName = document.getElementById("dpPreviewName");
  if (dpPreviewName) dpPreviewName.innerText = name;

  // 6. Metrics & Stats
  const scoreEl = document.getElementById("score");
  if (scoreEl) scoreEl.innerText = currentProfile.cognitiveScore || 78;

  const bigScoreEl = document.getElementById("bigScore");
  if (bigScoreEl) bigScoreEl.innerText = currentProfile.cognitiveScore || 78;

  const scoreBar = document.getElementById("scoreBar");
  if (scoreBar) scoreBar.style.width = `${currentProfile.cognitiveScore || 78}%`;

  const ptsEl = document.getElementById("points");
  if (ptsEl) ptsEl.innerText = currentProfile.points || 120;

  const actEl = document.getElementById("activities");
  if (actEl) actEl.innerText = currentProfile.activitiesToday || 0;

  const streakEl = document.getElementById("streak");
  if (streakEl) streakEl.innerText = currentProfile.streak || 1;

  // Persist locally
  localStorage.setItem("mindmateProfile", JSON.stringify(currentProfile));
}

function renderAvatarInto(container, avatarData, userName) {
  container.innerHTML = "";
  if (avatarData && (avatarData.startsWith("data:image") || avatarData.startsWith("http"))) {
    const img = document.createElement("img");
    img.src = avatarData;
    img.alt = userName || "Profile Picture";
    img.className = "avatar-img";
    container.appendChild(img);
  } else if (avatarData && avatarData.trim() !== "") {
    // Preset emoji or icon
    container.innerText = avatarData;
  } else {
    // Default initial letter
    const initial = (userName && userName.trim().length > 0) ? userName.trim().charAt(0).toUpperCase() : "K";
    container.innerText = initial;
  }
}

async function saveProfileForm(event) {
  event.preventDefault();

  const name = document.getElementById("profileNameInput").value.trim();
  const bio = document.getElementById("profileBioInput").value.trim();
  const email = document.getElementById("profileEmailInput").value.trim();
  const phone = document.getElementById("profilePhoneInput").value.trim();
  const emergencyContact = document.getElementById("profileContactInput").value.trim();
  const age = Number(document.getElementById("profileAgeInput").value) || 21;

  if (!name || !email) {
    showToast("⚠️ Name and Email are required.");
    return;
  }

  currentProfile.name = name;
  currentProfile.bio = bio;
  currentProfile.email = email;
  currentProfile.phone = phone;
  currentProfile.emergencyContact = emergencyContact;
  currentProfile.age = age;

  // Save to backend
  await apiRequest("/profile", "PUT", currentProfile);

  // Update UI and local storage
  applyProfileToUI();
  playSuccessSound();
  showToast("👤 Profile details updated successfully!");
}

function openDpModal() {
  openModal("dpModal");
}

function handleDpUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showToast("⚠️ Please select an image file (PNG, JPG, WebP).");
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    // Compress image using canvas
    const img = new Image();
    img.onload = async function() {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const maxDim = 256;
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(img, 0, 0, width, height);

      const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.85);

      currentProfile.avatar = compressedDataUrl;
      await apiRequest("/profile/avatar", "POST", { avatar: compressedDataUrl });
      await apiRequest("/profile", "PUT", currentProfile);

      applyProfileToUI();
      playSuccessSound();
      showToast("📸 Profile picture updated successfully!");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function selectPresetAvatar(emoji) {
  currentProfile.avatar = emoji;
  await apiRequest("/profile", "PUT", { avatar: emoji });
  applyProfileToUI();
  playClickSound();
  showToast(`✨ Avatar changed to ${emoji}`);
}

function quickSelectAvatar(emoji) {
  selectPresetAvatar(emoji);
}

async function resetDp() {
  currentProfile.avatar = "";
  await apiRequest("/profile", "PUT", { avatar: "" });
  applyProfileToUI();
  playClickSound();
  showToast("↺ Profile avatar reset to default initial badge.");
}

/* =========================================================
   COGNITIVE GAMES ENGINE
========================================================= */
async function startGame(gameType) {
  playClickSound();
  activeGame.id = gameType;
  activeGame.level = 1;
  activeGame.points = 0;
  activeGame.userChoices = [];

  openModal("gameModal");
  await loadAndRenderGame();
}

async function loadAndRenderGame() {
  const content = document.getElementById("gameContent");
  if (!content) return;

  content.innerHTML = `
    <div style="text-align:center; padding: 40px 0;">
      <div class="brain" style="width:60px;height:60px;font-size:32px;margin-bottom:15px;">🧠</div>
      <p style="color:var(--muted)">Loading activity challenge from server...</p>
    </div>
  `;

  // Try fetching challenge from backend
  let challenge = await apiRequest(`/games/challenges/${activeGame.id}?level=${activeGame.level}`);

  // Fallback challenges if backend is offline
  if (!challenge) {
    challenge = getFallbackChallenge(activeGame.id, activeGame.level);
  }

  activeGame.data = challenge;

  // Update headers
  document.getElementById("gameTitle").innerText = challenge.game;
  document.getElementById("gameInstructions").innerText = challenge.instructions;
  document.getElementById("gameLevelPill").innerText = `Level ${activeGame.level}`;
  document.getElementById("gamePointsPill").innerText = `${activeGame.points} pts`;

  // Render specific game board
  if (activeGame.id === "memory") {
    renderVisualMemory(challenge);
  } else if (activeGame.id === "number") {
    renderNumberRecall(challenge);
  } else if (activeGame.id === "sequence") {
    renderPatternSequence(challenge);
  } else if (activeGame.id === "words") {
    renderWordRecall(challenge);
  } else if (activeGame.id === "objects") {
    renderObjectRecognition(challenge);
  }
}

/* 1. VISUAL MEMORY GAME */
function renderVisualMemory(challenge) {
  const content = document.getElementById("gameContent");
  const { gridSize, targetIndices, previewTimeMs } = challenge;
  const total = gridSize * gridSize;
  activeGame.userChoices = [];

  let tilesHtml = "";
  for (let i = 0; i < total; i++) {
    tilesHtml += `<button class="v-tile" id="vtile-${i}" data-index="${i}"></button>`;
  }

  content.innerHTML = `
    <div class="v-grid-wrap">
      <p id="vMemoryStatus" style="font-weight:700; color:#52dce0; margin-bottom:10px;">Memorize the glowing pattern!</p>
      <div class="v-grid" style="grid-template-columns: repeat(${gridSize}, 65px);">
        ${tilesHtml}
      </div>
    </div>
  `;

  // 1. Flash the target tiles
  setTimeout(() => {
    targetIndices.forEach(idx => {
      const tile = document.getElementById(`vtile-${idx}`);
      if (tile) tile.classList.add("flash");
    });
    playTone(440, "sine", 0.3);
  }, 300);

  // 2. Hide targets after preview time and enable player clicks
  activeGame.timer = setTimeout(() => {
    targetIndices.forEach(idx => {
      const tile = document.getElementById(`vtile-${idx}`);
      if (tile) tile.classList.remove("flash");
    });

    const status = document.getElementById("vMemoryStatus");
    if (status) status.innerText = `Tap the ${targetIndices.length} tiles you remembered!`;

    // Enable clicks
    document.querySelectorAll(".v-tile").forEach(btn => {
      btn.addEventListener("click", () => handleTileClick(btn, targetIndices));
    });
  }, previewTimeMs || 2000);
}

function handleTileClick(btn, targetIndices) {
  const idx = Number(btn.getAttribute("data-index"));
  if (activeGame.userChoices.includes(idx)) return;

  if (targetIndices.includes(idx)) {
    // Correct tile!
    activeGame.userChoices.push(idx);
    btn.classList.add("correct");
    playTone(520 + (activeGame.userChoices.length * 50), "sine", 0.12);

    if (activeGame.userChoices.length === targetIndices.length) {
      // Completed level!
      activeGame.points += 20;
      playSuccessSound();
      showToast("🎉 Perfect pattern recall! +20 points");
      setTimeout(() => {
        showGameWinCard("Visual Memory", 20);
      }, 500);
    }
  } else {
    // Wrong tile
    btn.classList.add("wrong");
    playErrorSound();
    showToast("Good try! Keep practicing.");
    setTimeout(() => {
      showGameWinCard("Visual Memory", 10, false);
    }, 600);
  }
}

/* 2. NUMBER RECALL GAME */
function renderNumberRecall(challenge) {
  const content = document.getElementById("gameContent");
  const { digits, displayTimeMs } = challenge;

  content.innerHTML = `
    <div class="num-board-wrap">
      <p id="numPrompt" style="color:var(--muted)">Memorize this sequence:</p>
      <div class="num-display-card">
        <div class="num-digits-large" id="numDisplay">${digits}</div>
        <div class="num-countdown-bar"><span id="numCountdownBar" style="width:100%"></span></div>
      </div>
      <div id="numInputArea" style="display:none;">
        <div class="num-input-wrap">
          <input type="text" id="numInput" placeholder="Enter sequence" readonly>
          <button class="primary" onclick="checkNumberAnswer('${digits}')">Submit</button>
        </div>
        <div class="numpad">
          ${[1,2,3,4,5,6,7,8,9].map(n => `<button class="num-key" onclick="appendNumKey('${n}')">${n}</button>`).join("")}
          <button class="num-key" onclick="clearNumKey()" style="color:#ff4757">C</button>
          <button class="num-key" onclick="appendNumKey('0')">0</button>
          <button class="num-key" onclick="backspaceNumKey()">⌫</button>
        </div>
      </div>
    </div>
  `;

  // Animate progress bar
  const bar = document.getElementById("numCountdownBar");
  if (bar) {
    bar.style.transition = `width ${displayTimeMs}ms linear`;
    setTimeout(() => { bar.style.width = "0%"; }, 50);
  }

  // After display time, hide number and show input
  activeGame.timer = setTimeout(() => {
    const display = document.getElementById("numDisplay");
    if (display) display.innerText = "•••••";
    const prompt = document.getElementById("numPrompt");
    if (prompt) prompt.innerText = "Enter the numbers in correct order:";
    const inputArea = document.getElementById("numInputArea");
    if (inputArea) inputArea.style.display = "block";
  }, displayTimeMs);
}

function appendNumKey(val) {
  playClickSound();
  const input = document.getElementById("numInput");
  if (input) input.value += val;
}

function clearNumKey() {
  playClickSound();
  const input = document.getElementById("numInput");
  if (input) input.value = "";
}

function backspaceNumKey() {
  playClickSound();
  const input = document.getElementById("numInput");
  if (input) input.value = input.value.slice(0, -1);
}

function checkNumberAnswer(correctDigits) {
  const input = document.getElementById("numInput");
  if (!input) return;
  const userVal = input.value.trim();

  if (userVal === correctDigits) {
    activeGame.points += 20;
    playSuccessSound();
    showToast("🎉 Brilliant memory! Exact match.");
    showGameWinCard("Number Recall", 20);
  } else {
    playErrorSound();
    showToast(`Good attempt! The correct sequence was ${correctDigits}`);
    showGameWinCard("Number Recall", 10, false);
  }
}

/* 3. PATTERN SEQUENCE GAME */
function renderPatternSequence(challenge) {
  const content = document.getElementById("gameContent");
  const { challenge: item } = challenge;

  content.innerHTML = `
    <div class="seq-board-wrap">
      <div class="seq-puzzle-card">
        <span class="eyebrow">WHAT COMES NEXT?</span>
        <div class="seq-puzzle-question">${item.question}</div>
        <div class="seq-puzzle-hint">💡 Hint: ${item.hint}</div>
      </div>
      <div class="seq-options-grid">
        ${item.options.map(opt => `
          <button class="seq-opt-btn" onclick="checkSequenceAnswer('${opt}', '${item.answer}')">
            ${opt}
          </button>
        `).join("")}
      </div>
    </div>
  `;
}

function checkSequenceAnswer(chosen, correct) {
  if (chosen === correct) {
    activeGame.points += 20;
    playSuccessSound();
    showToast("🎉 Excellent deduction! Correct logic.");
    showGameWinCard("Pattern Sequence", 20);
  } else {
    playErrorSound();
    showToast(`Nice try! Correct answer was: ${correct}`);
    showGameWinCard("Pattern Sequence", 10, false);
  }
}

/* 4. WORD RECALL GAME */
function renderWordRecall(challenge) {
  const content = document.getElementById("gameContent");
  const { words, distractors, displayTimeMs } = challenge;
  activeGame.userChoices = [];

  content.innerHTML = `
    <div class="words-board-wrap">
      <p id="wordsPrompt" style="color:var(--muted)">Remember these 5 everyday words:</p>
      <div class="words-flash-card" id="wordsFlashArea">
        ${words.map(w => `<div class="word-pill">${w}</div>`).join("")}
      </div>
      <div class="num-countdown-bar" id="wordBarWrap"><span id="wordsCountdownBar" style="width:100%"></span></div>
      <div id="wordRecallArea" style="display:none; margin-top:20px;">
        <p style="color:#52dce0; font-weight:700;">Select the words you remember:</p>
        <div class="words-grid-select" id="wordsSelectGrid"></div>
        <button class="primary" style="margin-top:15px;" onclick="finishWordRecall()">Check Recall</button>
      </div>
    </div>
  `;

  // Animate countdown bar
  const bar = document.getElementById("wordsCountdownBar");
  if (bar) {
    bar.style.transition = `width ${displayTimeMs}ms linear`;
    setTimeout(() => { bar.style.width = "0%"; }, 50);
  }

  // After countdown, hide flash cards and show selection chips
  activeGame.timer = setTimeout(() => {
    document.getElementById("wordsFlashArea").style.display = "none";
    document.getElementById("wordBarWrap").style.display = "none";
    document.getElementById("wordsPrompt").innerText = "Which words were shown?";

    // Shuffle words and distractors together
    const combined = [...words, ...distractors].sort(() => Math.random() - 0.5);
    const grid = document.getElementById("wordsSelectGrid");
    if (grid) {
      grid.innerHTML = combined.map(w => `
        <button type="button" class="word-select-btn" onclick="toggleWordChoice(this, '${w}')">${w}</button>
      `).join("");
    }
    document.getElementById("wordRecallArea").style.display = "block";
  }, displayTimeMs);
}

function toggleWordChoice(btn, word) {
  playClickSound();
  btn.classList.toggle("selected");
  if (activeGame.userChoices.includes(word)) {
    activeGame.userChoices = activeGame.userChoices.filter(x => x !== word);
  } else {
    activeGame.userChoices.push(word);
  }
}

function finishWordRecall() {
  const correctWords = activeGame.data.words;
  let correctCount = 0;
  activeGame.userChoices.forEach(w => {
    if (correctWords.includes(w)) correctCount++;
  });

  const accuracy = Math.round((correctCount / correctWords.length) * 100);
  const earned = Math.max(10, Math.round(accuracy * 0.2));
  activeGame.points += earned;

  if (accuracy >= 60) {
    playSuccessSound();
    showToast(`🎉 Great verbal recall! ${correctCount}/${correctWords.length} correct words!`);
    showGameWinCard("Word Recall", earned, true);
  } else {
    playErrorSound();
    showToast(`Completed! You recalled ${correctCount} words.`);
    showGameWinCard("Word Recall", earned, false);
  }
}

/* 5. OBJECT RECOGNITION GAME */
function renderObjectRecognition(challenge) {
  const content = document.getElementById("gameContent");
  const { puzzle } = challenge;

  content.innerHTML = `
    <div class="obj-board-wrap">
      <div class="obj-card">
        <div class="obj-icon-large">${puzzle.icon}</div>
        <p class="obj-riddle">"${puzzle.riddle}"</p>
      </div>
      <div class="obj-options-grid">
        ${puzzle.options.map(opt => `
          <button class="obj-opt-btn" onclick="checkObjectAnswer('${opt}', '${puzzle.answer}')">
            ${opt}
          </button>
        `).join("")}
      </div>
    </div>
  `;
}

function checkObjectAnswer(chosen, correct) {
  if (chosen === correct) {
    activeGame.points += 20;
    playSuccessSound();
    showToast("🎉 Spot on! Correct identification.");
    showGameWinCard("Object Recognition", 20);
  } else {
    playErrorSound();
    showToast(`Nice guess! It was ${correct}`);
    showGameWinCard("Object Recognition", 10, false);
  }
}

/* VICTORY & RESULTS SUMMARY */
async function showGameWinCard(gameTitle, ptsEarned, success = true) {
  const content = document.getElementById("gameContent");
  if (!content) return;

  // Record score to backend
  const scoreResult = await apiRequest("/games/score", "POST", {
    game: gameTitle,
    points: ptsEarned,
    level: activeGame.level,
    accuracy: success ? 100 : 70
  });

  // Update local scores
  currentProfile.points = (currentProfile.points || 0) + ptsEarned;
  currentProfile.activitiesToday = (currentProfile.activitiesToday || 0) + 1;
  currentProfile.cognitiveScore = Math.min(99, Math.round((currentProfile.cognitiveScore * 0.9) + (ptsEarned * 0.4)));

  applyProfileToUI();
  loadProgressData();

  content.innerHTML = `
    <div class="win-card">
      <div class="win-icon">${success ? "🏆" : "🌟"}</div>
      <h2>${success ? "Awesome Practice!" : "Activity Finished!"}</h2>
      <p style="color:var(--muted); font-size:14px;">You completed Level ${activeGame.level} in <b>${gameTitle}</b></p>
      <div class="win-points-badge">+${ptsEarned} Points Earned ⭐</div>
      <p style="font-size:13px; color:#aaa7d0;">Your cognitive score is now: <b>${currentProfile.cognitiveScore}</b></p>
      <div class="win-actions">
        <button class="primary" onclick="nextLevelGame()">Next Level →</button>
        <button class="ghost" onclick="closeModal('gameModal')">Finish & Return</button>
      </div>
    </div>
  `;
}

function nextLevelGame() {
  activeGame.level += 1;
  loadAndRenderGame();
}

function clearActiveGame() {
  if (activeGame.timer) clearTimeout(activeGame.timer);
  if (activeGame.countdown) clearInterval(activeGame.countdown);
  activeGame.data = null;
}

// Fallback challenges generator if backend offline
function getFallbackChallenge(gameId, level) {
  if (gameId === "memory") {
    const size = level === 1 ? 3 : 4;
    return {
      game: "Visual Memory",
      level,
      gridSize: size,
      targetIndices: level === 1 ? [0, 4, 8] : [1, 5, 8, 12],
      previewTimeMs: 2000,
      instructions: "Remember the highlighted tiles. Tap them when hidden!"
    };
  }
  if (gameId === "number") {
    return {
      game: "Number Recall",
      level,
      digits: (level === 1 ? "4829" : "39175"),
      displayTimeMs: 2600,
      instructions: "Remember this sequence, then type it in!"
    };
  }
  if (gameId === "sequence") {
    return {
      game: "Pattern Sequence",
      level,
      challenge: {
        question: "🟢 🟢 🔵 🟢 🟢 ?",
        options: ["🔵", "🟢", "🟡", "🟣"],
        answer: "🔵",
        hint: "Observe the repeating pattern of green and blue."
      },
      instructions: "Find the missing symbol in the pattern."
    };
  }
  if (gameId === "words") {
    return {
      game: "Word Recall",
      level,
      words: ["RIVER", "APPLE", "GARDEN", "SUNSHINE", "KEY"],
      distractors: ["FOREST", "BOOK", "ORANGE", "CLOUD", "DOOR"],
      displayTimeMs: 4000,
      instructions: "Memorize these everyday words!"
    };
  }
  return {
    game: "Object Recognition",
    level,
    puzzle: {
      icon: "⏰",
      riddle: "I have hands but cannot hold, I tick through time as stories unfold.",
      options: ["Alarm Clock", "Wrist Watch", "Wall Calendar", "Hourglass"],
      answer: "Alarm Clock"
    },
    instructions: "Identify the object from the riddle."
  };
}

/* =========================================================
   VOICE / SPEAKING ASSISTANT
========================================================= */
function openVoice() {
  playClickSound();
  openModal("voiceModal");
  const status = document.getElementById("voiceStatus");
  if (status) status.innerText = "Tap the microphone and speak your request.";
}

function listen() {
  if (isListening) {
    stopListening();
    return;
  }
  startListening();
}

function startListening() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast("🎙️ Speech recognition is not supported in this browser. You can type in the box below!");
    speak("Voice input is not supported in your browser, but you can type your request here.");
    return;
  }

  try {
    recognitionInstance = new SpeechRecognition();
    recognitionInstance.continuous = false;
    recognitionInstance.interimResults = false;
    recognitionInstance.lang = "en-IN"; // English (India) with Hindi-English tolerance

    const orb = document.getElementById("voiceOrb");
    const status = document.getElementById("voiceStatus");

    recognitionInstance.onstart = () => {
      isListening = true;
      if (orb) orb.classList.add("listening");
      if (status) status.innerText = "🎙️ Listening... Speak now!";
      playTone(600, "sine", 0.1);
      showToast("🎙️ Listening... Speak now");
    };

    recognitionInstance.onresult = (event) => {
      const text = event.results[0][0].transcript;
      const input = document.getElementById("voiceText");
      if (input) input.value = text;
      showToast(`You said: "${text}"`);
      executeVoiceCommand(text);
    };

    recognitionInstance.onerror = (event) => {
      console.warn("Speech recognition error:", event.error);
      if (status) status.innerText = "Tap microphone to try again or type below.";
      stopListening();
      if (event.error === "not-allowed") {
        showToast("⚠️ Microphone permission denied. Please enable mic access in your browser.");
      }
    };

    recognitionInstance.onend = () => {
      stopListening();
    };

    recognitionInstance.start();
  } catch (e) {
    console.error("SpeechRecognition start error", e);
    stopListening();
  }
}

function stopListening() {
  isListening = false;
  const orb = document.getElementById("voiceOrb");
  if (orb) orb.classList.remove("listening");
  const status = document.getElementById("voiceStatus");
  if (status) status.innerText = "Tap microphone to speak";

  if (recognitionInstance) {
    try { recognitionInstance.stop(); } catch (e) {}
  }
}

function askText() {
  const input = document.getElementById("voiceText");
  if (!input) return;
  const text = input.value.trim();
  if (!text) {
    showToast("Please type something first.");
    return;
  }
  executeVoiceCommand(text);
}

function executeVoiceCommand(command) {
  playClickSound();
  const cmd = command.toLowerCase().trim();
  let reply = "";

  if (cmd.includes("visual memory") || cmd.includes("memory game")) {
    closeModal("voiceModal");
    showPage("games");
    startGame("memory");
    reply = "Starting Visual Memory practice.";
  } else if (cmd.includes("number recall") || cmd.includes("number")) {
    closeModal("voiceModal");
    showPage("games");
    startGame("number");
    reply = "Starting Number Recall practice.";
  } else if (cmd.includes("pattern") || cmd.includes("sequence")) {
    closeModal("voiceModal");
    showPage("games");
    startGame("sequence");
    reply = "Starting Pattern Sequence practice.";
  } else if (cmd.includes("word")) {
    closeModal("voiceModal");
    showPage("games");
    startGame("words");
    reply = "Starting Word Recall practice.";
  } else if (cmd.includes("object")) {
    closeModal("voiceModal");
    showPage("games");
    startGame("objects");
    reply = "Starting Object Recognition practice.";
  } else if (cmd.includes("game") || cmd.includes("play") || cmd.includes("khel")) {
    closeModal("voiceModal");
    showPage("games");
    reply = "Opening cognitive games for you.";
  } else if (cmd.includes("score") || cmd.includes("how am i doing") || cmd.includes("progress")) {
    showPage("progress");
    reply = `Your cognitive score is ${currentProfile.cognitiveScore || 78}, with ${currentProfile.points || 120} total points!`;
  } else if (cmd.includes("profile") || cmd.includes("dp") || cmd.includes("avatar")) {
    closeModal("voiceModal");
    showPage("profile");
    reply = "Opening your profile settings.";
  } else if (cmd.includes("care") || cmd.includes("routine")) {
    closeModal("voiceModal");
    showPage("care");
    reply = "Opening your daily care plan.";
  } else if (cmd.includes("coach") || cmd.includes("recommend")) {
    closeModal("voiceModal");
    showPage("coach");
    generateCoach();
    reply = "Here is your daily personalized recommendation.";
  } else if (cmd.includes("dark") || cmd.includes("light") || cmd.includes("theme")) {
    toggleTheme();
    reply = "Toggled theme appearance.";
  } else {
    reply = "I heard you! You can explore cognitive games, check your score, or update your profile.";
  }

  showToast(`🤖 ${reply}`);
  speak(reply);
}

function speakText(text) {
  playClickSound();
  speak(text);
  executeVoiceCommand(text);
}

function speak(text) {
  const repliesToggle = document.getElementById("voiceReplies");
  if (repliesToggle && !repliesToggle.checked) return;

  if (!("speechSynthesis" in window)) return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.pitch = 1.05;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  } catch (e) {
    console.warn("SpeechSynthesis error:", e);
  }
}

/* =========================================================
   MOOD & AI COACH
========================================================= */
async function setMood(name, emoji) {
  playClickSound();
  const moodText = document.getElementById("moodText");
  if (moodText) moodText.innerText = `${emoji} ${name}`;

  const recommendation = document.getElementById("recommendation");
  if (recommendation) {
    if (name === "Happy") recommendation.innerText = "You are feeling happy! Great energy for a sequence challenge.";
    else if (name === "Calm") recommendation.innerText = "You are calm and centered. Perfect mindset for Visual Memory.";
    else if (name === "Tired") recommendation.innerText = "Take it gently today. Hydrate and try a light practice later.";
    else if (name === "Low") recommendation.innerText = "Be gentle with yourself. A short moment of calm can refresh your mind.";
    else recommendation.innerText = "Consistency is key. One mindful game can brighten your routine.";
  }

  await apiRequest("/moods", "POST", { mood: name, emoji });
  showToast(`Mood logged: ${emoji} ${name}`);
}

async function generateCoach() {
  playClickSound();
  const coachEl = document.getElementById("coachText");
  if (coachEl) coachEl.innerText = "Building your adaptive mission from recent activity…";

  const plan = await apiRequest("/coach/adaptive-plan");
  if (!plan) {
    const fallback = "Try one short Visual Memory round, take a screen break, then record one meaningful moment.";
    if (coachEl) coachEl.innerText = fallback;
    showToast("Offline plan created");
    return;
  }

  if (coachEl) coachEl.innerText = `${plan.readinessLabel}: ${plan.durationMinutes}-minute personalized routine. Focus today: ${plan.weakestSkill}.`;
  const readiness = document.getElementById("adaptiveReadiness");
  if (readiness) readiness.innerText = `${plan.readiness}%`;
  const label = document.getElementById("adaptiveLabel");
  if (label) label.innerText = plan.readinessLabel;
  const meta = document.getElementById("adaptiveMeta");
  if (meta) meta.innerText = `${plan.explanation} Target level: ${plan.targetLevel}.`;
  const missionList = document.getElementById("adaptiveMissions");
  if (missionList) missionList.innerHTML = plan.missions.map((m, i) => `
    <button class="mission-card" onclick="runAdaptiveMission('${escapeHtml(m.action)}','${escapeHtml(m.gameId || "")}')">
      <span class="mission-num">0${i+1}</span><span class="mission-icon">${m.icon}</span>
      <span><b>${escapeHtml(m.title)}</b><small>${escapeHtml(m.detail)}</small></span>
      <i>→</i>
    </button>`).join("");
  const disclaimer = document.getElementById("adaptiveDisclaimer");
  if (disclaimer) disclaimer.innerText = plan.disclaimer;
  showToast("⚡ Adaptive mission recalibrated");
}

function runAdaptiveMission(action, gameId) {
  playClickSound();
  if (action === "game") return startGame(gameId || "memory");
  if (action === "memory") return openMemory();
  showToast("🫁 Reset mission: water, slow breathing, and a short screen break.");
}


/* =========================================================
   MEMORY BOOK
========================================================= */
function openMemory() {
  playClickSound();
  openModal("memoryModal");
}

async function saveMemory() {
  const title = document.getElementById("memTitle").value.trim();
  const text = document.getElementById("memText").value.trim();

  if (!title) {
    showToast("⚠️ Please enter a title for your memory.");
    return;
  }

  const memoryData = { title, text };
  await apiRequest("/memories", "POST", memoryData);

  // Fallback to local storage
  let saved = JSON.parse(localStorage.getItem("mindmateMemories") || "[]");
  saved.unshift({ ...memoryData, _id: "mem-" + Date.now(), date: new Date() });
  localStorage.setItem("mindmateMemories", JSON.stringify(saved));

  document.getElementById("memTitle").value = "";
  document.getElementById("memText").value = "";

  closeModal("memoryModal");
  playSuccessSound();
  showToast("📖 Memory saved in your book!");
  loadMemories();
}

async function loadMemories() {
  const container = document.getElementById("memoryList");
  if (!container) return;

  let memories = await apiRequest("/memories");
  if (!memories || memories.length === 0) {
    memories = JSON.parse(localStorage.getItem("mindmateMemories") || "[]");
  }

  if (memories.length === 0) {
    memories = [
      { title: "Morning Tea in the Garden", text: "Drank warm herbal tea listening to birds chirping.", date: new Date() },
      { title: "Walk by the Park", text: "Saw blooming flowers and walked 2,000 mindful steps.", date: new Date(Date.now() - 86400000) }
    ];
  }

  container.innerHTML = memories.map(m => `
    <article class="memory-card">
      <small>${new Date(m.date || Date.now()).toLocaleDateString()}</small>
      <h3>${escapeHtml(m.title)}</h3>
      <p>${escapeHtml(m.text || "A peaceful moment recorded.")}</p>
    </article>
  `).join("");
}

/* =========================================================
   DAILY CARE & REMINDERS
========================================================= */
function addReminder() {
  playClickSound();
  openModal("reminderModal");
}

async function saveReminder() {
  const title = document.getElementById("reminderTitle").value.trim();
  const time = document.getElementById("reminderTime").value.trim() || "Anytime";

  if (!title) {
    showToast("⚠️ Please enter a reminder title.");
    return;
  }

  const reminder = { title, time, done: false };
  await apiRequest("/reminders", "POST", reminder);

  // Fallback local storage
  let saved = JSON.parse(localStorage.getItem("mindmateReminders") || "[]");
  saved.push({ ...reminder, _id: "rem-" + Date.now() });
  localStorage.setItem("mindmateReminders", JSON.stringify(saved));

  document.getElementById("reminderTitle").value = "";
  document.getElementById("reminderTime").value = "";

  closeModal("reminderModal");
  playSuccessSound();
  showToast("⏰ Routine task added!");
  loadReminders();
}

async function loadReminders() {
  const list = document.getElementById("routineList");
  if (!list) return;

  let reminders = await apiRequest("/reminders");
  if (!reminders || reminders.length === 0) {
    reminders = JSON.parse(localStorage.getItem("mindmateReminders") || "[]");
  }

  if (reminders.length === 0) {
    reminders = [
      { _id: "rem-1", title: "Morning hydration (2 glasses of water)", time: "08:30 AM", done: true },
      { _id: "rem-2", title: "10-minute mindful breathing & stretch", time: "11:00 AM", done: false },
      { _id: "rem-3", title: "Afternoon cognitive puzzle practice", time: "04:00 PM", done: false }
    ];
  }

  list.innerHTML = reminders.map(r => `
    <div class="routine ${r.done ? "done" : ""}" id="routine-${r._id}">
      <input type="checkbox" ${r.done ? "checked" : ""} onchange="toggleRoutine('${r._id}', this.checked)">
      <div>
        <b>${escapeHtml(r.title)}</b>
        <small>⏰ ${escapeHtml(r.time || "Anytime")}</small>
      </div>
    </div>
  `).join("");
}

async function toggleRoutine(id, isDone) {
  playClickSound();
  const el = document.getElementById(`routine-${id}`);
  if (el) {
    if (isDone) el.classList.add("done");
    else el.classList.remove("done");
  }

  await apiRequest(`/reminders/${id}`, "PATCH", { done: isDone });
  showToast(isDone ? "✅ Routine completed!" : "Routine unmarked");
}

/* =========================================================
   CAREGIVER NOTES
========================================================= */
function saveNote() {
  const noteInput = document.getElementById("careNote");
  if (!noteInput) return;
  const note = noteInput.value.trim();
  if (!note) return;

  const notesDiv = document.getElementById("notes");
  if (notesDiv) {
    const p = document.createElement("div");
    p.style.cssText = "background:rgba(255,255,255,0.04); padding:12px; border-radius:10px; margin-top:8px; border:1px solid var(--line); font-size:13px;";
    p.innerHTML = `<b>Today:</b> ${note}`;
    notesDiv.prepend(p);
  }

  noteInput.value = "";
  playSuccessSound();
  showToast("💬 Caregiver note recorded!");
}

/* =========================================================
   PROGRESS HISTORY
========================================================= */
async function loadProgressData() {
  const historyDiv = document.getElementById("history");
  if (!historyDiv) return;

  const data = await apiRequest("/games/progress");
  let history = data ? data.history : [];

  if (!history || history.length === 0) {
    history = [
      { game: "Visual Memory", points: 20, level: 1, date: new Date() },
      { game: "Number Recall", points: 20, level: 1, date: new Date(Date.now() - 3600000) },
      { game: "Pattern Sequence", points: 20, level: 1, date: new Date(Date.now() - 7200000) }
    ];
  }

  historyDiv.innerHTML = history.slice(0, 8).map(h => `
    <div class="history-item">
      <span>${h.game} (Lvl ${h.level || 1})</span>
      <b>+${h.points || 20} pts</b>
      <small style="color:var(--muted)">${new Date(h.date || Date.now()).toLocaleDateString()}</small>
    </div>
  `).join("");
}

/* =========================================================
   PREFERENCES & ACCESSIBILITY
========================================================= */
function initPreferences() {
  const isDark = localStorage.getItem("mindmateTheme") !== "light";
  if (!isDark) document.body.classList.add("light-mode");

  const comfort = localStorage.getItem("mindmateComfort") === "on";
  if (comfort) {
    document.body.classList.add("comfort-mode");
    const check = document.getElementById("comfortModeCheck");
    if (check) check.checked = true;
  }
}

function toggleTheme() {
  playClickSound();
  document.body.classList.toggle("light-mode");
  const isDark = !document.body.classList.contains("light-mode");
  localStorage.setItem("mindmateTheme", isDark ? "dark" : "light");
  showToast(isDark ? "🌙 Dark mode enabled" : "☀️ Light mode enabled");
}

function toggleComfort(checkbox) {
  playClickSound();
  if (checkbox.checked) {
    document.body.classList.add("comfort-mode");
    localStorage.setItem("mindmateComfort", "on");
    showToast("👓 Large text comfort mode enabled");
  } else {
    document.body.classList.remove("comfort-mode");
    localStorage.setItem("mindmateComfort", "off");
    showToast("Standard text size restored");
  }
}

function toggleMotion(checkbox) {
  playClickSound();
  if (!checkbox.checked) {
    document.body.classList.add("no-motion");
    showToast("Motion effects reduced");
  } else {
    document.body.classList.remove("no-motion");
    showToast("Motion effects enabled");
  }
}

function toggleVoiceReplies(checkbox) {
  playClickSound();
  showToast(checkbox.checked ? "🔊 Voice replies enabled" : "🔇 Voice replies muted");
}