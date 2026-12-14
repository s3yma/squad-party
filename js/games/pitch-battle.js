// js/games/pitch-battle.js
import { PITCH_PRODUCTS } from '../../data/pitch/products.js';
import { INVESTOR_PERSONAS } from '../../data/pitch/personas.js';
import { PITCH_PHRASES } from '../../data/pitch/phrases.js';

let db = null;
let pitchRef = null;
let playersRef = null;
let getMyId = null;
let playSound = null;

let localTimer = null;
let lastTickSec = -1;
let disconnectPhase = null;

let pState = {
  players: {},
  settings: { roundTime: 90, startBudget: 300 },
  phase: "lobby",
  pitcherOrder: [],
  turnIndex: 0,
  currentPitcherId: null,
  currentProduct: null,
  usedProducts: [],
  personas: {},
  checkedItems: {},
  bonusBids: {},
  locked: {},
  roundEndTime: 0,
  lastRoundSummary: []
};

export function initPitchGame(deps) {
  db = deps.db;
  getMyId = deps.getMyId;
  playSound = deps.playSound;
  pitchRef = db.ref("pitch_game");
  playersRef = db.ref("pitch_game/players");

  pitchRef.on("value", (snap) => {
    const val = snap.val();
    if (!val) {
      pitchRef.set({
        settings: { roundTime: 90, startBudget: 300 },
        phase: "lobby",
        turnIndex: 0
      });
      return;
    }

    pState = {
      players: val.players || {},
      settings: val.settings || { roundTime: 90, startBudget: 300 },
      phase: val.phase || "lobby",
      pitcherOrder: val.pitcherOrder || [],
      turnIndex: val.turnIndex || 0,
      currentPitcherId: val.currentPitcherId || null,
      currentProduct: val.currentProduct || null,
      usedProducts: val.usedProducts || [],
      personas: val.personas || {},
      checkedItems: val.checkedItems || {},
      bonusBids: val.bonusBids || {},
      locked: val.locked || {},
      roundEndTime: val.roundEndTime || 0,
      lastRoundSummary: val.lastRoundSummary || []
    };

    const myId = getMyId();
    const me = pState.players[myId];
    if (me && me.active === false) {
      playersRef.child(myId).update({ active: true });
      setPitchDisconnect(pState.phase);
    } else if (me && disconnectPhase !== pState.phase) {
      setPitchDisconnect(pState.phase);
    }

    syncPitchTimer();
    renderPitch();
  });
}

function setPitchDisconnect(phase) {
  const myId = getMyId();
  const me = pState.players[myId];
  if (!me) return;
  disconnectPhase = phase;
  const myRef = playersRef.child(myId);
  myRef.onDisconnect().cancel().then(() => {
    if (phase === "lobby") myRef.onDisconnect().remove();
    else myRef.onDisconnect().update({ active: false });
  });
}

function getPlayers() {
  const obj = pState.players || {};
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

function pickProduct() {
  const used = new Set(pState.usedProducts || []);
  let pool = PITCH_PRODUCTS.filter(p => !used.has(p.name));
  let resetUsed = false;
  if (pool.length === 0) {
    pool = [...PITCH_PRODUCTS];
    resetUsed = true;
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const nextUsed = resetUsed ? [chosen.name] : [...used, chosen.name];
  return { chosen, nextUsed };
}

function assignPersonas(investorIds) {
  const shuffled = [...INVESTOR_PERSONAS].sort(() => Math.random() - 0.5);
  const map = {};
  investorIds.forEach((id, idx) => {
    const base = shuffled[idx % shuffled.length];
    const pickedChecklist = [...base.checklist]
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((item, i) => ({ ...item, id: `c${i + 1}` }));
    map[id] = { ...base, checklist: pickedChecklist };
  });
  return map;
}

function calculateInvestorTotal(playerId) {
  const persona = pState.personas[playerId];
  const checks = pState.checkedItems[playerId] || {};
  const bonus = parseInt(pState.bonusBids[playerId] || 0, 10);
  let checkTotal = 0;
  if (persona && Array.isArray(persona.checklist)) {
    persona.checklist.forEach(item => {
      if (checks[item.id]) checkTotal += item.value;
    });
  }
  const me = pState.players[playerId];
  const maxCash = me ? (me.budget || 0) : 0;
  return Math.min(maxCash, checkTotal + bonus);
}

function syncPitchTimer() {
  clearInterval(localTimer);
  if (pState.phase !== "pitching") return;

  const tick = () => {
    const left = Math.max(0, Math.ceil((pState.roundEndTime - Date.now()) / 1000));
    const el = document.getElementById("pitchTimer");
    const bar = document.getElementById("pitchProgressBar");
    if (el) el.innerText = left;
    if (bar) {
      const pct = Math.max(0, (left / pState.settings.roundTime) * 100);
      bar.style.width = pct + "%";
      bar.className = "h-full transition-all duration-200 " + (left <= 10 ? "bg-crimson" : "bg-teal-pop");
    }

    if (left > 0 && left <= 5 && left !== lastTickSec) {
      lastTickSec = left;
      if (typeof playSound === "function") playSound("tick");
    }
    if (left <= 0 && amIHost() && pState.phase === "pitching") {
      clearInterval(localTimer);
      openInvestingPhase();
    }
  };

  tick();
  localTimer = setInterval(tick, 250);
}

// --- USER ACTIONS ---
export function joinPitchLobby() {
  const input = document.getElementById("pitchNameInput");
  const hint = document.getElementById("pitchNameHint");
  const name = input.value.trim();
  if (!name) {
    input.classList.add("border-crimson", "bg-crimson-soft/40");
    hint.innerText = "Please enter your name first.";
    hint.classList.add("text-crimson", "font-bold");
    input.focus();
    return;
  }
  input.classList.remove("border-crimson", "bg-crimson-soft/40");
  hint.innerText = "Ready to pitch and invest!";
  hint.classList.remove("text-crimson", "font-bold");

  const myId = getMyId();
  const existing = pState.players[myId];
  disconnectPhase = null;
  playersRef.child(myId).set({
    name,
    budget: pState.settings.startBudget,
    earned: 0,
    active: true,
    joinedAt: existing?.joinedAt || Date.now()
  }).then(() => setPitchDisconnect(pState.phase));
}

export function kickPitchPlayer(id) {
  if (!amIHost() || id === getMyId()) return;
  playersRef.child(id).remove();
}

export function setPitchSetting(key, val) {
  if (!amIHost()) return;
  db.ref("pitch_game/settings/" + key).set(val);
  if (key === "startBudget") {
    const updates = {};
    getPlayers().forEach(p => { updates[p.id + "/budget"] = val; });
    playersRef.update(updates);
  }
}

export function startPitchGame() {
  if (!amIHost()) return;
  const active = getPlayers().filter(p => p.active !== false);
  if (active.length < 2) {
    alert("Need at least 2 players to start Pitch Battle!");
    return;
  }

  const order = active.map(p => p.id);
  const playerUpdates = {};
  active.forEach(p => {
    playerUpdates[p.id + "/budget"] = pState.settings.startBudget;
    playerUpdates[p.id + "/earned"] = 0;
  });

  playersRef.update(playerUpdates).then(() => {
    startTurn(order, 0);
  });
}

function startTurn(order, turnIdx) {
  const pitcherId = order[turnIdx];
  const activeInvestors = getPlayers()
    .filter(p => p.active !== false && p.id !== pitcherId)
    .map(p => p.id);

  const { chosen, nextUsed } = pickProduct();
  const personas = assignPersonas(activeInvestors);
  const checkedItems = {};
  const bonusBids = {};
  activeInvestors.forEach(id => {
    checkedItems[id] = { c1: false, c2: false, c3: false };
    bonusBids[id] = 0;
  });
  lastTickSec = -1;

  pitchRef.update({
    phase: "pitching",
    pitcherOrder: order,
    turnIndex: turnIdx,
    currentPitcherId: pitcherId,
    currentProduct: chosen,
    usedProducts: nextUsed,
    personas,
    checkedItems,
    bonusBids,
    locked: {},
    roundEndTime: Date.now() + (pState.settings.roundTime * 1000),
    lastRoundSummary: []
  });
}

export function openInvestingPhase() {
  if (!amIHost()) return;
  if (typeof playSound === "function") playSound("end");
  pitchRef.update({ phase: "investing" });
}

export function togglePitchChecklist(checkId) {
  const myId = getMyId();
  if (pState.locked[myId]) return;
  const currentVal = !!(pState.checkedItems[myId] && pState.checkedItems[myId][checkId]);
  if (typeof playSound === "function") playSound("pass");
  db.ref(`pitch_game/checkedItems/${myId}/${checkId}`).set(!currentVal);
}

export function setPitchBonus(val) {
  const myId = getMyId();
  if (pState.locked[myId]) return;
  const num = parseInt(val, 10) || 0;
  db.ref(`pitch_game/bonusBids/${myId}`).set(num);
}

export function lockMyInvestment() {
  const myId = getMyId();
  if (typeof playSound === "function") playSound("correct");
  db.ref("pitch_game/locked/" + myId).set(true).then(() => {
    const activeInvestors = getPlayers().filter(p => p.active !== false && p.id !== pState.currentPitcherId);
    const updatedLocked = { ...pState.locked, [myId]: true };
    const allLocked = activeInvestors.every(inv => updatedLocked[inv.id]);
    if (allLocked) {
      finalizePitchRound();
    }
  });
}

export function forceCloseInvestments() {
  if (!amIHost()) return;
  finalizePitchRound();
}

function finalizePitchRound() {
  const pitcherId = pState.currentPitcherId;
  const pitcher = pState.players[pitcherId];
  if (!pitcher) return;

  const investors = getPlayers().filter(p => p.id !== pitcherId);
  let totalRaised = 0;
  const summary = [];
  const playerUpdates = {};

  investors.forEach(inv => {
    const actualSpent = calculateInvestorTotal(inv.id);
    totalRaised += actualSpent;
    playerUpdates[inv.id + "/budget"] = Math.max(0, (inv.budget || 0) - actualSpent);
    summary.push({
      name: inv.name,
      personaId: pState.personas[inv.id]?.id || "",
      persona: pState.personas[inv.id]?.title || "Investor",
      amount: actualSpent
    });
  });

  playerUpdates[pitcherId + "/earned"] = (pitcher.earned || 0) + totalRaised;
  const isLastTurn = pState.turnIndex + 1 >= (pState.pitcherOrder || []).length;

  playersRef.update(playerUpdates).then(() => {
    pitchRef.update({
      phase: isLastTurn ? "game_over" : "round_over",
      lastRoundSummary: summary
    });
  });
}

export function nextPitchTurn() {
  if (!amIHost()) return;
  const nextIdx = pState.turnIndex + 1;
  if (nextIdx >= pState.pitcherOrder.length) {
    resetPitchLobby();
    return;
  }
  startTurn(pState.pitcherOrder, nextIdx);
}

export function resetPitchLobby() {
  if (!amIHost()) return;
  const updates = {};
  getPlayers().forEach(p => {
    if (p.active === false) updates["players/" + p.id] = null;
    else {
      updates["players/" + p.id + "/budget"] = pState.settings.startBudget;
      updates["players/" + p.id + "/earned"] = 0;
    }
  });
  Object.assign(updates, {
    phase: "lobby",
    turnIndex: 0,
    currentPitcherId: null,
    currentProduct: null,
    personas: {},
    checkedItems: {},
    bonusBids: {},
    locked: {},
    lastRoundSummary: []
  });
  pitchRef.update(updates);
}

// --- RENDER ---
export function renderPitch() {
  const root = document.getElementById("pitchApp");
  if (!root || root.classList.contains("hidden")) return;

  const myId = getMyId();
  const isHost = amIHost();
  const hostId = getHostId();
  const players = getPlayers();
  const inLobby = pState.phase === "lobby";

  document.getElementById("pitchLobbyView").classList.toggle("hidden", !inLobby);
  document.getElementById("pitchStageView").classList.toggle("hidden", inLobby);

  if (inLobby) {
    document.getElementById("pitchBadgeTime").innerText = pState.settings.roundTime + "s" + (pState.settings.roundTime === 90 ? " · Default" : "");
    document.getElementById("pitchBadgeBudget").innerText = "$" + pState.settings.startBudget;

    document.querySelectorAll(".pitch-opt-time").forEach(btn => {
      const act = parseInt(btn.dataset.val, 10) === pState.settings.roundTime;
      btn.className = "pitch-opt-time rounded-full py-2 text-xs font-bold border-2 transition " +
        (act ? "bg-crimson text-white border-ink" : "bg-cream-low text-ink border-ink/15 hover:bg-cream-mid");
      btn.disabled = !isHost;
    });

    document.querySelectorAll(".pitch-opt-budget").forEach(btn => {
      const act = parseInt(btn.dataset.val, 10) === pState.settings.startBudget;
      btn.className = "pitch-opt-budget rounded-full py-2 text-xs font-bold border-2 transition " +
        (act ? "bg-teal-pop text-white border-ink" : "bg-cream-low text-ink border-ink/15 hover:bg-cream-mid");
      btn.disabled = !isHost;
    });

    const countBadge = document.getElementById("pitchPlayerCountBadge");
    if (countBadge) countBadge.innerText = `${players.length} joined`;

    const summaryEl = document.getElementById("pitchLobbySummary");
    if (summaryEl) summaryEl.innerText = `${players.length} ${players.length === 1 ? "player" : "players"} · ${pState.settings.roundTime}s · $${pState.settings.startBudget} budget`;

    const listEl = document.getElementById("pitchPlayerList");
    if (players.length === 0) {
      listEl.innerHTML = `<li class="rounded-xl border-2 border-dashed border-ink/20 py-5 text-center text-sm font-semibold text-ink-muted">No investors or founders at the table yet...</li>`;
    } else {
      listEl.innerHTML = players.map(p => `
        <li class="flex items-center justify-between gap-2 rounded-xl bg-cream-low px-3 py-2 border border-ink/10">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-full flex items-center justify-center font-headline text-xs font-bold shrink-0 ${p.id === hostId ? "bg-crimson text-white" : "bg-teal-pop text-white"}">
              ${p.name.slice(0, 2).toUpperCase()}
            </div>
            <span class="font-bold text-sm truncate">${p.name}${p.id === myId ? " (You)" : ""}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="font-mono text-xs font-bold text-teal-pop">$${p.budget}</span>
            ${p.id === hostId ? `<span class="rounded-full bg-amber-pop text-ink px-2.5 py-0.5 text-[11px] font-bold">Host</span>` : ""}
            ${isHost && p.id !== myId ? `<button onclick="kickPitchPlayer('${p.id}')" class="text-xs font-bold text-ink-muted hover:text-crimson px-1">✕</button>` : ""}
          </div>
        </li>
      `).join("");
    }

    document.getElementById("pitchStartBtn").classList.toggle("hidden", !isHost);
    document.getElementById("pitchWaitHostMsg").classList.toggle("hidden", isHost);
    return;
  }

  // --- STAGE VIEW ---
  const pitcher = pState.players[pState.currentPitcherId];
  const isPitcher = myId === pState.currentPitcherId;
  const me = pState.players[myId];
  const pitcherDisplayName = pitcher ? (isPitcher ? `YOU (${pitcher.name})` : pitcher.name) : "-";

  const topRowEl = document.getElementById("pitchTopRow");
  if (topRowEl) {
    topRowEl.classList.toggle("hidden", pState.phase === "round_over" || pState.phase === "game_over");
  }

  document.getElementById("pitchTurnCounter").innerText = `TURN ${pState.turnIndex + 1} / ${pState.pitcherOrder.length}`;
  const phaseLabel = document.getElementById("pitchPhaseLabel");
  if (phaseLabel) {
    phaseLabel.innerText =
      pState.phase === "pitching" ? "Live Pitch" :
      pState.phase === "investing" ? "Locking Offers" :
      pState.phase === "game_over" ? "Game Over" : "Round Results";
  }
  document.getElementById("pitcherHeadline").innerText = pitcherDisplayName;

  if (pState.currentProduct) {
    document.getElementById("pitchProductName").innerText = pState.currentProduct.name;
    document.getElementById("pitchProductHook").innerText = `"${pState.currentProduct.hook}"`;

    const prodImg = document.getElementById("pitchProductImg");
    if (prodImg && pState.currentProduct.id) {
      prodImg.src = `assets/pitch/products/${pState.currentProduct.id}.jpg`;
      prodImg.alt = pState.currentProduct.name;
    }
  }

  const pitcherBox = document.getElementById("pitcherRoleBox");
  const investorBox = document.getElementById("investorRoleBox");
  const roundOverView = document.getElementById("pitchRoundOverView");
  const gameOverView = document.getElementById("pitchGameOverView");

  if (pitcherBox) pitcherBox.classList.add("hidden");
  if (investorBox) investorBox.classList.add("hidden");
  if (roundOverView) roundOverView.classList.add("hidden");
  if (gameOverView) gameOverView.classList.add("hidden");

  if (pState.phase === "pitching" || pState.phase === "investing") {
    if (isPitcher) {
      if (pitcherBox) pitcherBox.classList.remove("hidden");
      const activeInvestors = players.filter(p => p.active !== false && p.id !== myId);
      const lockedCount = activeInvestors.filter(p => pState.locked[p.id]).length;
      const lockStatusEl = document.getElementById("pitchLockStatus");
      if (lockStatusEl) lockStatusEl.innerText = `${lockedCount} / ${activeInvestors.length} locked`;

      const pubList = document.getElementById("publicInvestorsList");
      if (pubList) {
        pubList.innerHTML = activeInvestors.map(inv => {
          const pers = pState.personas[inv.id];
          const imgSrc = pers ? `assets/pitch/personas/${pers.id}.jpg` : "";
          const invLocked = !!pState.locked[inv.id];
          return `
            <li class="rounded-2xl border-2 p-3.5 flex flex-col justify-between gap-2.5 transition ${invLocked ? "bg-teal-soft/40 border-teal-pop" : "bg-cream-low border-ink/15"}">
              <div class="flex items-center justify-between gap-2">
                <span class="px-2.5 py-0.5 rounded-full bg-amber-pop text-ink text-[10px] font-bold border border-ink/15">
                  ${pers ? pers.badge : "Investor"}
                </span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${invLocked ? "bg-teal-pop text-white border-ink" : "bg-white text-ink-muted border-ink/15"}">
                  ${invLocked ? "Locked ✓" : "Listening"}
                </span>
              </div>
              <div class="flex items-center gap-3">
                <div class="w-14 h-14 rounded-xl bg-white border-2 border-ink p-1 shrink-0 overflow-hidden">
                  <img src="${imgSrc}" alt="${pers?.title || 'Investor'}" class="w-full h-full object-contain" />
                </div>
                <div class="min-w-0">
                  <div class="font-headline text-sm font-bold text-ink leading-tight">${pers ? pers.title : "Investor"}</div>
                  <div class="text-xs font-bold text-crimson mt-0.5 truncate">Player: ${inv.name}</div>
                </div>
              </div>
              <p class="text-[11px] font-medium text-ink-muted leading-snug">${pers ? pers.hint : ""}</p>
            </li>
          `;
        }).join("");
      }

      const phrasesEl = document.getElementById("pitcherPhrasesList");
      if (phrasesEl) {
        phrasesEl.innerHTML = PITCH_PHRASES.pitcher
          .map(ph => `<li class="px-3.5 py-2.5 rounded-xl bg-cream-low border border-ink/10 text-xs font-semibold text-ink">"${ph}"</li>`).join("");
      }
    } else if (me) {
      if (investorBox) investorBox.classList.remove("hidden");
      const persona = pState.personas[myId];
      const checks = pState.checkedItems[myId] || {};
      const isLocked = !!pState.locked[myId];
      const currentBonus = parseInt(pState.bonusBids[myId] || 0, 10);
      const totalOffer = calculateInvestorTotal(myId);

      if (persona) {
        document.getElementById("myPersonaTitle").innerText = persona.title;
        document.getElementById("myPersonaTrait").innerText = persona.hint;

        const myAvatar = document.getElementById("myPersonaAvatar");
        if (myAvatar) {
          myAvatar.src = `assets/pitch/personas/${persona.id}.jpg`;
          myAvatar.alt = persona.title;
        }

        document.getElementById("myChecklistContainer").innerHTML = persona.checklist.map(item => {
          const checked = !!checks[item.id];
          return `
            <button type="button" onclick="togglePitchChecklist('${item.id}')" ${isLocked ? "disabled" : ""}
              class="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-xl border-2 transition ${checked ? "bg-teal-soft/60 border-teal-pop" : "bg-cream-low/70 border-ink/15 hover:bg-cream-low"}">
              <div class="flex items-center gap-2.5">
                <span class="w-5 h-5 rounded-md border-2 border-ink flex items-center justify-center font-bold text-xs shrink-0 ${checked ? "bg-teal-pop text-white" : "bg-white"}">
                  ${checked ? "✓" : ""}
                </span>
                <span class="text-xs sm:text-sm font-bold text-ink">${item.text}</span>
              </div>
              <span class="font-mono text-xs font-bold text-teal-pop shrink-0">+$${item.value}</span>
            </button>
          `;
        }).join("");
      }

      document.querySelectorAll(".pitch-bonus-btn").forEach(btn => {
        const val = parseInt(btn.dataset.val, 10);
        const active = val === currentBonus;
        btn.className = "pitch-bonus-btn rounded-full py-1.5 text-xs font-bold border-2 transition " +
          (active ? "bg-amber-pop text-ink border-ink" : "bg-cream-low text-ink-muted border-ink/15 hover:bg-cream-mid");
        btn.disabled = isLocked;
      });

      document.getElementById("myAvailableBudget").innerText = "$" + (me.budget || 0);
      document.getElementById("myBidLabel").innerText = "$" + totalOffer;

      const lockBtn = document.getElementById("lockBidBtn");
      lockBtn.disabled = isLocked;
      lockBtn.innerText = isLocked ? `Locked ($${totalOffer}) ✓` : `Lock Investment ($${totalOffer})`;

      document.getElementById("investorPhrasesList").innerHTML = PITCH_PHRASES.investor
        .map(ph => `<li class="px-3 py-2 rounded-xl bg-cream-low border border-ink/10 text-xs font-semibold text-ink">"${ph}"</li>`).join("");
    }
  } else if (pState.phase === "round_over") {
    if (roundOverView) roundOverView.classList.remove("hidden");

    const summary = pState.lastRoundSummary || [];
    const roundTotal = summary.reduce((acc, item) => acc + item.amount, 0);
    const nextPitcherId = pState.pitcherOrder[pState.turnIndex + 1];
    const nextPitcher = pState.players[nextPitcherId];

    const heroTitleEl = document.getElementById("pitchRoundHeroTitle");
    if (heroTitleEl) {
      heroTitleEl.innerText = `${pitcher ? pitcher.name : "Pitcher"} Raised $${roundTotal}`;
    }

    const heroSubEl = document.getElementById("pitchRoundHeroSub");
    if (heroSubEl) {
      heroSubEl.innerHTML = `Total earned so far: <b class="font-mono text-teal-pop">$${pitcher ? (pitcher.earned || 0) : 0}</b>`;
    }

    const nextLabelEl = document.getElementById("pitchRoundNextLabel");
    if (nextLabelEl) {
      nextLabelEl.innerHTML = nextPitcher
        ? `Up next: <span class="text-ink font-extrabold">${nextPitcher.name}</span>`
        : "Final turn completed";
    }

    const nextActionEl = document.getElementById("pitchRoundNextAction");
    if (nextActionEl) {
      nextActionEl.innerHTML = isHost
        ? `<button type="button" onclick="nextPitchTurn()" class="rounded-full bg-crimson hover:bg-crimson-hover text-white px-6 py-2.5 text-sm font-bold pop-btn">Next Pitcher →</button>`
        : `<span class="text-xs font-bold text-ink-muted">Waiting for Host...</span>`;
    }

    const lockedBadge = document.getElementById("pitchRoundLockedBadge");
    if (lockedBadge) lockedBadge.innerText = `${summary.length} / ${summary.length} Offers Locked`;

    const summaryListEl = document.getElementById("pitchSummaryList");
    if (summaryListEl) {
      summaryListEl.innerHTML = summary.map(item => `
        <li class="flex items-center justify-between p-3 rounded-2xl bg-cream-low border border-ink/10 text-sm">
          <div class="flex items-center gap-2.5 min-w-0">
            ${item.personaId ? `<img src="assets/pitch/personas/${item.personaId}.jpg" alt="${item.persona}" class="w-10 h-10 rounded-lg bg-white border border-ink/20 p-0.5 object-contain shrink-0" />` : ""}
            <div class="min-w-0">
              <span class="font-bold truncate block">${item.name}</span>
              <span class="text-xs text-ink-muted block truncate">${item.persona}</span>
            </div>
          </div>
          <span class="font-mono font-bold shrink-0 ${item.amount > 0 ? "text-teal-pop" : "text-crimson"}">$${item.amount}</span>
        </li>
      `).join("");
    }
  } else if (pState.phase === "game_over") {
    if (gameOverView) gameOverView.classList.remove("hidden");

    const sorted = [...players].sort((a, b) => (b.earned || 0) - (a.earned || 0));
    const winner = sorted[0];

    const heroEl = document.getElementById("pitchGameOverHero");
    if (heroEl) {
      heroEl.innerHTML = `
        <div class="h-full rounded-3xl bg-amber-pop text-amber-ink p-5 pop-card flex flex-col justify-between gap-3">
          <span class="self-start px-3 py-0.5 rounded-full bg-white text-ink text-[11px] font-bold border border-ink/20">
            WINNER
          </span>
          <div>
            <h3 class="font-headline text-2xl font-bold text-ink">${winner ? winner.name : "Game Over"} Wins!</h3>
            <p class="text-xs font-bold text-amber-ink/90 mt-1">
              Total raised: <span class="font-mono">$${winner ? (winner.earned || 0) : 0}</span>
            </p>
          </div>
        </div>
      `;
    }

    const statsEl = document.getElementById("pitchGameOverStats");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="h-full rounded-3xl bg-white p-5 pop-card flex flex-col justify-between gap-4">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Session Complete</div>
            <div class="font-headline text-lg font-bold text-ink mt-1">${pState.pitcherOrder.length} Pitches Completed</div>
          </div>
          ${isHost
            ? `<button type="button" onclick="resetPitchLobby()" class="w-full rounded-full bg-crimson hover:bg-crimson-hover text-white py-2.5 text-sm font-bold pop-btn">Back to Lobby</button>`
            : `<div class="text-xs font-bold text-ink-muted">Waiting for Host to return to lobby...</div>`
          }
        </div>
      `;
    }

    const finalStandingsEl = document.getElementById("pitchFinalStandings");
    if (finalStandingsEl) {
      finalStandingsEl.innerHTML = sorted.map((p, idx) => `
        <li class="flex items-center justify-between p-3.5 rounded-2xl bg-cream-low border border-ink/10 text-sm font-bold">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-7 h-7 rounded-full bg-crimson text-white flex items-center justify-center font-mono text-xs shrink-0">#${idx + 1}</span>
            <span class="truncate">${p.name}</span>
          </div>
          <span class="font-mono text-teal-pop">+$${p.earned || 0}</span>
        </li>
      `).join("");
    }
  }


  const showOpenBtn = isHost && pState.phase === "pitching";
  const showForceBtn = isHost && pState.phase === "investing";
  document.getElementById("openInvestBtn").classList.toggle("hidden", !showOpenBtn);
  document.getElementById("forceCloseInvestBtn").classList.toggle("hidden", !showForceBtn);
  const hostWrap = document.getElementById("pitchHostActionWrap");
  if (hostWrap) hostWrap.classList.toggle("hidden", !(showOpenBtn || showForceBtn));
  document.getElementById("pitchResetBtn").classList.toggle("hidden", !isHost);

 const bottomBarEl = document.getElementById("pitchBottomBar");
  if (bottomBarEl) bottomBarEl.classList.toggle("hidden", pState.phase === "game_over");

  const metaEl = document.getElementById("pitchStandingsMeta");
  if (metaEl) metaEl.innerText = `${players.length} Players · $${pState.settings.startBudget} Starting Cash`;

  const sorted = [...players].sort((a, b) => (b.earned || 0) - (a.earned || 0));
  document.getElementById("pitchLeaderboard").innerHTML = sorted.map((p, idx) => {
    const isCurrent = p.id === pState.currentPitcherId;
    const pers = pState.personas[p.id];
    const rolePill = isCurrent
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-crimson text-white">Pitching</span>`
      : `<span class="text-[11px] font-semibold text-ink-muted truncate">${pers ? pers.title : "Investor"}</span>`;

    return `
      <li class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border-2 ${isCurrent ? "bg-amber-pop border-ink text-ink" : "bg-cream-low border-ink/10 text-ink"}">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-bold shrink-0 ${isCurrent ? "bg-crimson text-white" : "bg-teal-pop text-white"}">#${idx + 1}</span>
          <span class="text-sm font-bold truncate">${p.name}${p.id === myId ? " (You)" : ""}</span>
          ${rolePill}
        </div>
        <div class="flex items-center gap-2 shrink-0 font-mono text-xs font-bold">
          <span class="${isCurrent ? "text-ink/80" : "text-ink-muted"}">$${p.budget || 0}</span>
          <span class="rounded-full px-2 py-0.5 ${isCurrent ? "bg-white text-teal-pop" : "text-teal-pop"}">+$${p.earned || 0}</span>
        </div>
      </li>
    `;
  }).join("");
}