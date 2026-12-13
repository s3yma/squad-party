// js/games/outsider.js
import { OUTSIDER_PACKS, getOutsiderImg } from '../../data/outsider/packs.js';

let db = null;
let outsiderRef = null;
let playersRef = null;
let getMyId = null;
let playSound = null;

let localTimer = null;
let lastTickSec = -1;
let disconnectPhase = null;
let localLocationNotes = {}; // { "Bakery": "eliminated" | "possible" }
let localPlayerNotes = {};   // { playerId: "suspect" | "safe" }
let localQuestionIndex = 0;
let lastOutsiderRoundKey = "";

let oState = {
  players: {},
  settings: { roundTime: 180, voteTime: 45, packId: "random" },
  phase: "lobby", // lobby | questioning | voting | round_over
  roundNumber: 1,
  outsiderId: null,
  currentPackId: null,
  secretLocation: null,
  usedLocations: [],
  votes: {}, // { voterId: targetPlayerId }
  outsiderGuess: null,
  resultSummary: null,
  roundEndTime: 0
};

export function initOutsiderGame(deps) {
  db = deps.db;
  getMyId = deps.getMyId;
  playSound = deps.playSound;
  outsiderRef = db.ref("outsider_game");
  playersRef = db.ref("outsider_game/players");

  outsiderRef.on("value", (snap) => {
    const val = snap.val();
    if (!val) {
      outsiderRef.set({
        settings: { roundTime: 180, voteTime: 45, packId: "random" },
        phase: "lobby",
        roundNumber: 1
      });
      return;
    }

    oState = {
      players: val.players || {},
      settings: val.settings || { roundTime: 180, voteTime: 45, packId: "random" },
      phase: val.phase || "lobby",
      roundNumber: val.roundNumber || 1,
      outsiderId: val.outsiderId || null,
      currentPackId: val.currentPackId || null,
      secretLocation: val.secretLocation || null,
      usedLocations: val.usedLocations || [],
      votes: val.votes || {},
      outsiderGuess: val.outsiderGuess || null,
      resultSummary: val.resultSummary || null,
      roundEndTime: val.roundEndTime || 0
    };

    const myId = getMyId();
    const me = oState.players[myId];
    if (me && me.active === false) {
      playersRef.child(myId).update({ active: true });
      setOutsiderDisconnect(oState.phase);
    } else if (me && disconnectPhase !== oState.phase) {
      setOutsiderDisconnect(oState.phase);
    }

    const roundKey = `${oState.roundNumber}_${oState.secretLocation}`;
    if (roundKey !== lastOutsiderRoundKey) {
      lastOutsiderRoundKey = roundKey;
      localLocationNotes = {};
      localPlayerNotes = {};
      const pack = OUTSIDER_PACKS.find(p => p.id === oState.currentPackId) || OUTSIDER_PACKS[0];
      localQuestionIndex = Math.floor(Math.random() * pack.questions.length);
    }

    syncOutsiderTimer();
    renderOutsider();
  });
}

function setOutsiderDisconnect(phase) {
  const myId = getMyId();
  const me = oState.players[myId];
  if (!me) return;
  disconnectPhase = phase;
  const myRef = playersRef.child(myId);
  myRef.onDisconnect().cancel().then(() => {
    if (phase === "lobby") myRef.onDisconnect().remove();
    else myRef.onDisconnect().update({ active: false });
  });
}

function getPlayers() {
  const obj = oState.players || {};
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

function pickPackAndLocation() {
  let pack = OUTSIDER_PACKS.find(p => p.id === oState.settings.packId);
  if (!pack) {
    pack = OUTSIDER_PACKS[Math.floor(Math.random() * OUTSIDER_PACKS.length)];
  }
  const used = new Set(oState.usedLocations || []);
  let pool = pack.locations.filter(loc => !used.has(loc));
  let resetUsed = false;
  if (pool.length === 0) {
    pool = [...pack.locations];
    resetUsed = true;
  }
  const location = pool[Math.floor(Math.random() * pool.length)];
  const nextUsed = resetUsed ? [location] : [...used, location];
  return { pack, location, nextUsed };
}

function syncOutsiderTimer() {
  clearInterval(localTimer);
  if (oState.phase !== "questioning" && oState.phase !== "voting") {
    const el = document.getElementById("outsiderTimer");
    const bar = document.getElementById("outsiderProgressBar");
    if (el) el.innerText = "00:00";
    if (bar) bar.style.width = "0%";
    return;
  }

  const totalSec = oState.phase === "voting" ? (oState.settings.voteTime || 45) : oState.settings.roundTime;
  const isOutsider = getMyId() === oState.outsiderId;

  const tick = () => {
    const left = Math.max(0, Math.ceil((oState.roundEndTime - Date.now()) / 1000));
    const el = document.getElementById("outsiderTimer");
    const bar = document.getElementById("outsiderProgressBar");
    const accentColor = (left <= 10 || isOutsider) ? "crimson" : "teal-pop";

    if (el) {
      const m = String(Math.floor(left / 60)).padStart(2, "0");
      const s = String(left % 60).padStart(2, "0");
      el.innerText = `${m}:${s}`;
      el.className = `font-mono text-3xl font-bold leading-none text-${accentColor}`;
    }
    if (bar) {
      const pct = Math.max(0, (left / totalSec) * 100);
      bar.style.width = pct + "%";
      bar.className = `h-full transition-all duration-200 bg-${accentColor}`;
    }
    if (left > 0 && left <= 5 && left !== lastTickSec) {
      lastTickSec = left;
      playSound("tick");
    }
    if (left <= 0 && amIHost()) {
      clearInterval(localTimer);
      if (oState.phase === "questioning") openOutsiderVoting();
      else if (oState.phase === "voting") revealOutsiderResults();
    }
  };

  tick();
  localTimer = setInterval(tick, 250);
}

// --- ACTIONS ---
export function nextOutsiderQuestion() {
  const pack = OUTSIDER_PACKS.find(p => p.id === oState.currentPackId) || OUTSIDER_PACKS[0];
  if (!pack.questions || pack.questions.length <= 1) return;
  let nextIdx = localQuestionIndex;
  while (nextIdx === localQuestionIndex) {
    nextIdx = Math.floor(Math.random() * pack.questions.length);
  }
  localQuestionIndex = nextIdx;
  const el = document.getElementById("outsiderCurrentQuestion");
  if (el) el.innerText = `"${pack.questions[localQuestionIndex]}"`;
}

export function setOutsiderLocationNote(loc, status) {
  if (getMyId() !== oState.outsiderId) return;
  if (localLocationNotes[loc] === status) delete localLocationNotes[loc];
  else localLocationNotes[loc] = status;
  renderOutsider();
}

export function setOutsiderPlayerNote(targetId, status) {
  if (getMyId() === oState.outsiderId) return;
  if (localPlayerNotes[targetId] === status) delete localPlayerNotes[targetId];
  else localPlayerNotes[targetId] = status;
  renderOutsider();
}

export function joinOutsiderLobby() {
  const input = document.getElementById("outsiderNameInput");
  const hint = document.getElementById("outsiderNameHint");
  const name = input.value.trim();
  if (!name) {
    input.classList.add("border-crimson", "bg-crimson-soft/40");
    hint.innerText = "Please enter your name first.";
    hint.classList.add("text-crimson", "font-bold");
    input.focus();
    return;
  }
  input.classList.remove("border-crimson", "bg-crimson-soft/40");
  hint.innerText = "Ready to interrogate!";
  hint.classList.remove("text-crimson", "font-bold");

  const myId = getMyId();
  const existing = oState.players[myId];
  disconnectPhase = null;
  playersRef.child(myId).set({
    name,
    score: existing?.score || 0,
    active: true,
    joinedAt: existing?.joinedAt || Date.now()
  }).then(() => setOutsiderDisconnect(oState.phase));
}

export function kickOutsiderPlayer(id) {
  if (!amIHost() || id === getMyId()) return;
  playersRef.child(id).remove();
}

export function setOutsiderSetting(key, val) {
  if (!amIHost()) return;
  db.ref("outsider_game/settings/" + key).set(val);
}

export function startOutsiderGame() {
  if (!amIHost()) return;
  const active = getPlayers().filter(p => p.active !== false);
  if (active.length < 2) {
    alert("Need at least 2 players to start The Outsider!");
    return;
  }
  const updates = {};
  active.forEach(p => { updates[p.id + "/score"] = 0; });
  playersRef.update(updates).then(() => startOutsiderRound(1));
}

function startOutsiderRound(roundNum) {
  const active = getPlayers().filter(p => p.active !== false);
  const outsider = active[Math.floor(Math.random() * active.length)];
  const { pack, location, nextUsed } = pickPackAndLocation();
  lastTickSec = -1;

  outsiderRef.update({
    phase: "questioning",
    roundNumber: roundNum,
    outsiderId: outsider.id,
    currentPackId: pack.id,
    secretLocation: location,
    usedLocations: nextUsed,
    votes: {},
    outsiderGuess: null,
    resultSummary: null,
    roundEndTime: Date.now() + (oState.settings.roundTime * 1000)
  });
}

export function openOutsiderVoting() {
  if (!amIHost()) return;
  playSound("end");
  lastTickSec = -1;
  const voteSec = oState.settings.voteTime || 45;
  outsiderRef.update({
    phase: "voting",
    roundEndTime: Date.now() + (voteSec * 1000)
  });
}

export function castOutsiderVote(targetId) {
  const myId = getMyId();
  if (oState.phase !== "voting" || targetId === myId) return;
  playSound("correct");
  db.ref("outsider_game/votes/" + myId).set(targetId).then(() => checkAutoFinalize());
}

export function submitOutsiderLocationGuess(loc) {
  const myId = getMyId();
  if (oState.phase !== "voting" || myId !== oState.outsiderId) return;
  playSound("correct");
  db.ref("outsider_game/outsiderGuess").set(loc).then(() => checkAutoFinalize());
}

function checkAutoFinalize() {
  const active = getPlayers().filter(p => p.active !== false);
  outsiderRef.once("value", (snap) => {
    const val = snap.val();
    if (!val || val.phase !== "voting") return;
    const votes = val.votes || {};
    const allVoted = active.every(p => votes[p.id]);
    const outsiderGuessed = !!val.outsiderGuess;
    if (allVoted && outsiderGuessed && amIHost()) {
      revealOutsiderResults();
    }
  });
}

export function revealOutsiderResults() {
  if (!amIHost() || oState.phase !== "voting") return;

  const active = getPlayers().filter(p => p.active !== false);
  const votes = oState.votes || {};
  const voteCounts = {};
  Object.values(votes).forEach(targetId => {
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  });

  const outsiderVotes = voteCounts[oState.outsiderId] || 0;
  let maxOtherVotes = 0;
  Object.entries(voteCounts).forEach(([id, count]) => {
    if (id !== oState.outsiderId && count > maxOtherVotes) maxOtherVotes = count;
  });

  const outsiderCaught = outsiderVotes > maxOtherVotes;
  const guessedCorrectly = oState.outsiderGuess === oState.secretLocation;
  const outsiderWins = guessedCorrectly || !outsiderCaught;

  const scoreUpdates = {};
  const pointsEarned = {};
  active.forEach(p => { pointsEarned[p.id] = 0; });

  if (outsiderWins) {
    const outPlayer = oState.players[oState.outsiderId];
    if (outPlayer) {
      scoreUpdates["players/" + oState.outsiderId + "/score"] = (outPlayer.score || 0) + 2;
      pointsEarned[oState.outsiderId] = 2;
    }
  } else {
    active.forEach(p => {
      if (p.id !== oState.outsiderId && votes[p.id] === oState.outsiderId) {
        scoreUpdates["players/" + p.id + "/score"] = (p.score || 0) + 1;
        pointsEarned[p.id] = 1;
      }
    });
  }

  const outName = oState.players[oState.outsiderId]?.name || "The Outsider";
  let headline = "";
  if (guessedCorrectly) headline = `${outName} guessed the secret location and earns +2 pts.`;
  else if (!outsiderCaught) headline = `${outName} escaped the vote and earns +2 pts.`;
  else headline = `${outName} was caught in the vote and missed the secret place. Correct voters earn +1 pt.`;

  outsiderRef.update({
    ...scoreUpdates,
    phase: "round_over",
    resultSummary: { outsiderWins, outsiderCaught, guessedCorrectly, headline, pointsEarned }
  });
}

export function nextOutsiderRound() {
  if (!amIHost()) return;
  startOutsiderRound((oState.roundNumber || 1) + 1);
}

export function resetOutsiderLobby() {
  if (!amIHost()) return;
  const updates = {};
  getPlayers().forEach(p => {
    if (p.active === false) updates["players/" + p.id] = null;
    else updates["players/" + p.id + "/score"] = 0;
  });
  Object.assign(updates, {
    phase: "lobby",
    roundNumber: 1,
    outsiderId: null,
    currentPackId: null,
    secretLocation: null,
    votes: {},
    outsiderGuess: null,
    resultSummary: null
  });
  outsiderRef.update(updates);
}

// --- RENDER ---
export function renderOutsider() {
  const root = document.getElementById("outsiderApp");
  if (!root || root.classList.contains("hidden")) return;

  const myId = getMyId();
  const isHost = amIHost();
  const hostId = getHostId();
  const players = getPlayers();
  const inLobby = oState.phase === "lobby";

  document.getElementById("outsiderLobbyView").classList.toggle("hidden", !inLobby);
  document.getElementById("outsiderStageView").classList.toggle("hidden", inLobby);

  if (inLobby) {
    const mins = Math.round(oState.settings.roundTime / 60);
    document.getElementById("outsiderBadgeTime").innerText = `${mins} min${mins === 3 ? " · Default" : ""}`;
    document.querySelectorAll(".outsider-opt-time").forEach(btn => {
      const act = parseInt(btn.dataset.val, 10) === oState.settings.roundTime;
      btn.className = "outsider-opt-time rounded-full py-2 text-xs font-bold border-2 transition " +
        (act ? "bg-crimson text-white border-ink" : "bg-cream-low text-ink border-ink/15 hover:bg-cream-mid");
      btn.disabled = !isHost;
    });

    const isRandomPack = oState.settings.packId === "random";
    const selectedPackObj = OUTSIDER_PACKS.find(p => p.id === oState.settings.packId);
    const totalPlaces = OUTSIDER_PACKS.reduce((sum, p) => sum + p.locations.length, 0);
    const packSummaryName = isRandomPack ? "Random Pack" : (selectedPackObj?.name || "Random Pack");

    const badgePackEl = document.getElementById("outsiderBadgePack");
    if (badgePackEl) {
      badgePackEl.innerText = isRandomPack
        ? `Random Pack · ${totalPlaces} places`
        : `${packSummaryName} · ${selectedPackObj?.locations.length || 8} places`;
    }

    const randomCard = `
      <button type="button" onclick="setOutsiderSetting('packId', 'random')" ${!isHost ? "disabled" : ""}
        class="w-full text-left rounded-2xl p-3.5 border-2 transition flex items-center justify-between gap-3 ${isRandomPack ? "bg-teal-pop text-white border-ink" : "bg-cream-low text-ink border-ink/15 hover:bg-cream-mid"}">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center font-headline text-sm font-bold shrink-0 ${isRandomPack ? "bg-amber-pop text-ink border border-ink/20" : "bg-white text-ink border border-ink/15"}">
            ⇄
          </div>
          <div class="min-w-0">
            <div class="font-headline font-bold text-sm leading-tight">Random Pack</div>
            <div class="text-[11px] mt-0.5 truncate ${isRandomPack ? "text-white/85" : "text-ink-muted"}">Rotates through all ${totalPlaces} places without repeats</div>
          </div>
        </div>
        <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${isRandomPack ? "bg-white text-ink" : "bg-white text-ink-muted border border-ink/15"}">Default</span>
      </button>
    `;

    const packGridCards = OUTSIDER_PACKS.map(pk => {
      const act = oState.settings.packId === pk.id;
      const preview = pk.locations.slice(0, 3).join(", ");
      return `
        <button type="button" onclick="setOutsiderSetting('packId', '${pk.id}')" ${!isHost ? "disabled" : ""}
          class="text-left rounded-2xl p-3 border-2 transition flex items-center gap-3 ${act ? "bg-teal-pop text-white border-ink" : "bg-cream-low text-ink border-ink/15 hover:bg-cream-mid"}">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center font-headline text-xs font-bold shrink-0 ${act ? "bg-white text-teal-pop" : "bg-white text-ink border border-ink/15"}">
            ${pk.name.slice(0, 2).toUpperCase()}
          </div>
          <div class="min-w-0">
            <div class="font-headline font-bold text-sm leading-tight truncate">${pk.name}</div>
            <div class="text-[11px] mt-0.5 truncate ${act ? "text-white/85" : "text-ink-muted"}">${pk.locations.length} places · ${preview}</div>
          </div>
        </button>
      `;
    }).join("");

    document.getElementById("outsiderPackSelector").innerHTML = `
      ${randomCard}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${packGridCards}</div>
    `;

    const countBadge = document.getElementById("outsiderPlayerCountBadge");
    if (countBadge) countBadge.innerText = `${players.length} joined`;

    const summaryEl = document.getElementById("outsiderLobbySummary");
    if (summaryEl) summaryEl.innerText = `${players.length} ${players.length === 1 ? "player" : "players"} · ${mins} min · ${packSummaryName}`;

    const listEl = document.getElementById("outsiderPlayerList");
    if (players.length === 0) {
      listEl.innerHTML = `<li class="rounded-xl border-2 border-dashed border-ink/20 py-5 text-center text-sm font-semibold text-ink-muted">No players joined yet...</li>`;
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
            ${p.id === hostId ? `<span class="rounded-full bg-amber-pop text-ink px-2.5 py-0.5 text-[11px] font-bold">Host</span>` : ""}
            ${isHost && p.id !== myId ? `<button onclick="kickOutsiderPlayer('${p.id}')" class="text-xs font-bold text-ink-muted hover:text-crimson px-1">✕</button>` : ""}
          </div>
        </li>
      `).join("");
    }

    document.getElementById("outsiderStartBtn").classList.toggle("hidden", !isHost);
    document.getElementById("outsiderWaitHostMsg").classList.toggle("hidden", isHost);
    return;
  }

  // --- STAGE VIEW ---
  const pack = OUTSIDER_PACKS.find(p => p.id === oState.currentPackId) || OUTSIDER_PACKS[0];
  const amIOutsider = myId === oState.outsiderId;
  const isRoundOver = oState.phase === "round_over";

  document.getElementById("outsiderTopRow").classList.toggle("hidden", isRoundOver);
  document.getElementById("outsiderBottomBar").classList.toggle("hidden", isRoundOver);

  document.getElementById("outsiderRoundCounter").innerText = `ROUND ${oState.roundNumber} · ${pack.name.toUpperCase()}`;
  document.getElementById("outsiderPhaseLabel").innerText =
    oState.phase === "questioning" ? "Voice Discussion" :
    oState.phase === "voting" ? "Vote & Guess!" : "Round Results";

  // 1. Secret Role Card
  const roleCard = document.getElementById("outsiderRoleCard");
  if (amIOutsider) {
    roleCard.className = "lg:col-span-7 rounded-3xl bg-crimson text-white p-5 pop-card flex flex-col justify-between gap-2";
    roleCard.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="px-3 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-pop text-ink border border-ink/20">Your Secret Role</span>
        ${isHost ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white text-ink">Host: You</span>` : ""}
      </div>
      <div>
        <h2 class="font-headline text-2xl sm:text-3xl font-bold tracking-tight">YOU ARE THE OUTSIDER</h2>
        <p class="text-xs sm:text-sm text-white/90 mt-1">You don't know the location. Listen closely on voice chat, blend in, and figure out which of the 8 places below they were at.</p>
      </div>
      <div class="text-[11px] font-bold uppercase tracking-wider text-white/75">Voice Round · Blend In & Guess</div>
    `;
  } else {
    roleCard.className = "lg:col-span-7 rounded-3xl bg-teal-pop text-white p-5 pop-card flex flex-col justify-between gap-3";
    roleCard.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="px-3 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-pop text-ink border border-ink/20">Your Secret Location</span>
        ${isHost ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white text-ink">Host: You</span>` : ""}
      </div>
      <div class="flex items-center gap-4">
        <div class="w-20 h-20 rounded-2xl bg-white border-2 border-ink p-1.5 shrink-0 overflow-hidden shadow-sm">
          <img src="${getOutsiderImg(oState.secretLocation)}" alt="${oState.secretLocation}" class="w-full h-full object-contain" />
        </div>
        <div class="min-w-0">
          <h2 class="font-headline text-2xl sm:text-3xl font-bold uppercase tracking-tight leading-tight">${oState.secretLocation}</h2>
          <p class="text-xs sm:text-sm text-white/90 mt-1">Everyone except the Outsider knows this place. Ask subtle questions on voice chat to spot who is bluffing.</p>
        </div>
      </div>
      <div class="text-[11px] font-bold uppercase tracking-wider text-white/75">Voice Round · Spot the Outsider</div>
    `;
  }

  // 2. Prompt Bar (Only during Questioning)
  const questionBox = document.getElementById("outsiderQuestionsBox");
  questionBox.classList.toggle("hidden", oState.phase !== "questioning");
  if (oState.phase === "questioning") {
    const qText = (pack.questions && pack.questions[localQuestionIndex]) || "Who did you go there with?";
    document.getElementById("outsiderCurrentQuestion").innerText = `"${qText}"`;
  }

  // 3. Main Area (Shown during Questioning)
  const mainGrid = document.getElementById("outsiderMainGrid");
  mainGrid.classList.toggle("hidden", oState.phase !== "questioning");

  if (oState.phase === "questioning") {
    const suspectBox = document.getElementById("outsiderSuspectBox");
    const locBox = document.getElementById("outsiderLocationsBox");
    const locHeader = document.getElementById("outsiderLocationsHeader");
    const locGrid = document.getElementById("outsiderLocationsGrid");

    if (amIOutsider) {
      suspectBox.classList.add("hidden");
      locBox.className = "lg:col-span-12 rounded-3xl bg-white p-4 pop-card flex flex-col gap-3";
      locGrid.className = "grid grid-cols-2 sm:grid-cols-4 gap-3";

      const eliminatedCount = pack.locations.filter(l => localLocationNotes[l] === "eliminated").length;
      const leftCount = pack.locations.length - eliminatedCount;

      locHeader.innerHTML = `
        <div class="flex items-center gap-2">
          <h3 class="font-headline text-base font-bold text-ink">Possible Locations in This Pack</h3>
          <span class="rounded-full bg-cream-mid text-ink px-2.5 py-0.5 text-xs font-bold border border-ink/15">${leftCount} left</span>
        </div>
        <span class="text-[11px] font-semibold text-ink-muted hidden sm:inline">Only visible to you: ★ Possible · ✕ Eliminated</span>
      `;

      locGrid.innerHTML = pack.locations.map(loc => {
        const note = localLocationNotes[loc];
        const safeLoc = loc.replace(/'/g, "\\'");
        const isElim = note === "eliminated";
        const isPoss = note === "possible";

        const boxStyle = isElim
          ? "bg-crimson-soft/30 border-crimson/20 opacity-50"
          : isPoss
            ? "bg-amber-pop/35 border-amber-pop ring-2 ring-amber-pop/40"
            : "bg-cream-low border-ink/15";

        return `
          <div class="rounded-2xl border-2 p-2.5 flex flex-col items-center gap-2 transition ${boxStyle}">
            <div class="w-20 h-20 rounded-xl bg-white border border-ink/15 p-1 overflow-hidden">
              <img src="${getOutsiderImg(loc)}" alt="${loc}" class="w-full h-full object-contain ${isElim ? "grayscale" : ""}" />
            </div>
            <span class="text-xs font-bold text-center leading-tight ${isElim ? "line-through text-ink-muted" : "text-ink"}">${loc}</span>
            <div class="w-full grid grid-cols-2 gap-1.5 mt-auto">
              <button type="button" onclick="setOutsiderLocationNote('${safeLoc}', 'possible')" title="Possible"
                class="py-1 rounded-lg text-xs font-bold border transition ${isPoss ? "bg-amber-pop text-ink border-ink" : "bg-white text-ink-muted border-ink/15 hover:bg-amber-pop/40"}">
                ★
              </button>
              <button type="button" onclick="setOutsiderLocationNote('${safeLoc}', 'eliminated')" title="Eliminate"
                class="py-1 rounded-lg text-xs font-bold border transition ${isElim ? "bg-crimson text-white border-ink" : "bg-white text-ink-muted border-ink/15 hover:bg-crimson-soft"}">
                ✕
              </button>
            </div>
          </div>
        `;
      }).join("");
    } else {
      suspectBox.classList.remove("hidden");
      locBox.className = "lg:col-span-5 rounded-3xl bg-white p-4 pop-card flex flex-col gap-3";
      locGrid.className = "grid grid-cols-2 gap-2";

      const others = players.filter(p => p.active !== false && p.id !== myId);
      document.getElementById("outsiderSuspectList").innerHTML = others.map(p => {
        const note = localPlayerNotes[p.id];
        const isSus = note === "suspect";
        const isSafe = note === "safe";

        const cardStyle = isSus
          ? "bg-crimson-soft/45 border-crimson"
          : isSafe
            ? "bg-teal-soft/45 border-teal-pop/50"
            : "bg-cream-low border-ink/15";

        const avatarStyle = isSus
          ? "bg-crimson text-white"
          : isSafe
            ? "bg-teal-pop text-white"
            : "bg-white text-ink border border-ink/20";

        const badge = isSus
          ? `<span class="text-[10px] font-bold text-crimson">Suspect</span>`
          : isSafe
            ? `<span class="rounded-full bg-teal-pop text-white px-2 py-0.5 text-[10px] font-bold">Safe</span>`
            : `<span class="text-[10px] font-semibold text-ink-muted">Neutral</span>`;

        return `
          <div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border-2 transition ${cardStyle}">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-8 h-8 rounded-full flex items-center justify-center font-headline text-xs font-bold shrink-0 ${avatarStyle}">
                ${p.name.slice(0, 1).toUpperCase()}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-sm font-bold truncate text-ink">${p.name}</span>
                  ${badge}
                </div>
                <div class="text-[11px] font-semibold text-ink-muted">${p.score || 0} pts</div>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="setOutsiderPlayerNote('${p.id}', 'suspect')"
                class="px-3 py-1 rounded-lg text-xs font-bold border transition ${isSus ? "bg-crimson text-white border-ink" : "bg-white text-ink border-ink/15 hover:bg-crimson-soft"}">
                Sus
              </button>
              <button type="button" onclick="setOutsiderPlayerNote('${p.id}', 'safe')"
                class="px-3 py-1 rounded-lg text-xs font-bold border transition ${isSafe ? "bg-teal-pop text-white border-ink" : "bg-white text-ink border-ink/15 hover:bg-teal-soft"}">
                Safe
              </button>
            </div>
          </div>
        `;
      }).join("");

      locHeader.innerHTML = `
        <span class="text-xs font-bold uppercase tracking-wider text-ink-muted">Possible Locations</span>
        <span class="rounded-full bg-teal-pop text-white px-2.5 py-0.5 text-[11px] font-bold">${oState.secretLocation}</span>
      `;

      locGrid.innerHTML = pack.locations.map(loc => {
        const isSecret = loc === oState.secretLocation;
        return `
          <div class="flex items-center gap-2 p-1.5 rounded-xl border-2 ${isSecret ? "bg-teal-soft/60 border-teal-pop" : "bg-cream-low border-ink/10"}">
            <img src="${getOutsiderImg(loc)}" alt="${loc}" class="w-10 h-10 rounded-lg bg-white border border-ink/10 object-contain shrink-0" />
            <span class="text-xs font-bold leading-tight ${isSecret ? "text-teal-pop" : "text-ink"}">${loc}</span>
          </div>
        `;
      }).join("");
    }
  }

  // Voting View
  const votingBox = document.getElementById("outsiderVotingBox");
  votingBox.classList.toggle("hidden", oState.phase !== "voting");
  if (oState.phase === "voting") {
    const myVote = oState.votes[myId];
    const activePlayers = players.filter(p => p.active !== false);
    const votedCount = activePlayers.filter(p => oState.votes[p.id]).length;
    document.getElementById("outsiderVoteProgress").innerText = `${votedCount} / ${activePlayers.length} voted`;

    document.getElementById("outsiderVoteButtons").innerHTML = activePlayers
      .filter(p => p.id !== myId)
      .map(p => {
        const selected = myVote === p.id;
        const note = !amIOutsider ? localPlayerNotes[p.id] : null;
        const isSus = note === "suspect";
        const isSafe = note === "safe";

        let btnStyle = "bg-cream-low text-ink border-ink/15 hover:bg-amber-pop/40";
        if (selected) {
          btnStyle = "bg-crimson text-white border-ink";
        } else if (isSus) {
          btnStyle = "bg-crimson-soft/45 text-ink border-crimson hover:bg-crimson-soft/70";
        } else if (isSafe) {
          btnStyle = "bg-teal-soft/35 text-ink-muted border-teal-pop/30 opacity-65 hover:opacity-100";
        }

        const noteBadge = isSus
          ? `<span class="rounded-full px-1.5 py-0.5 text-[10px] font-bold ${selected ? "bg-white/20 text-white" : "bg-crimson text-white"}">Sus</span>`
          : isSafe
            ? `<span class="rounded-full px-1.5 py-0.5 text-[10px] font-bold ${selected ? "bg-white/20 text-white" : "bg-teal-pop text-white"}">Safe</span>`
            : "";

        return `
          <button type="button" onclick="castOutsiderVote('${p.id}')"
            class="rounded-xl py-2.5 px-3 text-sm font-bold border-2 transition flex items-center justify-between gap-2 ${btnStyle}">
            <span class="truncate">${p.name} ${selected ? "✓" : ""}</span>
            ${noteBadge}
          </button>
        `;
      }).join("");

    const guessBox = document.getElementById("outsiderGuessBox");
    guessBox.classList.toggle("hidden", !amIOutsider);
    if (amIOutsider) {
      document.getElementById("outsiderGuessButtons").innerHTML = pack.locations.map(loc => {
        const selected = oState.outsiderGuess === loc;
        const note = localLocationNotes[loc];
        const isPoss = note === "possible";
        const isElim = note === "eliminated";

        let btnStyle = "bg-white text-ink border-ink/15 hover:bg-cream-mid";
        if (selected) {
          btnStyle = "bg-amber-pop text-ink border-ink ring-2 ring-ink/20";
        } else if (isPoss) {
          btnStyle = "bg-amber-pop/30 text-ink border-amber-pop hover:bg-amber-pop/50";
        } else if (isElim) {
          btnStyle = "bg-cream-low text-ink-muted border-ink/10 opacity-45 hover:opacity-80";
        }

        const tag = isPoss
          ? `<span class="text-[10px] font-bold text-amber-ink">★ Possible</span>`
          : isElim
            ? `<span class="text-[10px] font-bold text-crimson">✕ Eliminated</span>`
            : "";

        return `
          <button type="button" onclick="submitOutsiderLocationGuess('${loc.replace(/'/g, "\\'")}')"
            class="rounded-xl p-2 flex flex-col items-center gap-1 text-[11px] font-bold border-2 transition ${btnStyle}">
            <img src="${getOutsiderImg(loc)}" alt="${loc}" class="w-12 h-12 object-contain rounded-lg bg-white ${isElim && !selected ? "grayscale" : ""}" />
            <span class="leading-tight text-center ${isElim && !selected ? "line-through" : ""}">${loc}${selected ? " ✓" : ""}</span>
            ${tag}
          </button>
        `;
      }).join("");
    }
  }

  // Results View
  const resultsBox = document.getElementById("outsiderResultsBox");
  resultsBox.classList.toggle("hidden", !isRoundOver);
  if (isRoundOver && oState.resultSummary) {
    const res = oState.resultSummary;
    const outPlayer = oState.players[oState.outsiderId];
    const outName = outPlayer ? outPlayer.name : "Outsider";
    const votes = oState.votes || {};
    const earned = res.pointsEarned || {};
    const activePlayers = players.filter(p => p.active !== false);

    const heroBg = res.outsiderWins ? "bg-crimson" : "bg-teal-pop";
    const heroTitle = res.outsiderWins ? "OUTSIDER WINS!" : "INNOCENTS WIN!";
    const guessBadge = res.guessedCorrectly
      ? `<span class="rounded-full bg-teal-soft text-teal-pop px-2.5 py-0.5 text-[11px] font-bold border border-teal-pop/30">Correct</span>`
      : `<span class="rounded-full bg-crimson-soft text-crimson px-2.5 py-0.5 text-[11px] font-bold border border-crimson/30">Wrong</span>`;

    document.getElementById("outsiderResultHero").className = `lg:col-span-5 rounded-3xl ${heroBg} text-white p-5 pop-card flex flex-col justify-between gap-6`;
    document.getElementById("outsiderResultHero").innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="px-3 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-pop text-ink border border-ink/20">
          Round ${oState.roundNumber} · ${pack.name}
        </span>
        ${isHost ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white text-ink">Host: You</span>` : ""}
      </div>

      <div class="my-auto py-4">
        <h2 class="font-headline text-3xl sm:text-4xl font-bold tracking-tight">${heroTitle}</h2>
        <p class="text-sm text-white/90 mt-2 leading-relaxed">${res.headline}</p>
      </div>

      <div class="flex flex-col gap-2.5">
        <div class="rounded-2xl bg-white text-ink p-3 border-2 border-ink flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <img src="${getOutsiderImg(oState.secretLocation)}" alt="${oState.secretLocation}" class="w-12 h-12 rounded-xl bg-cream-low border border-ink/15 object-contain shrink-0 p-0.5" />
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Secret Location</div>
              <div class="font-headline text-base font-bold truncate">${oState.secretLocation}</div>
            </div>
          </div>
          <span class="rounded-full bg-teal-pop text-white px-2.5 py-0.5 text-[11px] font-bold shrink-0">Secret</span>
        </div>

        <div class="rounded-2xl bg-white text-ink p-3 border-2 border-ink/20 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            ${oState.outsiderGuess
              ? `<img src="${getOutsiderImg(oState.outsiderGuess)}" alt="${oState.outsiderGuess}" class="w-12 h-12 rounded-xl bg-cream-low border border-ink/15 object-contain shrink-0 p-0.5" />`
              : `<div class="w-12 h-12 rounded-xl bg-cream-mid flex items-center justify-center font-headline font-bold text-ink-muted shrink-0">?</div>`}
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-wider text-ink-muted">${outName}'s Guess</div>
              <div class="font-headline text-base font-bold truncate">${oState.outsiderGuess || "No guess"}</div>
            </div>
          </div>
          ${guessBadge}
        </div>
      </div>
    `;

    const votedCount = activePlayers.filter(p => votes[p.id]).length;
    document.getElementById("outsiderResultVoteCount").innerText = `${votedCount} / ${activePlayers.length} voted`;

    const votersByTarget = {};
    activePlayers.forEach(p => {
      const t = votes[p.id];
      if (t) {
        if (!votersByTarget[t]) votersByTarget[t] = [];
        votersByTarget[t].push(p.name);
      }
    });

    const sortedBreakdown = [...activePlayers].sort((a, b) => {
      if (a.id === oState.outsiderId) return -1;
      if (b.id === oState.outsiderId) return 1;
      return (votersByTarget[b.id]?.length || 0) - (votersByTarget[a.id]?.length || 0);
    });

    document.getElementById("outsiderVoteBreakdownGrid").innerHTML = sortedBreakdown.map(p => {
      const isOut = p.id === oState.outsiderId;
      const voters = votersByTarget[p.id] || [];
      const myTargetName = votes[p.id] ? (oState.players[votes[p.id]]?.name || "-") : null;
      const pts = earned[p.id] || 0;

      const subText = voters.length > 0
        ? `Voted by: ${voters.join(", ")}`
        : (myTargetName ? `Voted for: ${myTargetName}${pts > 0 ? ` (+${pts} pt)` : ""}` : "Did not vote");

      return `
        <div class="rounded-2xl p-3 border-2 flex flex-col gap-2 ${isOut ? "bg-crimson-soft/25 border-crimson" : "bg-cream-low border-ink/10"}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-8 h-8 rounded-full flex items-center justify-center font-headline text-xs font-bold shrink-0 ${isOut ? "bg-crimson text-white" : "bg-teal-pop text-white"}">
                ${p.name.slice(0, 1).toUpperCase()}
              </div>
              <div class="min-w-0">
                <div class="text-sm font-bold text-ink truncate">${p.name}</div>
                <div class="text-[11px] font-bold ${isOut ? "text-crimson" : "text-teal-pop"}">${isOut ? "Outsider" : "Innocent"}</div>
              </div>
            </div>
            <span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold border shrink-0 ${isOut && voters.length > 0 ? "bg-white text-crimson border-crimson/40" : "bg-white text-ink-muted border-ink/15"}">
              ${voters.length} ${voters.length === 1 ? "vote" : "votes"}
            </span>
          </div>
          <div class="text-[11px] font-semibold text-ink-muted truncate">${subText}</div>
        </div>
      `;
    }).join("");

    document.getElementById("outsiderResultAfterRound").innerText = `After Round ${oState.roundNumber}`;
    const sortedLeaders = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));

    document.getElementById("outsiderResultLeaderboard").innerHTML = sortedLeaders.map((p, idx) => {
      const pts = earned[p.id] || 0;
      const isFirst = idx === 0;
      const isSecond = idx === 1;

      const cardStyle = isFirst
        ? "bg-amber-pop border-ink text-ink"
        : isSecond
          ? "bg-white border-teal-pop text-ink"
          : "bg-cream-low border-ink/15 text-ink";

      const deltaBadge = pts > 0
        ? `<span class="rounded-full bg-white text-teal-pop px-2 py-0.5 text-[10px] font-bold border border-ink/15">+${pts}</span>`
        : `<span class="text-[10px] font-bold text-ink-muted">0</span>`;

      return `
        <div class="rounded-2xl border-2 p-3 flex flex-col justify-between gap-2 ${cardStyle}">
          <div class="flex items-center justify-between">
            <span class="rounded-full bg-ink text-white px-2 py-0.5 font-mono text-[10px] font-bold">#${idx + 1}</span>
            ${deltaBadge}
          </div>
          <div>
            <div class="text-xs font-bold truncate">${p.name}</div>
            <div class="font-headline text-xl font-bold mt-0.5">${p.score || 0} pts</div>
          </div>
        </div>
      `;
    }).join("");

    document.getElementById("outsiderResultResetBtn").classList.toggle("hidden", !isHost);
    document.getElementById("outsiderNextRoundBtn").classList.toggle("hidden", !isHost);
    document.getElementById("outsiderResultWaitMsg").classList.toggle("hidden", isHost);
  }

  // Host Controls
  document.getElementById("outsiderStartVoteBtn").classList.toggle("hidden", !(isHost && oState.phase === "questioning"));
  document.getElementById("outsiderRevealBtn").classList.toggle("hidden", !(isHost && oState.phase === "voting"));
  document.getElementById("outsiderResetBtn").classList.toggle("hidden", !isHost);

  // 4. Horizontal Leaderboard
  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));
  document.getElementById("outsiderLeaderboard").innerHTML = sorted.map((p, idx) => `
    <li class="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-cream-low border border-ink/10">
      <span class="font-mono text-xs font-bold text-ink-muted">#${idx + 1}</span>
      <span class="text-xs font-bold text-ink">${p.name}${p.id === myId ? " (You)" : ""}</span>
      <span class="font-mono text-xs font-bold text-teal-pop">${p.score || 0} pts</span>
    </li>
  `).join("");
}