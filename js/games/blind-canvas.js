// js/games/blind-canvas.js
import { BLIND_PROMPTS, BLIND_PHRASES } from '../../data/blind-canvas/prompts.js';

let db = null;
let blindRef = null;
let playersRef = null;
let getMyId = null;
let playSound = null;

let localTimer = null;
let lastTickSec = -1;
let disconnectPhase = null;

// Local Canvas State
let canvas = null;
let ctx = null;
let isDrawing = false;
let currentColor = "#1D1B16";
let currentSize = 4;
let strokes = [];
let currentStroke = null;
let canvasInitialized = false;
let lastTurnKey = "";

let bState = {
  players: {},
  settings: { roundTime: 90 },
  phase: "lobby", // lobby | drawing | voting | game_over
  describerOrder: [],
  turnIndex: 0,
  currentDescriberId: null,
  currentPromptId: null,
  usedPrompts: [],
  drawings: {},
  winnerId: null,
  roundEndTime: 0
};

function triggerSound(type) {
  if (typeof playSound === "function") {
    playSound(type);
  }
}

export function initBlindGame(deps) {
  db = deps.db;
  getMyId = deps.getMyId;
  playSound = deps.playSound;
  blindRef = db.ref("blind_game");
  playersRef = db.ref("blind_game/players");

  blindRef.on("value", (snap) => {
    const val = snap.val();
    if (!val) {
      blindRef.set({
        settings: { roundTime: 90 },
        phase: "lobby",
        turnIndex: 0
      });
      return;
    }

    bState = {
      players: val.players || {},
      settings: val.settings || { roundTime: 90 },
      phase: val.phase || "lobby",
      describerOrder: val.describerOrder || [],
      turnIndex: val.turnIndex || 0,
      currentDescriberId: val.currentDescriberId || null,
      currentPromptId: val.currentPromptId || null,
      usedPrompts: val.usedPrompts || [],
      drawings: val.drawings || {},
      winnerId: val.winnerId || null,
      roundEndTime: val.roundEndTime || 0
    };

    const myId = getMyId();
    const me = bState.players[myId];
    if (me && me.active === false) {
      playersRef.child(myId).update({ active: true });
      setBlindDisconnect(bState.phase);
    } else if (me && disconnectPhase !== bState.phase) {
      setBlindDisconnect(bState.phase);
    }

    // Yeni tur başladıysa tuvali temizle
    const turnKey = `${bState.turnIndex}_${bState.currentPromptId}`;
    if (bState.phase === "drawing" && turnKey !== lastTurnKey) {
      lastTurnKey = turnKey;
      strokes = [];
      redrawCanvas();
    }

    // Süre bitip voting'e geçildiyse ve henüz çizimimi göndermediysem otomatik gönder
    if (bState.phase === "voting" && me && myId !== bState.currentDescriberId && !bState.drawings[myId]) {
      submitBlindDrawing(true);
    }

    syncBlindTimer();
    renderBlind();
  });
}

function setBlindDisconnect(phase) {
  const myId = getMyId();
  const me = bState.players[myId];
  if (!me) return;
  disconnectPhase = phase;
  const myRef = playersRef.child(myId);
  myRef.onDisconnect().cancel().then(() => {
    if (phase === "lobby") myRef.onDisconnect().remove();
    else myRef.onDisconnect().update({ active: false });
  });
}

function getPlayers() {
  const obj = bState.players || {};
  return Object.keys(obj)
    .map(id => ({ id, ...obj[id] }))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}

function getHostId() {
  const active = getPlayers().filter(p => p.active !== false);
  return active.length > 0 ? active[0].id : null;
}

function amIHost() {
  const host = getHostId();
  return !host || host === getMyId();
}

function pickPrompt() {
  const used = new Set(bState.usedPrompts || []);
  let pool = BLIND_PROMPTS.filter(p => !used.has(p.id));
  let resetUsed = false;
  if (pool.length === 0) {
    pool = [...BLIND_PROMPTS];
    resetUsed = true;
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const nextUsed = resetUsed ? [chosen.id] : [...used, chosen.id];
  return { chosen, nextUsed };
}

function syncBlindTimer() {
  clearInterval(localTimer);
  if (bState.phase !== "drawing") return;

  const tick = () => {
    const left = Math.max(0, Math.ceil((bState.roundEndTime - Date.now()) / 1000));
    const el = document.getElementById("blindTimer");
    const bar = document.getElementById("blindProgressBar");
    if (el) el.innerText = left;
    if (bar) {
      const pct = Math.max(0, (left / bState.settings.roundTime) * 100);
      bar.style.width = pct + "%";
      bar.className = "h-full transition-all duration-200 " + (left <= 10 ? "bg-crimson" : "bg-teal-pop");
    }
    if (left > 0 && left <= 5 && left !== lastTickSec) {
      lastTickSec = left;
      triggerSound("tick");
    }
    if (left <= 0 && amIHost() && bState.phase === "drawing") {
      clearInterval(localTimer);
      openBlindGallery();
    }
  };

  tick();
  localTimer = setInterval(tick, 250);
}

// --- CANVAS ENGINE ---
function ensureCanvasSetup() {
  if (canvasInitialized) return;
  canvas = document.getElementById("blindDrawCanvas");
  if (!canvas) return;
  ctx = canvas.getContext("2d");
  canvasInitialized = true;

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (bState.phase !== "drawing" || bState.drawings[getMyId()]) return;
    canvas.setPointerCapture(e.pointerId);
    isDrawing = true;
    const pt = getPos(e);
    currentStroke = { color: currentColor, size: currentSize, points: [pt] };
    strokes.push(currentStroke);
    redrawCanvas();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!isDrawing || !currentStroke) return;
    currentStroke.points.push(getPos(e));
    redrawCanvas();
  });

  const stopDraw = () => {
    isDrawing = false;
    currentStroke = null;
  };
  canvas.addEventListener("pointerup", stopDraw);
  canvas.addEventListener("pointercancel", stopDraw);

  redrawCanvas();
}

function redrawCanvas() {
  if (!ctx || !canvas) return;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  strokes.forEach(s => {
    if (s.points.length === 0) return;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, s.size / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
  });
}

export function setBlindColor(hex) {
  currentColor = hex;
  document.querySelectorAll(".blind-color-btn").forEach(btn => {
    btn.classList.toggle("ring-2", btn.dataset.color === hex);
    btn.classList.toggle("ring-ink", btn.dataset.color === hex);
    btn.classList.toggle("scale-110", btn.dataset.color === hex);
  });
}

export function setBlindBrush(size) {
  currentSize = size;
  document.querySelectorAll(".blind-size-btn").forEach(btn => {
    const active = parseInt(btn.dataset.size, 10) === size;
    btn.className = "blind-size-btn px-2.5 py-1 rounded-full text-xs font-bold border-2 transition " +
      (active ? "bg-ink text-white border-ink" : "bg-white text-ink border-ink/20 hover:bg-cream-mid");
  });
}

export function undoBlindStroke() {
  if (bState.drawings[getMyId()]) return;
  strokes.pop();
  redrawCanvas();
}

export function clearBlindCanvas() {
  if (bState.drawings[getMyId()]) return;
  strokes = [];
  redrawCanvas();
}

// --- GAME ACTIONS ---
export function joinBlindLobby() {
  const input = document.getElementById("blindNameInput");
  const hint = document.getElementById("blindNameHint");
  const name = input.value.trim();
  if (!name) {
    input.classList.add("border-crimson", "bg-crimson-soft/40");
    hint.innerText = "Please enter your name first.";
    hint.classList.add("text-crimson", "font-bold");
    input.focus();
    return;
  }
  input.classList.remove("border-crimson", "bg-crimson-soft/40");
  hint.innerText = "Ready to describe and draw!";
  hint.classList.remove("text-crimson", "font-bold");

  const myId = getMyId();
  const existing = bState.players[myId];
  disconnectPhase = null;
  playersRef.child(myId).set({
    name,
    score: existing?.score || 0,
    active: true,
    joinedAt: existing?.joinedAt || Date.now()
  }).then(() => setBlindDisconnect(bState.phase));
}

export function kickBlindPlayer(id) {
  if (!amIHost() || id === getMyId()) return;
  playersRef.child(id).remove();
}

export function setBlindSetting(key, val) {
  if (!amIHost()) return;
  db.ref("blind_game/settings/" + key).set(val);
}

export function startBlindGame() {
  if (!amIHost()) return;
  const active = getPlayers().filter(p => p.active !== false);
  if (active.length < 2) {
    alert("Need at least 2 players to start Blind Canvas!");
    return;
  }
  const order = active.map(p => p.id);
  const updates = {};
  active.forEach(p => { updates[p.id + "/score"] = 0; });
  playersRef.update(updates).then(() => startBlindTurn(order, 0));
}

function startBlindTurn(order, turnIdx) {
  const describerId = order[turnIdx];
  const { chosen, nextUsed } = pickPrompt();
  lastTickSec = -1;

  blindRef.update({
    phase: "drawing",
    describerOrder: order,
    turnIndex: turnIdx,
    currentDescriberId: describerId,
    currentPromptId: chosen.id,
    usedPrompts: nextUsed,
    drawings: {},
    winnerId: null,
    roundEndTime: Date.now() + (bState.settings.roundTime * 1000)
  });
}

export function submitBlindDrawing(silent = false) {
  const myId = getMyId();
  if (!canvas) ensureCanvasSetup();
  if (!canvas) return;
  const dataUrl = canvas.toDataURL("image/png");
  if (!silent) triggerSound("correct");

  db.ref("blind_game/drawings/" + myId).set(dataUrl).then(() => {
    const activeDrawers = getPlayers().filter(p => p.active !== false && p.id !== bState.currentDescriberId);
    const updated = { ...bState.drawings, [myId]: dataUrl };
    if (bState.phase === "drawing" && activeDrawers.every(d => updated[d.id])) {
      blindRef.update({ phase: "voting" });
    }
  });
}

export function openBlindGallery() {
  if (!amIHost()) return;
  triggerSound("end");
  blindRef.update({ phase: "voting" });
}

export function pickBlindWinner(drawerId) {
  const myId = getMyId();
  if (myId !== bState.currentDescriberId && !amIHost()) return;
  if (bState.winnerId) return;

  triggerSound("correct");
  const winner = bState.players[drawerId];
  const newScore = (winner?.score || 0) + 1;

  playersRef.child(drawerId).update({ score: newScore }).then(() => {
    blindRef.update({ winnerId: drawerId });
  });
}

export function nextBlindTurn() {
  if (!amIHost()) return;
  const nextIdx = bState.turnIndex + 1;
  if (nextIdx >= bState.describerOrder.length) {
    blindRef.update({ phase: "game_over" });
    return;
  }
  startBlindTurn(bState.describerOrder, nextIdx);
}

export function resetBlindLobby() {
  if (!amIHost()) return;
  const updates = {};
  getPlayers().forEach(p => {
    if (p.active === false) updates["players/" + p.id] = null;
    else updates["players/" + p.id + "/score"] = 0;
  });
  Object.assign(updates, {
    phase: "lobby",
    turnIndex: 0,
    currentDescriberId: null,
    currentPromptId: null,
    drawings: {},
    winnerId: null
  });
  blindRef.update(updates);
}

// --- RENDER ---
export function renderBlind() {
  const root = document.getElementById("blindApp");
  if (!root || root.classList.contains("hidden")) return;

  ensureCanvasSetup();

  const myId = getMyId();
  const isHost = amIHost();
  const hostId = getHostId();
  const players = getPlayers();
  const inLobby = bState.phase === "lobby";

  document.getElementById("blindLobbyView").classList.toggle("hidden", !inLobby);
  document.getElementById("blindStageView").classList.toggle("hidden", inLobby);

  if (inLobby) {
    document.getElementById("blindBadgeTime").innerText = bState.settings.roundTime + "s";
    document.querySelectorAll(".blind-opt-time").forEach(btn => {
      const act = parseInt(btn.dataset.val, 10) === bState.settings.roundTime;
      btn.className = "blind-opt-time rounded-full py-1.5 text-xs font-bold border-2 transition " +
        (act ? "bg-crimson text-white border-ink" : "bg-cream-mid text-ink border-ink/15 hover:bg-cream-low");
      btn.disabled = !isHost;
    });

    const listEl = document.getElementById("blindPlayerList");
    if (players.length === 0) {
      listEl.innerHTML = `<li class="rounded-xl border-2 border-dashed border-ink/20 py-4 text-center text-sm font-semibold text-ink-muted">No artists in the studio yet...</li>`;
    } else {
      listEl.innerHTML = players.map(p => `
        <li class="flex items-center justify-between gap-2 rounded-xl bg-cream-low px-3.5 py-2.5 border border-ink/10">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-full bg-teal-pop text-white flex items-center justify-center font-headline text-xs font-bold">
              ${p.name.slice(0, 2).toUpperCase()}
            </div>
            <span class="font-bold text-sm">${p.name}${p.id === myId ? " (You)" : ""}</span>
          </div>
          <div class="flex items-center gap-2">
            ${p.id === hostId ? `<span class="rounded-full bg-amber-pop text-ink px-2.5 py-0.5 text-[11px] font-bold">Host</span>` : ""}
            ${isHost && p.id !== myId ? `<button onclick="kickBlindPlayer('${p.id}')" class="text-xs font-bold text-ink-muted hover:text-crimson">✕</button>` : ""}
          </div>
        </li>
      `).join("");
    }

    document.getElementById("blindStartBtn").classList.toggle("hidden", !isHost);
    document.getElementById("blindWaitHostMsg").classList.toggle("hidden", isHost);
    return;
  }

  // --- STAGE VIEW ---
  const describer = bState.players[bState.currentDescriberId];
  const isDescriber = myId === bState.currentDescriberId;
  const prompt = BLIND_PROMPTS.find(p => p.id === bState.currentPromptId) || BLIND_PROMPTS[0];

  document.getElementById("blindTurnCounter").innerText = `Turn ${bState.turnIndex + 1} / ${bState.describerOrder.length}`;
  document.getElementById("blindDescriberHeadline").innerText = describer ? (isDescriber ? `YOU (${describer.name})` : describer.name) : "-";

  const describerBox = document.getElementById("blindDescriberBox");
  const drawerBox = document.getElementById("blindDrawerBox");
  const galleryBox = document.getElementById("blindGalleryBox");

  describerBox.classList.add("hidden");
  drawerBox.classList.add("hidden");
  galleryBox.classList.add("hidden");

  if (bState.phase === "drawing") {
    const activeDrawers = players.filter(p => p.active !== false && p.id !== bState.currentDescriberId);
    const submittedCount = activeDrawers.filter(d => bState.drawings[d.id]).length;

    if (isDescriber) {
      describerBox.classList.remove("hidden");
      document.getElementById("blindSubmitStatus").innerText = `${submittedCount} / ${activeDrawers.length} submitted`;
      document.getElementById("blindTargetSvg").innerHTML = prompt.svg;
      document.getElementById("blindForbiddenWords").innerHTML = (prompt.forbidden || [])
        .map(w => `<span class="px-2.5 py-0.5 rounded-full bg-crimson-soft text-crimson text-xs font-bold uppercase">${w}</span>`).join("");
      document.getElementById("blindPhrasesList").innerHTML = BLIND_PHRASES
        .map(ph => `<li class="px-3 py-1.5 rounded-lg bg-cream-low border border-ink/10 text-xs font-semibold">"${ph}"</li>`).join("");
    } else {
      drawerBox.classList.remove("hidden");
      const alreadySubmitted = !!bState.drawings[myId];
      const submitBtn = document.getElementById("blindSubmitBtn");
      submitBtn.disabled = alreadySubmitted;
      submitBtn.innerText = alreadySubmitted ? "Drawing Submitted ✓ (Waiting...)" : "Submit Drawing";
    }
  } else if (bState.phase === "voting" || bState.phase === "game_over") {
    galleryBox.classList.remove("hidden");
    const isOver = bState.phase === "game_over";
    document.getElementById("blindGalleryTitle").innerText = isOver
      ? "Final Standings — Game Over!"
      : (bState.winnerId ? "Round Winner Selected!" : "Gallery Reveal — Pick the Closest Drawing!");

    document.getElementById("blindRevealOriginal").innerHTML = prompt.svg;
    document.getElementById("blindRevealTitle").innerText = prompt.title;

    const canPick = (isDescriber || isHost) && !bState.winnerId && !isOver;
    const drawers = players.filter(p => p.id !== bState.currentDescriberId);

    document.getElementById("blindGalleryGrid").innerHTML = drawers.map(d => {
      const imgData = bState.drawings[d.id];
      const isWinner = bState.winnerId === d.id;
      return `
        <div class="rounded-2xl bg-cream-low border-2 ${isWinner ? "border-teal-pop ring-4 ring-teal-soft" : "border-ink/15"} p-3 flex flex-col items-center gap-2">
          <div class="w-full aspect-square bg-white rounded-xl border-2 border-ink/20 overflow-hidden flex items-center justify-center">
            ${imgData ? `<img src="${imgData}" alt="${d.name}" class="w-full h-full object-contain" />` : `<span class="text-xs font-bold text-ink-muted">No drawing</span>`}
          </div>
          <div class="w-full flex items-center justify-between gap-2">
            <span class="font-bold text-sm truncate">${d.name}</span>
            ${isWinner ? `<span class="px-2.5 py-0.5 rounded-full bg-teal-pop text-white text-xs font-bold">+1 PT ★</span>` : ""}
          </div>
          ${canPick && imgData ? `
            <button type="button" onclick="pickBlindWinner('${d.id}')"
              class="w-full rounded-full bg-amber-pop hover:bg-crimson hover:text-white text-ink py-1.5 text-xs font-bold border-2 border-ink transition">
              Pick as Best Match
            </button>
          ` : ""}
        </div>
      `;
    }).join("");

    const nextBtn = document.getElementById("blindNextTurnBtn");
    nextBtn.classList.toggle("hidden", !isHost);
    nextBtn.innerText = isOver ? "Back to Lobby" : "Next Describer →";
  }

  document.getElementById("blindEndEarlyBtn").classList.toggle("hidden", !(isHost && bState.phase === "drawing"));
  document.getElementById("blindResetBtn").classList.toggle("hidden", !isHost);

  // Leaderboard
  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));
  document.getElementById("blindLeaderboard").innerHTML = sorted.map((p, idx) => `
    <li class="flex items-center justify-between px-3.5 py-2 rounded-xl border ${p.id === bState.currentDescriberId ? "bg-amber-pop/25 border-amber-pop font-bold" : "bg-cream-low border-ink/10"}">
      <div class="flex items-center gap-2">
        <span class="font-mono text-xs font-bold text-ink-muted">#${idx + 1}</span>
        <span class="text-sm font-semibold">${p.name}${p.id === myId ? " (You)" : ""}</span>
        ${p.id === bState.currentDescriberId ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-crimson text-white">Describing</span>` : ""}
      </div>
      <span class="font-mono text-xs font-bold text-teal-pop">${p.score || 0} pts</span>
    </li>
  `).join("");
}