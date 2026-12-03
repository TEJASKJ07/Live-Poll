import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getDatabase, ref, get, set, update, onValue } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { FIREBASE_CONFIG } from "./firebase-config.js";
import { computePollTallies } from "./poll-utils.js";

const $ = id => document.getElementById(id);
const app = initializeApp(FIREBASE_CONFIG);
const db = getDatabase(app);

let adminSecret = sessionStorage.getItem("pv_admin_secret") || "";
let questions = JSON.parse(localStorage.getItem("pv_admin_queue") || "null") || [
    {
        id: 1,
        round: "Round 1",
        status: "Draft",
        hasTimer: false,
        durationSec: 45,
        allowMultiple: false,
        title: "New question",
        options: [
            { id: "a", name: "Option A", studio: "" },
            { id: "b", name: "Option B", studio: "" }
        ]
    }
];
let activeQuestionId = questions[0]?.id || null;
let livePoll = null;
let liveVotes = {};

async function verifySecret(secret) {
    try {
        const snap = await get(ref(db, `admin_gate/${secret}`));
        return snap.exists() && snap.val() === true;
    } catch {
        return false;
    }
}

async function unlock(secret) {
    const ok = await verifySecret(secret);
    $("admin-error").hidden = ok;
    if (!ok) return;

    adminSecret = secret;
    sessionStorage.setItem("pv_admin_secret", secret);
    $("admin-gate").hidden = true;
    $("admin-app").hidden = false;
    listenRealtime();
    renderAll();
}

$("admin-login-form").addEventListener("submit", async e => {
    e.preventDefault();
    const pwd = $("admin-password").value.trim();
    if (pwd) await unlock(pwd);
});

if (adminSecret) unlock(adminSecret);

function listenRealtime() {
    onValue(ref(db, "activePoll"), snap => {
        livePoll = snap.val();
        renderAdminResults();
    });
    onValue(ref(db, "votes"), snap => {
        liveVotes = snap.val() || {};
        renderAdminResults();
    });
}

function activeQ() {
    return questions.find(q => q.id === activeQuestionId) || questions[0] || null;
}

function save() {
    localStorage.setItem("pv_admin_queue", JSON.stringify(questions));
}

function syncTimerRow(enabled) {
    $("toggle-timer").checked = !!enabled;
    $("duration-row").hidden = !enabled;
}

$("toggle-timer").addEventListener("change", () => {
    const q = activeQ();
    if (!q) return;
    q.hasTimer = $("toggle-timer").checked;
    save();
    syncTimerRow(q.hasTimer);
});

$("toggle-multi").addEventListener("change", () => {
    const q = activeQ();
    if (!q) return;
    q.allowMultiple = $("toggle-multi").checked;
    save();
    renderQueue();
});

$("inp-duration").addEventListener("input", () => {
    const q = activeQ();
    if (!q) return;
    q.durationSec = Math.max(5, Number($("inp-duration").value || 45));
    save();
});

$("inp-title").addEventListener("input", () => {
    const q = activeQ();
    if (!q) return;
    q.title = $("inp-title").value;
    save();
    renderQueue();
});

$("inp-round").addEventListener("input", () => {
    const q = activeQ();
    if (!q) return;
    q.round = $("inp-round").value;
    save();
    renderQueue();
});

$("add-q-btn").addEventListener("click", () => {
    const id = Date.now();
    questions.push({
        id,
        round: `Round ${questions.length + 1}`,
        status: "Draft",
        hasTimer: false,
        durationSec: 45,
        allowMultiple: false,
        title: "New question",
        options: [
            { id: "a", name: "Option A", studio: "" },
            { id: "b", name: "Option B", studio: "" }
        ]
    });
    activeQuestionId = id;
    save();
    renderAll();
});

$("add-opt-btn").addEventListener("click", () => {
    const q = activeQ();
    if (!q) return;
    q.options.push({
        id: String.fromCharCode(97 + q.options.length),
        name: `Option ${q.options.length + 1}`,
        studio: ""
    });
    save();
    renderOptions();
});

$("push-live-btn").addEventListener("click", async () => {
    const q = activeQ();
    if (!q) return;

    const hasTimer = !!q.hasTimer;
    const durationSec = Math.max(5, Number(q.durationSec || 45));
    const now = Date.now();

    questions.forEach(item => { if (item.status === "Live") item.status = "Closed"; });
    q.status = "Live";
    save();

    await set(ref(db, "activePoll"), {
        pollId: "poll_" + now,
        round: q.round,
        question: q.title,
        status: "OPEN",
        hasTimer,
        allowMultiple: !!q.allowMultiple,
        options: q.options,
        openedAt: now,
        expiresAt: hasTimer ? now + durationSec * 1000 : null
    });

    renderAll();
});

$("lock-poll-btn").addEventListener("click", async () => {
    if (!livePoll) return;
    await update(ref(db, "activePoll"), { status: "LOCKED" });
    const q = activeQ();
    if (q) q.status = "Closed";
    save();
    renderAll();
});

$("clear-votes-btn").addEventListener("click", async () => {
    await set(ref(db, "votes"), null);
});

function moveQ(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= questions.length) return;
    const [item] = questions.splice(idx, 1);
    questions.splice(target, 0, item);
    save();
    renderQueue();
}

function deleteQ(idx) {
    if (questions.length <= 1) return;
    const [removed] = questions.splice(idx, 1);
    if (removed.id === activeQuestionId) {
        activeQuestionId = questions[Math.max(0, idx - 1)].id;
    }
    save();
    renderAll();
}

function renderQueue() {
    $("q-count").textContent = questions.length;
    const list = $("q-list");
    list.innerHTML = questions.map((q, idx) => `
    <div class="q-item ${q.id === activeQuestionId ? "active" : ""}" data-id="${q.id}">
      <div style="min-width:0; flex:1;">
        <div class="q-meta">${q.round} · ${q.status}${q.allowMultiple ? " · Multi" : ""}</div>
        <div class="q-title">${q.title}</div>
      </div>
      <div class="q-controls">
        <button type="button" class="icon-btn" data-up="${idx}" ${idx === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
        <button type="button" class="icon-btn" data-down="${idx}" ${idx === questions.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
        <button type="button" class="icon-btn del" data-del="${idx}" ${questions.length <= 1 ? "disabled" : ""} aria-label="Delete">✕</button>
      </div>
    </div>
  `).join("");

    list.querySelectorAll(".q-item").forEach(el => {
        el.addEventListener("click", e => {
            if (e.target.closest("button")) return;
            activeQuestionId = Number(el.dataset.id);
            renderAll();
        });
    });
    list.querySelectorAll("[data-up]").forEach(b => b.addEventListener("click", () => moveQ(Number(b.dataset.up), -1)));
    list.querySelectorAll("[data-down]").forEach(b => b.addEventListener("click", () => moveQ(Number(b.dataset.down), 1)));
    list.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => deleteQ(Number(b.dataset.del))));
}

function renderOptions() {
    const q = activeQ();
    const list = $("opt-list");
    if (!q) {
        list.innerHTML = "";
        return;
    }

    list.innerHTML = q.options.map((o, idx) => `
    <div class="opt-row">
      <input class="opt-name" type="text" data-name="${idx}" value="${o.name}" placeholder="Option">
      <input class="opt-sub" type="text" data-sub="${idx}" value="${o.studio || ""}" placeholder="Subtitle">
      <button type="button" class="icon-btn del" data-del-opt="${idx}" ${q.options.length <= 2 ? "disabled" : ""} aria-label="Remove">✕</button>
    </div>
  `).join("");

    list.querySelectorAll("[data-name]").forEach(i => i.addEventListener("input", () => {
        q.options[Number(i.dataset.name)].name = i.value;
        save();
    }));
    list.querySelectorAll("[data-sub]").forEach(i => i.addEventListener("input", () => {
        q.options[Number(i.dataset.sub)].studio = i.value;
        save();
    }));
    list.querySelectorAll("[data-del-opt]").forEach(b => b.addEventListener("click", () => {
        if (q.options.length <= 2) return;
        q.options.splice(Number(b.dataset.delOpt), 1);
        save();
        renderOptions();
    }));
}

function renderAdminResults() {
    const container = $("admin-results");
    if (!livePoll?.options) {
        container.innerHTML = `<div class="field-row"><span style="color:var(--label2);font-size:15px;">No active poll</span></div>`;
        return;
    }

    const { total, counts, max } = computePollTallies(livePoll.options, liveVotes[livePoll.pollId]);

    container.innerHTML = livePoll.options.map(o => {
        const count = counts[o.id] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const isLead = total > 0 && count === max;
        return `
      <div class="result ${isLead ? "lead" : ""}">
        <div class="line">
          <span class="name">${o.name}</span>
          <span class="pct tnum">${pct}%</span>
        </div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>
    `;
    }).join("");
}

function renderAll() {
    const q = activeQ();
    if (!q) return;
    $("inp-title").value = q.title;
    $("inp-round").value = q.round;
    $("inp-duration").value = q.durationSec || 45;
    $("toggle-multi").checked = !!q.allowMultiple;
    syncTimerRow(q.hasTimer);
    renderQueue();
    renderOptions();
    renderAdminResults();
}

setInterval(() => {
    const pill = $("admin-status");
    if (!livePoll || livePoll.status !== "OPEN") {
        pill.textContent = "LOCKED";
        pill.classList.remove("live");
        return;
    }
    pill.classList.add("live");
    if (!livePoll.hasTimer || !livePoll.expiresAt) {
        pill.textContent = "LIVE";
        return;
    }
    const rem = Math.max(0, Math.ceil((livePoll.expiresAt - Date.now()) / 1000));
    pill.textContent = rem > 0 ? `LIVE · ${rem}s` : "TIME UP";
}, 500);