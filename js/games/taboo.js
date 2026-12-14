// js/games/taboo.js
import { DEFAULT_CARDS } from '../../data/taboo/cards.js';
import { getMyId as coreGetMyId } from '../core.js';

let myId = coreGetMyId();

let db = null;
let gameRef = null;
let playersRef = null;
let knownRef = null;
let getMyIdFn = coreGetMyId;
let setMyIdFn = null;
let getAudioFn = null;
let playSoundFn = null;

let disconnectRulePhase = null;
let lastEventTs = 0;
let knownWords = {};
let localTimerInterval = null;
let lastTickSec = -1;

let state = {
  players: {},
  teamNameA: "Fire Squad",
  teamNameB: "Mint Squad",
  settings: { roundTime: 60, passLimit: 3, targetScore: 40 },
  scoreA: 0,
  scoreB: 0,
  activeTeam: "A",
  describerIndexA: 0,
  describerIndexB: 0,
  currentDescriberId: null,
  phase: "lobby",
  winner: null,
  roundEndTime: 0,
  pausedTimeLeft: 60,
  passesLeft: 3,
  currentCard: null,
  roundLog: [],
  lastEvent: null
};

function currentUid() {
  myId = typeof getMyIdFn === "function" ? getMyIdFn() : coreGetMyId();
  return myId;
}

function triggerSound(type) {
  if (typeof playSoundFn === "function") {
    playSoundFn(type);
  }
}

export function initTabooGame(deps = {}) {
  db = deps.db;
  getMyIdFn = deps.getMyId || coreGetMyId;
  myId = currentUid();
  setMyIdFn = deps.setMyId || null;
  getAudioFn = deps.getAudio || null;
  playSoundFn = deps.playSound || null;

  gameRef = db.ref("taboo_game");
  playersRef = db.ref("taboo_game/players");
  knownRef = db.ref("taboo_known_words");

  knownRef.on("value", (snap) => {
    knownWords = snap.val() || {};
    renderTaboo();
  });

  gameRef.on("value", (snap) => {
    const val = snap.val();
    if (!val) {
      gameRef.set({
        players: {},
        teamNameA: "Fire Squad",
        teamNameB: "Mint Squad",
        settings: { roundTime: 60, passLimit: 3, targetScore: 40 },
        scoreA: 0,
        scoreB: 0,
        activeTeam: "A",
        describerIndexA: 0,
        describerIndexB: 0,
        phase: "lobby",
        roundEndTime: 0,
        pausedTimeLeft: 60,
        passesLeft: 3
      });
      return;
    }

    state = {
      players: val.players || {},
      teamNameA: val.teamNameA !== undefined ? val.teamNameA : "Fire Squad",
      teamNameB: val.teamNameB !== undefined ? val.teamNameB : "Mint Squad",
      settings: val.settings || { roundTime: 60, passLimit: 3, targetScore: 40 },
      scoreA: val.scoreA || 0,
      scoreB: val.scoreB || 0,
      activeTeam: val.activeTeam || "A",
      describerIndexA: val.describerIndexA || 0,
      describerIndexB: val.describerIndexB || 0,
      currentDescriberId: val.currentDescriberId || null,
      phase: val.phase || "lobby",
      winner: val.winner || null,
      roundEndTime: val.roundEndTime || 0,
      pausedTimeLeft: val.pausedTimeLeft || 60,
      passesLeft: val.passesLeft !== undefined ? val.passesLeft : 3,
      currentCard: val.currentCard || null,
      roundLog: val.roundLog || [],
      lastEvent: val.lastEvent || null
    };

    const uid = currentUid();
    const myRecord = state.players[uid];
    if (myRecord && myRecord.active === false) {
      playersRef.child(uid).update({ active: true });
      setDisconnectRule(state.phase);
    } else if (myRecord && disconnectRulePhase !== state.phase) {
      setDisconnectRule(state.phase);
    }

    if (state.lastEvent && state.lastEvent.ts > lastEventTs) {
      lastEventTs = state.lastEvent.ts;
      triggerSound(state.lastEvent.type);
      flashCard(state.lastEvent.type);
    }

    syncLocalTimer();
    renderTaboo();
  });
}

export function onTabooConnectionChange(connected) {
  const joinA = document.getElementById("joinABtn");
  const joinB = document.getElementById("joinBBtn");
  if (joinA) joinA.disabled = !connected;
  if (joinB) joinB.disabled = !connected;

  if (connected && playersRef) {
    const uid = currentUid();
    const me = (state.players || {})[uid];
    if (me) {
      playersRef.child(uid).update({ active: true });
      setDisconnectRule(state.phase);
    }
  }
}

function getPlayersArray() {
  const obj = state.players || {};
  return Object.keys(obj)
    .map(k => ({ id: k, ...obj[k] }))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}

function getHostId() {
  const active = getPlayersArray().filter(p => p.active !== false);
  return active.length > 0 ? active[0].id : null;
}

function amIHost() {
  const hostId = getHostId();
  return !hostId || hostId === currentUid();
}

function getTeamName(team) {
  if (team === "A") return (state.teamNameA || "").trim() || "Fire Squad";
  return (state.teamNameB || "").trim() || "Mint Squad";
}

function getNextDescriber(playersArr, team) {
  const teamPlayers = playersArr.filter(p => p.team === team && p.active !== false);
  if (teamPlayers.length === 0) return null;
  const idx = team === "A" ? state.describerIndexA : state.describerIndexB;
  return teamPlayers[idx % teamPlayers.length];
}

function pickRandomCard() {
  let available = DEFAULT_CARDS.filter(c => !knownWords[c.word]);
  if (available.length === 0) {
    knownRef.remove();
    knownWords = {};
    available = [...DEFAULT_CARDS];
  }
  return available[Math.floor(Math.random() * available.length)];
}

function setDisconnectRule(phase) {
  const uid = currentUid();
  const me = (state.players || {})[uid];
  if (!me || !playersRef) return;
  disconnectRulePhase = phase;
  const myRef = playersRef.child(uid);
  myRef.onDisconnect().cancel().then(() => {
    if (phase === "lobby") {
      myRef.onDisconnect().remove();
    } else {
      myRef.onDisconnect().update({ active: false });
    }
  });
}

function flashCard(type) {
  const el = document.getElementById("cardContainer");
  if (!el) return;
  el.classList.remove("flash-correct", "flash-taboo", "flash-pass");
  if (["correct", "taboo", "pass"].includes(type)) {
    void el.offsetWidth;
    el.classList.add("flash-" + type);
    setTimeout(() => el.classList.remove("flash-" + type), 300);
  }
}

export function clearNameError() {
  const input = document.getElementById("playerNameInput");
  const hint = document.getElementById("nameHint");
  if (input) input.classList.remove("border-crimson", "bg-crimson-soft/40");
  if (hint) {
    hint.innerText = "Type your name, then click a team on the right.";
    hint.classList.remove("text-crimson", "font-bold");
    hint.classList.add("text-ink-muted");
  }
}

function syncLocalTimer() {
  clearInterval(localTimerInterval);
  if (state.phase !== "playing") return;

  const tick = () => {
    const left = Math.max(0, Math.ceil((state.roundEndTime - Date.now()) / 1000));
    updateTimerUI(left);

    if (left > 0 && left <= 5 && left !== lastTickSec) {
      lastTickSec = left;
      triggerSound("tick");
    }
    if (left <= 0 && amIHost() && state.phase === "playing") {
      clearInterval(localTimerInterval);
      endRound();
    }
  };

  tick();
  localTimerInterval = setInterval(tick, 250);
}

function updateTimerUI(left) {
  const timerEl = document.getElementById("timerDisplay");
  const bar = document.getElementById("progressBar");
  if (!timerEl || !bar) return;
  timerEl.innerText = left;
  const pct = Math.max(0, (left / state.settings.roundTime) * 100);
  bar.style.width = pct + "%";
  bar.className = "h-full transition-all duration-200 " + (left <= 10 ? "bg-crimson" : "bg-teal-pop");
}

// --- ACTIONS ---
export function joinTeam(team) {
  if (typeof getAudioFn === "function") getAudioFn();

  const inputEl = document.getElementById("playerNameInput");
  const hint = document.getElementById("nameHint");
  const name = inputEl ? inputEl.value.trim() : "";

  if (!name) {
    if (inputEl) {
      inputEl.classList.add("border-crimson", "bg-crimson-soft/40");
      inputEl.focus();
    }
    if (hint) {
      hint.innerText = "Please enter your name first!";
      hint.classList.add("text-crimson", "font-bold");
    }
    return;
  }

  clearNameError();
  if (inputEl) inputEl.value = name;
  if (!playersRef) return;

  const uid = currentUid();
  const existing = state.players && state.players[uid];
  disconnectRulePhase = null;

  playersRef.child(uid).set({
    name,
    team,
    active: true,
    joinedAt: (existing && existing.joinedAt) || Date.now()
  }).then(() => setDisconnectRule(state.phase));
}

export function reclaimSeat(oldId) {
  if (typeof getAudioFn === "function") getAudioFn();
  if (typeof setMyIdFn === "function") setMyIdFn(oldId);
  myId = oldId;
  disconnectRulePhase = null;
  playersRef.child(oldId).update({ active: true }).then(() => {
    setDisconnectRule(state.phase);
    renderTaboo();
  });
}

export function lateJoinTeam(team) {
  if (typeof getAudioFn === "function") getAudioFn();
  const inputEl = document.getElementById("lateNameInput");
  const name = inputEl ? inputEl.value.trim() : "";
  if (!name) {
    if (inputEl) {
      inputEl.classList.add("border-crimson", "bg-crimson-soft/40");
      inputEl.focus();
    }
    return;
  }
  inputEl.classList.remove("border-crimson", "bg-crimson-soft/40");
  if (!playersRef) return;

  const uid = currentUid();
  disconnectRulePhase = null;
  playersRef.child(uid).set({
    name,
    team,
    active: true,
    joinedAt: Date.now()
  }).then(() => setDisconnectRule(state.phase));
}

export function renameTeam(team, value) {
  if (state.phase !== "lobby" || !gameRef) return;
  const clean = value.slice(0, 18);
  gameRef.update(team === "A" ? { teamNameA: clean } : { teamNameB: clean });
}

export function finalizeTeamName(team, el) {
  const fallback = team === "A" ? "Fire Squad" : "Mint Squad";
  if (!el.value.trim()) {
    el.value = fallback;
    renameTeam(team, fallback);
  }
}

export function setSetting(key, val) {
  if (!amIHost() || !db) return;
  db.ref("taboo_game/settings/" + key).set(val);
}

export function shuffleTeams() {
  if (!amIHost() || !playersRef) return;
  const list = getPlayersArray().filter(p => p.active !== false);
  if (list.length < 2) return;
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  const updates = {};
  list.forEach((p, idx) => { updates[p.id + "/team"] = idx % 2 === 0 ? "A" : "B"; });
  playersRef.update(updates);
}

export function kickPlayer(id) {
  if (!amIHost() || id === currentUid() || !playersRef) return;
  playersRef.child(id).remove();
}

export function startRound() {
  if (state.phase === "game_over") { returnToLobby(); return; }
  if (!gameRef) return;

  const teamPlayers = getPlayersArray().filter(p => p.team === state.activeTeam && p.active !== false);
  if (teamPlayers.length === 0) {
    alert(getTeamName(state.activeTeam) + " needs at least 1 active player!");
    return;
  }

  const idx = state.activeTeam === "A" ? state.describerIndexA : state.describerIndexB;
  const describer = teamPlayers[idx % teamPlayers.length];
  lastTickSec = -1;

  gameRef.update({
    teamNameA: getTeamName("A"),
    teamNameB: getTeamName("B"),
    describerIndexA: state.activeTeam === "A" ? state.describerIndexA + 1 : state.describerIndexA,
    describerIndexB: state.activeTeam === "B" ? state.describerIndexB + 1 : state.describerIndexB,
    currentDescriberId: describer.id,
    phase: "playing",
    roundEndTime: Date.now() + (state.settings.roundTime * 1000),
    passesLeft: state.settings.passLimit,
    roundLog: [],
    currentCard: pickRandomCard(),
    lastEvent: null
  });
}

function endRound() {
  if (!gameRef) return;
  const reachedTarget = state.scoreA >= state.settings.targetScore || state.scoreB >= state.settings.targetScore;
  gameRef.update({
    phase: reachedTarget ? "game_over" : "round_over",
    winner: reachedTarget ? (state.scoreA >= state.scoreB ? getTeamName("A") : getTeamName("B")) : null,
    activeTeam: reachedTarget ? state.activeTeam : (state.activeTeam === "A" ? "B" : "A"),
    lastEvent: { type: "end", ts: Date.now() }
  });
}

export function togglePause() {
  if (!amIHost() || !gameRef) return;
  if (state.phase === "playing") {
    const left = Math.max(1, Math.ceil((state.roundEndTime - Date.now()) / 1000));
    gameRef.update({ phase: "paused", pausedTimeLeft: left });
  } else if (state.phase === "paused") {
    gameRef.update({ phase: "playing", roundEndTime: Date.now() + (state.pausedTimeLeft * 1000) });
  }
}

export function returnToLobby() {
  if (!amIHost() || !gameRef) return;
  const updates = {};
  getPlayersArray().forEach(p => {
    if (p.active === false) updates["players/" + p.id] = null;
  });
  Object.assign(updates, {
    scoreA: 0,
    scoreB: 0,
    activeTeam: "A",
    describerIndexA: 0,
    describerIndexB: 0,
    phase: "lobby",
    winner: null,
    roundLog: [],
    lastEvent: null
  });
  gameRef.update(updates);
}

export function handleAction(action) {
  if (state.phase !== "playing" || !state.currentCard || !gameRef) return;
  if (action === "pass" && state.passesLeft <= 0) return;

  const pts = state.currentCard.pts || 1;
  const log = [{ word: state.currentCard.word, status: action, pts }, ...(state.roundLog || [])];
  const updates = {
    roundLog: log,
    currentCard: pickRandomCard(),
    lastEvent: { type: action, ts: Date.now() }
  };

  if (action === "correct") {
    if (state.activeTeam === "A") updates.scoreA = state.scoreA + pts;
    else updates.scoreB = state.scoreB + pts;
    if (knownRef) knownRef.child(state.currentCard.word).set(true);
  } else if (action === "taboo") {
    if (state.activeTeam === "A") updates.scoreA = state.scoreA - 1;
    else updates.scoreB = state.scoreB - 1;
  } else if (action === "pass") {
    if (state.settings.passLimit < 99) updates.passesLeft = state.passesLeft - 1;
  }

  gameRef.update(updates);
}

function getInitials(name) {
  return (name || "P").split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}

function renderDiffBadge(pts) {
  const badge = document.getElementById("diffBadge");
  if (!badge) return;
  if (!pts) { badge.classList.add("hidden"); return; }
  badge.classList.remove("hidden");
  if (pts === 1) {
    badge.innerText = "EASY • +1 PT";
    badge.className = "inline-block mb-2 px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-teal-soft text-teal-pop border border-ink/25";
  } else if (pts === 2) {
    badge.innerText = "MEDIUM • +2 PTS";
    badge.className = "inline-block mb-2 px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-pop text-ink border border-ink/25";
  } else {
    badge.innerText = "HARD • +3 PTS";
    badge.className = "inline-block mb-2 px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-white text-crimson border border-ink/25";
  }
}

export function renderTaboo() {
  const root = document.getElementById("tabooApp");
  const rejoinOverlay = document.getElementById("rejoinOverlay");

  if (!root || root.classList.contains("hidden")) {
    if (rejoinOverlay) rejoinOverlay.classList.add("hidden");
    return;
  }

  const uid = currentUid();
  const inLobby = state.phase === "lobby";
  document.getElementById("lobbyView").classList.toggle("hidden", !inLobby);
  document.getElementById("gameView").classList.toggle("hidden", inLobby);

  const isHost = amIHost();
  const hostId = getHostId();
  const nameA = getTeamName("A");
  const nameB = getTeamName("B");
  const playersArr = getPlayersArray();

  const inputA = document.getElementById("teamNameInputA");
  const inputB = document.getElementById("teamNameInputB");
  if (document.activeElement !== inputA) inputA.value = state.teamNameA;
  if (document.activeElement !== inputB) inputB.value = state.teamNameB;

  document.getElementById("joinABtn").innerText = `Join ${nameA}`;
  document.getElementById("joinBBtn").innerText = `Join ${nameB}`;

  document.getElementById("badgeTime").innerText = state.settings.roundTime + "s";
  document.getElementById("badgePass").innerText = state.settings.passLimit >= 99 ? "Unlimited" : state.settings.passLimit + " Passes";
  document.getElementById("badgeTarget").innerText = state.settings.targetScore + " pts";

  document.querySelectorAll(".opt-time").forEach(btn => {
    const active = parseInt(btn.dataset.val, 10) === state.settings.roundTime;
    btn.className = "opt-time rounded-full py-1.5 text-xs font-bold border-2 transition " +
      (active ? "bg-crimson text-white border-ink" : "bg-cream-mid text-ink border-ink/15 hover:bg-cream-low");
    btn.disabled = !isHost;
  });
  document.querySelectorAll(".opt-pass").forEach(btn => {
    const active = parseInt(btn.dataset.val, 10) === state.settings.passLimit;
    btn.className = "opt-pass rounded-full py-1.5 text-xs font-bold border-2 transition " +
      (active ? "bg-teal-pop text-white border-ink" : "bg-cream-mid text-ink border-ink/15 hover:bg-cream-low");
    btn.disabled = !isHost;
  });
  document.querySelectorAll(".opt-target").forEach(btn => {
    const active = parseInt(btn.dataset.val, 10) === state.settings.targetScore;
    btn.className = "opt-target rounded-full py-1.5 text-xs font-bold border-2 transition " +
      (active ? "bg-amber-pop text-ink border-ink" : "bg-cream-mid text-ink border-ink/15 hover:bg-cream-low");
    btn.disabled = !isHost;
  });

  const teamA = playersArr.filter(p => p.team === "A");
  const teamB = playersArr.filter(p => p.team === "B");
  document.getElementById("countA").innerText = `${teamA.length} Player${teamA.length === 1 ? "" : "s"}`;
  document.getElementById("countB").innerText = `${teamB.length} Player${teamB.length === 1 ? "" : "s"}`;

  const renderTeamList = (arr, colorClass) => {
    if (arr.length === 0) {
      return `<li class="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink/20 py-4 text-sm font-semibold text-ink-muted">
        Waiting for players...
      </li>`;
    }
    return arr.map(p => `
      <li class="flex items-center justify-between gap-2 rounded-xl bg-cream-low px-3 py-2 border border-ink/10">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-full ${colorClass} text-white flex items-center justify-center font-headline text-xs font-bold shrink-0">${getInitials(p.name)}</div>
          <span class="font-bold text-sm truncate">${p.name}${p.id === uid ? " (You)" : ""}</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          ${p.id === hostId ? `<span class="rounded-full bg-amber-pop text-ink px-2.5 py-0.5 text-[11px] font-bold">Host</span>` : `<span class="text-xs font-bold text-teal-pop">Ready</span>`}
          ${isHost && p.id !== uid ? `<button onclick="kickPlayer('${p.id}')" class="text-xs font-bold text-ink-muted hover:text-crimson">✕</button>` : ""}
        </div>
      </li>
    `).join("");
  };

  document.getElementById("listA").innerHTML = renderTeamList(teamA, "bg-crimson");
  document.getElementById("listB").innerHTML = renderTeamList(teamB, "bg-teal-pop");

  const freshCount = DEFAULT_CARDS.filter(c => !knownWords[c.word]).length;
  const passText = state.settings.passLimit >= 99 ? "∞ Pass" : `${state.settings.passLimit} Pass`;
  document.getElementById("lobbySummaryText").innerText =
    `${playersArr.length} players · ${freshCount} fresh cards left · ${state.settings.roundTime}s / ${passText}`;
  document.getElementById("shuffleBtn").classList.toggle("hidden", !isHost);

  if (inLobby) {
    if (rejoinOverlay) rejoinOverlay.classList.add("hidden");
    return;
  }

  const me = state.players[uid];
  const needsRejoin = !me;
  if (rejoinOverlay) rejoinOverlay.classList.toggle("hidden", !needsRejoin);

  if (needsRejoin) {
    document.getElementById("lateJoinABtn").innerText = `Join ${nameA}`;
    document.getElementById("lateJoinBBtn").innerText = `Join ${nameB}`;
    const inactivePlayers = playersArr.filter(p => p.active === false);
    const seatsBox = document.getElementById("inactiveSeatsBox");
    seatsBox.classList.toggle("hidden", inactivePlayers.length === 0);
    if (inactivePlayers.length > 0) {
      document.getElementById("inactiveSeatsList").innerHTML = inactivePlayers.map(p => {
        const tName = getTeamName(p.team);
        const btnColor = p.team === "A"
          ? "border-crimson text-crimson hover:bg-crimson hover:text-white"
          : "border-teal-pop text-teal-pop hover:bg-teal-pop hover:text-white";
        return `<button type="button" onclick="reclaimSeat('${p.id}')" class="w-full flex items-center justify-between px-4 py-2.5 rounded-xl border-2 ${btnColor} font-bold text-sm transition">
          <span>Continue as ${p.name}</span>
          <span class="text-xs opacity-80">${tName}</span>
        </button>`;
      }).join("");
    }
    document.getElementById("mainWord").innerText = "???";
    document.getElementById("tabooWords").innerHTML = "<li>Join a team to see the game.</li>";
    return;
  }

  document.getElementById("scoreNameA").innerText = nameA;
  document.getElementById("scoreNameB").innerText = nameB;
  document.getElementById("scoreA").innerText = state.scoreA;
  document.getElementById("scoreB").innerText = state.scoreB;
  document.getElementById("scoreBoxA").classList.toggle("ring-4", state.activeTeam === "A");
  document.getElementById("scoreBoxA").classList.toggle("ring-crimson", state.activeTeam === "A");
  document.getElementById("scoreBoxB").classList.toggle("ring-4", state.activeTeam === "B");
  document.getElementById("scoreBoxB").classList.toggle("ring-teal-pop", state.activeTeam === "B");

  if (state.phase === "paused") updateTimerUI(state.pausedTimeLeft);
  else if (state.phase !== "playing") updateTimerUI(0);

  document.getElementById("passLabel").innerText = state.settings.passLimit >= 99 ? "Pass: ∞" : `Pass: ${state.passesLeft}`;

  const describer = state.players[state.currentDescriberId];
  const upcomingDescriber = getNextDescriber(playersArr, state.activeTeam);
  const teamName = getTeamName(state.activeTeam);
  const isPlaying = state.phase === "playing" || state.phase === "paused";
  const activeTeamBg = state.activeTeam === "A" ? "bg-crimson text-white" : "bg-teal-pop text-white";

  const turnSubEl = document.getElementById("turnSubLabel");
  const bigNameEl = document.getElementById("describerBigName");
  const teamBadgeEl = document.getElementById("turnTeamBadge");
  const roleBanner = document.getElementById("roleBanner");
  const descCtrl = document.getElementById("describerControls");
  const watchCtrl = document.getElementById("watcherControls");
  const nextBtn = document.getElementById("nextRoundBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const lobbyBtn = document.getElementById("backToLobbyBtn");
  const logBox = document.getElementById("roundLogBox");
  const cardHeader = document.getElementById("cardHeader");

  roleBanner.classList.add("hidden");
  descCtrl.classList.add("hidden");
  watchCtrl.classList.add("hidden");
  renderDiffBadge(null);
  nextBtn.classList.toggle("hidden", isPlaying);
  pauseBtn.classList.toggle("hidden", !(isHost && isPlaying));
  pauseBtn.innerText = state.phase === "paused" ? "Resume" : "Pause";
  lobbyBtn.classList.toggle("hidden", !isHost);
  cardHeader.className = (state.activeTeam === "A" ? "bg-crimson" : "bg-teal-pop") + " text-white py-5 px-6 text-center border-b-2 border-ink";
  teamBadgeEl.className = "inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-bold " + activeTeamBg;
  teamBadgeEl.innerText = teamName;

  if (state.phase === "game_over") {
    turnSubEl.innerText = "Game Over";
    bigNameEl.innerText = state.winner + " Wins!";
    document.getElementById("mainWord").innerText = state.winner + " WINS!";
    document.getElementById("tabooWords").innerHTML = `<li>Final Score: ${nameA} ${state.scoreA} – ${state.scoreB} ${nameB}</li>`;
    nextBtn.innerText = "Back to Lobby";
    logBox.classList.toggle("hidden", state.roundLog.length === 0);
  } else if (state.phase === "round_over") {
    const upName = upcomingDescriber ? (upcomingDescriber.id === uid ? `YOU (${upcomingDescriber.name})` : upcomingDescriber.name) : "-";
    turnSubEl.innerText = "Up Next to Describe";
    bigNameEl.innerText = upName;
    document.getElementById("mainWord").innerText = "TIME'S UP!";
    document.getElementById("tabooWords").innerHTML = `<li>Next up: <b>${upName}</b> (${teamName})</li>`;
    nextBtn.innerText = `Start ${teamName}'s Round`;
    logBox.classList.toggle("hidden", state.roundLog.length === 0);
  } else if (state.phase === "paused") {
    const descName = describer ? (describer.id === uid ? `YOU (${describer.name})` : describer.name) : "-";
    turnSubEl.innerText = "Paused — Describing";
    bigNameEl.innerText = descName;
    document.getElementById("mainWord").innerText = "GAME PAUSED";
    document.getElementById("tabooWords").innerHTML = "<li>Waiting for Host to resume...</li>";
    logBox.classList.add("hidden");
  } else if (state.phase === "playing" && state.currentCard) {
    logBox.classList.add("hidden");
    const isDescriber = uid === state.currentDescriberId;
    const isSameTeam = me && me.team === state.activeTeam;
    const pts = state.currentCard.pts || 1;
    const descName = describer ? (isDescriber ? `YOU (${describer.name})` : describer.name) : "-";

    turnSubEl.innerText = "Now Describing";
    bigNameEl.innerText = descName;

    if (isDescriber) {
      roleBanner.innerText = "Your Turn — Describe the Word!";
      roleBanner.className = "text-center py-2 px-4 rounded-full font-headline font-bold text-sm uppercase tracking-wider border-2 border-ink bg-teal-soft text-teal-pop";
      renderDiffBadge(pts);
      document.getElementById("mainWord").innerText = state.currentCard.word;
      document.getElementById("tabooWords").innerHTML = state.currentCard.taboo.map(w => `<li>${w}</li>`).join("");
      document.getElementById("correctBtnLabel").innerText = `Correct +${pts}`;
      descCtrl.classList.remove("hidden");
      document.getElementById("passBtn").disabled = state.passesLeft <= 0;
    } else if (!isSameTeam) {
      roleBanner.innerText = "Opposing Team — Watch for Taboo Words!";
      roleBanner.className = "text-center py-2 px-4 rounded-full font-headline font-bold text-sm uppercase tracking-wider border-2 border-ink bg-crimson-soft text-crimson";
      renderDiffBadge(pts);
      document.getElementById("mainWord").innerText = state.currentCard.word;
      document.getElementById("tabooWords").innerHTML = state.currentCard.taboo.map(w => `<li>${w}</li>`).join("");
      watchCtrl.classList.remove("hidden");
    } else {
      roleBanner.innerText = "Your Team — Guess the Word!";
      roleBanner.className = "text-center py-2 px-4 rounded-full font-headline font-bold text-sm uppercase tracking-wider border-2 border-ink bg-amber-pop text-ink";
      renderDiffBadge(pts);
      document.getElementById("mainWord").innerText = "???";
      document.getElementById("tabooWords").innerHTML = `<li>Listen to <b>${describer ? describer.name : "your teammate"}</b> and guess!</li>`;
    }
  }

  if (state.roundLog.length > 0) {
    document.getElementById("roundLogList").innerHTML = state.roundLog.map(item => {
      const color = item.status === "correct" ? "text-teal-pop" : item.status === "taboo" ? "text-crimson" : "text-amber-ink";
      const label = item.status === "correct" ? `CORRECT (+${item.pts || 1})` : item.status === "taboo" ? "TABOO (-1)" : "PASS";
      return `<li class="flex justify-between py-1 border-b border-ink/10"><span>${item.word}</span><span class="${color} font-bold">${label}</span></li>`;
    }).join("");
  }

  document.getElementById("rosterTitleA").innerText = nameA;
  document.getElementById("rosterTitleB").innerText = nameB;
  document.getElementById("rosterCountA").innerText = teamA.length;
  document.getElementById("rosterCountB").innerText = teamB.length;

  const renderRoster = (arr, teamKey) => {
    if (arr.length === 0) return `<li class="text-xs text-ink-muted py-2 text-center">No players</li>`;
    return arr.map(p => {
      const isCurrent = isPlaying && p.id === state.currentDescriberId;
      const isUpNext = state.phase === "round_over" && upcomingDescriber && p.id === upcomingDescriber.id;
      const isInactive = p.active === false;

      let rowStyle = "bg-cream-low border-ink/10 text-ink";
      let badgeHtml = "";

      if (isInactive) {
        rowStyle = "bg-cream-mid/60 border-ink/10 text-ink-muted opacity-55 line-through";
        badgeHtml = `<span class="text-[10px] font-bold uppercase text-ink-muted">Inactive</span>`;
      } else if (isCurrent) {
        rowStyle = teamKey === "A"
          ? "bg-crimson-soft border-crimson text-ink font-bold"
          : "bg-teal-soft border-teal-pop text-ink font-bold";
        badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${teamKey === "A" ? "bg-crimson text-white" : "bg-teal-pop text-white"}">Describing</span>`;
      } else if (isUpNext) {
        rowStyle = "bg-amber-pop/25 border-amber-pop text-ink font-bold";
        badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-pop text-ink">Up Next</span>`;
      }

      return `<li class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${rowStyle}">
        <span class="truncate font-semibold">${p.name}${p.id === uid ? " (You)" : ""}</span>
        ${badgeHtml}
      </li>`;
    }).join("");
  };

  document.getElementById("rosterListA").innerHTML = renderRoster(teamA, "A");
  document.getElementById("rosterListB").innerHTML = renderRoster(teamB, "B");
}