// ============================================
// JanAwaz — Citizen Form Logic
// ============================================

const CAT_LABELS = {
  roads:       "🛣️ Sadak / Pul",
  water:       "💧 Paani / Naali",
  education:   "📚 School / Shiksha",
  health:      "🏥 Swasthya / Aspatal",
  electricity: "⚡ Bijli",
  safety:      "🛡️ Suraksha",
  environment: "🌿 Pradushan",
  other:       "📌 Anya"
};

// ── State ─────────────────────────────────────
const state = {
  category: null,
  urgency:  null
};

// ── Firebase ──────────────────────────────────
let db = null;

function isFirebaseConfigured() {
  const f = CONFIG.FIREBASE || {};
  return f.apiKey && !String(f.apiKey).startsWith("PASTE_");
}

function initFirebase() {
  if (!isFirebaseConfigured()) {
    showToast("Firebase keys missing in config.js — submissions won't save yet.");
    return;
  }
  try {
    firebase.initializeApp(CONFIG.FIREBASE);
    db = firebase.firestore();
    loadCounter();
    loadTopCategories();
  } catch (e) {
    console.warn("Firebase init error:", e);
  }
}

// ── Counter ───────────────────────────────────
async function loadCounter() {
  if (!db) { el("counterText").textContent = "Abhi shuru ho raha hai — pehle awaaz aap ki ho!"; return; }
  try {
    const snap = await db.collection("submissions").get();
    const n = snap.size;
    el("counterText").textContent = n === 0
      ? "Pehli awaaz aap ki ho — abhi koi submission nahi hai!"
      : `${n.toLocaleString("hi-IN")} log apni baat bol chuke hain — aap bhi bolein!`;
  } catch {
    el("counterText").textContent = "Live submissions — aap bhi bolein!";
  }
}

// ── Top categories strip ──────────────────────
async function loadTopCategories() {
  const row = el("statsRow");
  if (!db) { row.innerHTML = `<span class="stat-chip">Data load nahi hua</span>`; return; }
  try {
    const snap = await db.collection("submissions").get();
    const counts = {};
    snap.forEach(doc => {
      const cat = doc.data().category || "other";
      counts[cat] = (counts[cat] || 0) + 1;
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!sorted.length) { row.innerHTML = `<span class="stat-chip">Abhi koi data nahi</span>`; return; }
    row.innerHTML = sorted.map(([cat, n]) =>
      `<span class="stat-chip">${CAT_LABELS[cat] || cat} — ${n}</span>`
    ).join("");
  } catch {
    row.innerHTML = `<span class="stat-chip loading">Load nahi hua</span>`;
  }
}

// ── Category selection ────────────────────────
el("categoryGrid").addEventListener("click", e => {
  const btn = e.target.closest(".cat-btn");
  if (!btn) return;
  document.querySelectorAll(".cat-btn").forEach(b => b.classList.remove("selected"));
  btn.classList.add("selected");
  state.category = btn.dataset.cat;
  validateForm();
});

// ── Urgency selection ─────────────────────────
el("urgencyRow").addEventListener("click", e => {
  const btn = e.target.closest(".urg-btn");
  if (!btn) return;
  document.querySelectorAll(".urg-btn").forEach(b => b.classList.remove("selected"));
  btn.classList.add("selected");
  state.urgency = Number(btn.dataset.urg);
  validateForm();
});

// ── Char counter ──────────────────────────────
el("descInput").addEventListener("input", () => {
  const len = el("descInput").value.length;
  const cc  = el("charCount");
  cc.textContent = len;
  cc.parentElement.className = "char-count" + (len > 480 ? " over" : len > 400 ? " warn" : "");
  validateForm();
});

["localityInput", "districtInput"].forEach(id =>
  el(id).addEventListener("input", validateForm)
);

function validateForm() {
  const ok =
    el("localityInput").value.trim().length > 1 &&
    el("districtInput").value.trim().length > 1 &&
    state.category !== null &&
    el("descInput").value.trim().length >= 10 &&
    el("descInput").value.length <= 500 &&
    state.urgency !== null;
  el("submitBtn").disabled = !ok;
}

// ── Submit ────────────────────────────────────
el("submitBtn").addEventListener("click", async () => {
  const btn = el("submitBtn");
  btn.disabled = true;
  btn.classList.add("loading");
  btn.textContent = "Bhej rahe hain…";

  const submission = {
    id:          `ja_${Date.now()}`,
    createdAt:   new Date().toISOString(),
    name:        el("nameInput").value.trim() || "Anonymous",
    locality:    el("localityInput").value.trim(),
    district:    el("districtInput").value.trim(),
    category:    state.category,
    description: el("descInput").value.trim(),
    urgency:     state.urgency
  };

  try {
    if (db) {
      await db.collection("submissions").doc(submission.id).set(submission);
    } else {
      // Fallback: localStorage for testing without Firebase
      const existing = JSON.parse(localStorage.getItem("ja_submissions") || "[]");
      existing.unshift(submission);
      localStorage.setItem("ja_submissions", JSON.stringify(existing));
    }

    // Show success
    el("formCard").hidden  = true;
    el("successCard").hidden = false;
    el("successCategory").textContent = CAT_LABELS[submission.category] || submission.category;
    el("successId").textContent = submission.id;

    // Reload counter
    await loadCounter();
    await loadTopCategories();

  } catch (err) {
    showToast("Kuch gadbad ho gayi — dobara try karein.");
    console.error(err);
    btn.disabled = false;
    btn.classList.remove("loading");
    btn.textContent = "Apni awaaz bhejein →";
  }
});

// ── Another submission ────────────────────────
el("anotherBtn").addEventListener("click", () => {
  el("formCard").hidden  = false;
  el("successCard").hidden = true;

  // Reset form
  el("nameInput").value     = "";
  el("localityInput").value = "";
  el("districtInput").value = "";
  el("descInput").value     = "";
  el("charCount").textContent = "0";
  document.querySelectorAll(".cat-btn").forEach(b => b.classList.remove("selected"));
  document.querySelectorAll(".urg-btn").forEach(b => b.classList.remove("selected"));
  state.category = null;
  state.urgency  = null;
  el("submitBtn").disabled = true;
  el("submitBtn").textContent = "Apni awaaz bhejein →";
});

// ── Helpers ───────────────────────────────────
function el(id) { return document.getElementById(id); }

let toastTimer;
function showToast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

// ── Init ──────────────────────────────────────
initFirebase();
