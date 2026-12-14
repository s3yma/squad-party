// js/core.js — Tüm oyunların ortak Firebase, ses, ID ve üst menü modülü

const firebaseConfig = {
  apiKey: "AIzaSyC26-WcC6O95AFKZd56bdVdUpZVG-a21XM",
  authDomain: "tabulamaca.firebaseapp.com",
  databaseURL: "https://tabulamaca-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "tabulamaca",
  storageBucket: "tabulamaca.firebasestorage.app",
  messagingSenderId: "169718560378",
  appId: "1:169718560378:web:0714964749ab5134e92dc3",
  measurementId: "G-72861SJX7K"
};

let db = null;
let soundEnabled = localStorage.getItem("squadparty_sound") !== "off";
let audioCtx = null;

export function getMyId() {
  let id = sessionStorage.getItem("squadparty_uid");
  if (!id) {
    id = "p_" + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem("squadparty_uid", id);
  }
  return id;
}

export function setMyId(newId) {
  if (newId) {
    sessionStorage.setItem("squadparty_uid", newId);
  }
}

export function getAudio() {
  if (!soundEnabled) return null;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  } catch (e) {
    return null;
  }
}

export function playSound(type) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudio();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (type === "tick") {
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.06, now);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (type === "correct") {
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      osc.start(now);
      osc.stop(now + 0.18);
    } else if (type === "end") {
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.setValueAtTime(220, now + 0.15);
      gain.gain.setValueAtTime(0.1, now);
      osc.start(now);
      osc.stop(now + 0.35);
    } else {
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.05, now);
      osc.start(now);
      osc.stop(now + 0.08);
    }
  } catch (e) {}
}

export function toggleSound() {
  soundEnabled = !soundEnabled;
  localStorage.setItem("squadparty_sound", soundEnabled ? "on" : "off");
  const onIcon = document.getElementById("soundOnIcon");
  const offIcon = document.getElementById("soundOffIcon");
  if (onIcon) onIcon.classList.toggle("hidden", !soundEnabled);
  if (offIcon) offIcon.classList.toggle("hidden", soundEnabled);
}

export function copyInviteLink() {
  navigator.clipboard.writeText(window.location.href).then(() => {
    document.querySelectorAll(".copy-invite-label").forEach(el => {
      const old = el.innerText;
      el.innerText = "Link Copied! ✓";
      setTimeout(() => { el.innerText = old; }, 1800);
    });
  });
}

function renderNavbar(showBackBtn) {
  const nav = document.getElementById("appNavbar");
  if (!nav) return;

  nav.innerHTML = `
    <header class="w-full border-b border-ink/10 bg-white/80 backdrop-blur sticky top-0 z-30">
      <div class="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <a href="index.html" class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-crimson text-white flex items-center justify-center font-headline font-bold text-lg border-2 border-ink">S</div>
          <div>
            <div class="font-headline font-bold text-base leading-none text-ink">SquadParty</div>
            <div class="text-[11px] font-medium text-ink-muted">English Speaking Games</div>
          </div>
        </a>

        <div class="flex items-center gap-2">
          ${showBackBtn ? `<a href="index.html" class="rounded-full bg-cream-low hover:bg-cream-mid text-ink px-3.5 py-1.5 text-xs font-bold border border-ink/15 transition">← All Games</a>` : ""}
          <div id="connBadge" class="inline-flex items-center gap-1.5 rounded-full bg-cream-low px-3 py-1.5 text-xs font-bold text-ink-muted border border-ink/15">
            <span id="connDot" class="w-2 h-2 rounded-full bg-amber-pop"></span>
            <span id="connText">Connecting...</span>
          </div>
          <button type="button" id="soundToggleBtn" onclick="toggleSound()" aria-label="Toggle Sound"
            class="w-10 h-10 rounded-full bg-white border-2 border-ink/20 flex items-center justify-center hover:bg-cream-mid transition">
            <svg id="soundOnIcon" class="w-5 h-5 ${soundEnabled ? "" : "hidden"}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"/>
            </svg>
            <svg id="soundOffIcon" class="w-5 h-5 ${soundEnabled ? "hidden" : ""}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"/>
            </svg>
          </button>
        </div>
      </div>
    </header>
  `;
}

export function initCore({ showBackBtn = true } = {}) {
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  db = firebase.database();

  renderNavbar(showBackBtn);

  // Canlı bağlantı göstergesi
  db.ref(".info/connected").on("value", (snap) => {
    const online = snap.val() === true;
    const dot = document.getElementById("connDot");
    const text = document.getElementById("connText");
    if (dot) dot.className = `w-2 h-2 rounded-full ${online ? "bg-teal-pop" : "bg-amber-pop"}`;
    if (text) text.innerText = online ? "Online" : "Connecting...";
  });

  window.copyInviteLink = copyInviteLink;
  window.toggleSound = toggleSound;

  return { db, getMyId, setMyId, getAudio, playSound };
}