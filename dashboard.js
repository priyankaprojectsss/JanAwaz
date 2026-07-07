// ============================================
// JanAwaz — MP Dashboard Logic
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

const URG_LABELS = { 3: "🚨 Bahut Zyada", 2: "😟 Zyada", 1: "😐 Thoda" };

let db = null;
let allSubmissions = [];

// ── Firebase ──────────────────────────────────
function isFirebaseConfigured() {
  const f = CONFIG.FIREBASE || {};
  return f.apiKey && !String(f.apiKey).startsWith("PASTE_");
}

function initFirebase() {
  if (!isFirebaseConfigured()) {
    useFallbackData();
    return;
  }
  try {
    firebase.initializeApp(CONFIG.FIREBASE);
    db = firebase.firestore();
    loadAll();
  } catch (e) {
    console.warn("Firebase error:", e);
    useFallbackData();
  }
}

function useFallbackData() {
  // Load from localStorage (populated by the citizen form when Firebase isn't set up)
  const stored = JSON.parse(localStorage.getItem("ja_submissions") || "[]");
  allSubmissions = stored;
  renderAll();
}

async function loadAll() {
  try {
    const snap = await db.collection("submissions").orderBy("createdAt", "desc").get();
    allSubmissions = snap.docs.map(d => d.data());
    renderAll();

    // Live updates
    db.collection("submissions").onSnapshot(s => {
      allSubmissions = s.docs.map(d => d.data()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      renderAll();
    });
  } catch (err) {
    console.warn("Load error:", err);
    useFallbackData();
  }
}

function renderAll() {
  el("totalCount").textContent = allSubmissions.length;
  renderOverview();
  renderSubmissions();
}

// ── Overview ──────────────────────────────────
function renderOverview() {
  // Stat cards
  const total    = allSubmissions.length;
  const highUrg  = allSubmissions.filter(s => s.urgency === 3).length;
  const districts = [...new Set(allSubmissions.map(s => s.district).filter(Boolean))].length;
  const today    = allSubmissions.filter(s => s.createdAt?.startsWith(new Date().toISOString().slice(0,10))).length;

  el("statCards").innerHTML = [
    { num: total,    label: "Total Submissions",   color: "var(--orange)" },
    { num: highUrg,  label: "High Urgency",        color: "var(--red)" },
    { num: districts,label: "Zilas Covered",       color: "var(--blue)" },
    { num: today,    label: "Aaj Ki Submissions",  color: "var(--green)" },
  ].map(s => `
    <div class="stat-card">
      <div class="stat-num" style="color:${s.color}">${s.num}</div>
      <div class="stat-label">${s.label}</div>
    </div>
  `).join("");

  // Category bar chart
  const catCounts = {};
  allSubmissions.forEach(s => {
    catCounts[s.category || "other"] = (catCounts[s.category || "other"] || 0) + 1;
  });
  const maxCat = Math.max(...Object.values(catCounts), 1);
  const sorted = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);

  el("barChart").innerHTML = sorted.length === 0
    ? `<div class="bar-loading">Abhi koi submission nahi hai</div>`
    : sorted.map(([cat, n]) => `
      <div class="bar-row">
        <span class="bar-label">${CAT_LABELS[cat] || cat}</span>
        <div class="bar-track">
          <div class="bar-fill" style="width:${Math.round(n/maxCat*100)}%"></div>
        </div>
        <span class="bar-count">${n}</span>
      </div>
    `).join("");

  // Urgency bars
  const urgCounts = { 3: 0, 2: 0, 1: 0 };
  allSubmissions.forEach(s => { if (urgCounts[s.urgency] !== undefined) urgCounts[s.urgency]++; });
  const maxUrg = Math.max(...Object.values(urgCounts), 1);

  el("urgencyBars").innerHTML = [3, 2, 1].map(u => `
    <div class="urg-row">
      <span class="urg-label">${URG_LABELS[u]}</span>
      <div class="bar-track">
        <div class="bar-fill urg-fill-${u}" style="width:${Math.round(urgCounts[u]/maxUrg*100)}%"></div>
      </div>
      <span class="bar-count">${urgCounts[u]}</span>
    </div>
  `).join("");
}

// ── Submissions list ──────────────────────────
function renderSubmissions(catFilter = "", urgFilter = "") {
  let filtered = allSubmissions;
  if (catFilter) filtered = filtered.filter(s => s.category === catFilter);
  if (urgFilter) filtered = filtered.filter(s => String(s.urgency) === urgFilter);

  const list = el("submissionsList");
  if (!filtered.length) {
    list.innerHTML = `<div class="bar-loading">Is filter ke liye koi submission nahi hai</div>`;
    return;
  }

  list.innerHTML = filtered.map(s => {
    const urgClass = `sub-urg-${s.urgency}`;
    const when = s.createdAt ? new Date(s.createdAt).toLocaleString("hi-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
    return `
      <div class="sub-card">
        <div class="sub-top">
          <span class="sub-cat ${urgClass}">${CAT_LABELS[s.category] || s.category}</span>
          <span class="sub-meta">${URG_LABELS[s.urgency] || "—"}</span>
        </div>
        <div class="sub-locality">${s.locality || "—"}, ${s.district || "—"}</div>
        <div class="sub-desc">${s.description || "—"}</div>
        <div class="sub-time">📅 ${when} · ${s.name || "Anonymous"}</div>
      </div>
    `;
  }).join("");
}

el("categoryFilter").addEventListener("change", () =>
  renderSubmissions(el("categoryFilter").value, el("urgencyFilter").value)
);
el("urgencyFilter").addEventListener("change", () =>
  renderSubmissions(el("categoryFilter").value, el("urgencyFilter").value)
);

// ── AI Priorities (Gemini) ────────────────────
async function generateAiPriorities() {
  const btn = el("refreshAiBtn");
  const list = el("prioritiesList");

  if (!CONFIG.GEMINI_API_KEY || CONFIG.GEMINI_API_KEY.startsWith("PASTE_")) {
    list.innerHTML = `<div class="priority-card">
      <div class="priority-rank">Config needed</div>
      <div class="priority-title">Gemini API key missing</div>
      <div class="priority-reason">Add your Gemini API key in config.js to enable AI priority analysis.</div>
    </div>`;
    return;
  }

  if (!allSubmissions.length) {
    list.innerHTML = `<div class="bar-loading">Koi submissions nahi hain abhi — AI analyze karne ke liye data chahiye.</div>`;
    return;
  }

  btn.disabled = true;
  btn.textContent = "✨ Analyzing…";
  list.innerHTML = `<div class="bar-loading">Gemini submissions analyze kar raha hai…</div>`;

  // Build a compact summary for Gemini (don't send all raw text to save tokens)
  const catCounts = {};
  const highUrgBycat = {};
  allSubmissions.forEach(s => {
    const c = s.category || "other";
    catCounts[c] = (catCounts[c] || 0) + 1;
    if (s.urgency === 3) highUrgBycat[c] = (highUrgBycat[c] || 0) + 1;
  });
  const samples = allSubmissions.slice(0, 20).map(s =>
    `[${s.category}|urgency:${s.urgency}] ${s.district}: "${s.description?.slice(0,120)}"`
  ).join("\n");

  const prompt = `You are an AI assistant helping an Indian Member of Parliament prioritize constituency development work.

Here is a summary of citizen-submitted grievances from the JanAwaz platform:

Category counts: ${JSON.stringify(catCounts)}
High-urgency counts by category: ${JSON.stringify(highUrgBycat)}
Total submissions: ${allSubmissions.length}

Sample submissions (up to 20):
${samples}

Based on frequency, urgency, and likely community impact, generate a prioritized list of the TOP 5 development actions the MP should take.

Respond ONLY with valid JSON — no markdown, no preamble:
{
  "priorities": [
    {
      "rank": 1,
      "title": "Short action title in Hindi or English",
      "category": "category key",
      "reason": "2-3 sentence explanation of why this ranks here, referencing the data",
      "submission_count": <number>
    }
  ]
}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.GEMINI_MODEL}:generateContent?key=${CONFIG.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { response_mime_type: "application/json", temperature: 0.3 }
        })
      }
    );
    if (!res.ok) throw new Error(`Gemini ${res.status}`);
    const data  = await res.json();
    const raw   = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(raw);

    list.innerHTML = parsed.priorities.map(p => `
      <div class="priority-card">
        <div class="priority-rank">#${p.rank} Priority</div>
        <div class="priority-title">${p.title}</div>
        <div class="priority-reason">${p.reason}</div>
        <div class="priority-count">📊 ${p.submission_count} submissions in this category</div>
      </div>
    `).join("");

  } catch (err) {
    list.innerHTML = `<div class="bar-loading">AI analysis fail ho gayi: ${err.message}</div>`;
  }

  btn.disabled = false;
  btn.textContent = "✨ Refresh AI Analysis";
}

el("refreshAiBtn").addEventListener("click", generateAiPriorities);

// Auto-load priorities if key is set
if (CONFIG.GEMINI_API_KEY && !CONFIG.GEMINI_API_KEY.startsWith("PASTE_")) {
  setTimeout(generateAiPriorities, 800);
}

// ── Tab nav ───────────────────────────────────
document.querySelectorAll(".snav-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".snav-btn").forEach(b => b.classList.remove("snav-active"));
    btn.classList.add("snav-active");

    const v = btn.dataset.view;
    el("viewTitle").textContent = { overview: "Overview", submissions: "All Submissions", priorities: "AI Priorities" }[v];
    document.querySelectorAll(".dash-view").forEach(d => d.hidden = true);
    el(`view-${v}`).hidden = false;
  });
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
