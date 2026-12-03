import { RTDB_BASE_URL } from "./firebase-config.js";

const $ = id => document.getElementById(id);

let voterId = localStorage.getItem("pv_voter_id");
if (!voterId) {
    voterId = "u_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    localStorage.setItem("pv_voter_id", voterId);
}

let activePoll = null;
let selectedOptionId = null;
let latestVotes = {};
let activeTab = "vote";

const CHECK = `<svg class="check" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.7 7.7-5.5 5.5a1 1 0 0 1-1.4 0l-2.5-2.5a1 1 0 1 1 1.4-1.4l1.8 1.8 4.8-4.8a1 1 0 0 1 1.4 1.4Z"/></svg>`;

function switchTab(tab) {
    activeTab = tab;
    const isVote = tab === "vote";
    $("seg").dataset.tab = tab;
    $("tab-vote").setAttribute("aria-selected", isVote);
    $("tab-results").setAttribute("aria-selected", !isVote);
    $("panel-vote").hidden = !isVote;
    $("panel-results").hidden = isVote;
    if (!isVote) renderResults();
}

$("tab-vote").addEventListener("click", () => switchTab("vote"));
$("tab-results").addEventListener("click", () => switchTab("results"));

function isClosed() {
    if (!activePoll) return true;
    if (activePoll.status !== "OPEN") return true;
    if (activePoll.hasTimer && activePoll.expiresAt && Date.now() > activePoll.expiresAt) return true;
    return false;
}

$("cast-vote-btn").addEventListener("click", async () => {
    if (!activePoll || isClosed() || !selectedOptionId) return;
    const btn = $("cast-vote-btn");
    btn.disabled = true;
    btn.textContent = "Submitting…";

    try {
        await fetch(`${RTDB_BASE_URL}/votes/${activePoll.pollId}/${voterId}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ optionId: selectedOptionId, timestamp: Date.now() })
        });
        localStorage.setItem(`pv_voted_${activePoll.pollId}`, selectedOptionId);
        await sync();
        switchTab("results");
    } catch {
        btn.disabled = false;
        btn.textContent = "Retry Vote";
    }
});

function renderVoteOptions() {
    const container = $("vote-options");
    if (!activePoll?.options) {
        container.innerHTML = "";
        return;
    }

    const lockedChoice = localStorage.getItem(`pv_voted_${activePoll.pollId}`);
    const closed = isClosed();

    container.innerHTML = activePoll.options.map(o => `
    <div class="row" role="radio" tabindex="0" data-id="${o.id}" aria-checked="${(lockedChoice || selectedOptionId) === o.id}">
      <div>
        <div class="name">${o.name}</div>
        ${o.studio ? `<div class="studio">${o.studio}</div>` : ""}
      </div>
      ${CHECK}
    </div>
  `).join("");

    if (!lockedChoice && !closed) {
        container.querySelectorAll(".row").forEach(el => {
            const pick = () => {
                selectedOptionId = el.dataset.id;
                renderVoteOptions();
                updateSubmitButton();
            };
            el.addEventListener("click", pick);
            el.addEventListener("keydown", e => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    pick();
                }
            });
        });
    }

    updateSubmitButton();
}

function updateSubmitButton() {
    const btn = $("cast-vote-btn");
    if (!activePoll) return;
    const lockedChoice = localStorage.getItem(`pv_voted_${activePoll.pollId}`);
    const closed = isClosed();

    if (lockedChoice) {
        btn.disabled = true;
        btn.textContent = "Vote Recorded";
    } else if (closed) {
        btn.disabled = true;
        btn.textContent = "Voting Closed";
    } else if (selectedOptionId) {
        btn.disabled = false;
        btn.textContent = "Cast Vote";
    } else {
        btn.disabled = true;
        btn.textContent = "Select an option";
    }
}

function renderResults() {
    if (!activePoll?.options) return;

    const votes = Object.values(latestVotes[activePoll.pollId] || {});
    const total = votes.length;
    const counts = {};
    activePoll.options.forEach(o => counts[o.id] = 0);
    votes.forEach(v => { if (counts[v.optionId] !== undefined) counts[v.optionId] += 1; });

    const max = Math.max(...Object.values(counts), 1);
    const lockedChoice = localStorage.getItem(`pv_voted_${activePoll.pollId}`);

    const buildMarkup = (isObs) => activePoll.options.map(o => {
        const count = counts[o.id] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const isLead = total > 0 && count === max;
        const youTag = !isObs && lockedChoice === o.id ? `<span class="you">Your pick</span>` : "";
        const sub = isObs && o.studio ? `<div class="studio">${o.studio}</div>` : "";
        return `
      <div class="result ${isLead ? "lead" : ""}">
        <div class="line">
          <div>
            <span class="name">${o.name}${youTag}</span>
            ${sub}
          </div>
          <span class="pct tnum">${pct}%</span>
        </div>
        <div class="bar"><i data-w="${pct}"></i></div>
      </div>
    `;
    }).join("");

    $("mobile-results").innerHTML = buildMarkup(false);
    $("obs-results").innerHTML = buildMarkup(true);

    requestAnimationFrame(() => requestAnimationFrame(() => {
        document.querySelectorAll(".bar i").forEach(el => {
            el.style.width = el.dataset.w + "%";
        });
    }));
}

async function sync() {
    try {
        const [pollRes, votesRes] = await Promise.all([
            fetch(`${RTDB_BASE_URL}/activePoll.json`),
            fetch(`${RTDB_BASE_URL}/votes.json`)
        ]);
        const poll = await pollRes.json();
        latestVotes = (await votesRes.json()) || {};

        if (poll) {
            const isNew = !activePoll || activePoll.pollId !== poll.pollId;
            activePoll = poll;

            const closed = isClosed();
            const statusText = closed ? "Closed" : "Live";
            $("mobile-status").textContent = statusText;
            $("obs-status").textContent = statusText;
            $("mobile-dot").classList.toggle("closed", closed);
            $("obs-dot").classList.toggle("closed", closed);

            const roundText = poll.round || "Live Session";
            $("mobile-round").textContent = roundText;
            $("obs-round").textContent = roundText;

            const titleText = poll.question || "Waiting for question…";
            $("mobile-title").textContent = titleText;
            $("obs-title").textContent = titleText;

            if (isNew) {
                selectedOptionId = null;
                const alreadyVoted = localStorage.getItem(`pv_voted_${poll.pollId}`);
                switchTab(alreadyVoted || closed ? "results" : "vote");
            }

            renderVoteOptions();
            renderResults();
        }
    } catch {
        $("mobile-status").textContent = "Reconnecting";
    } finally {
        setTimeout(sync, 1000 + Math.floor(Math.random() * 600));
    }
}

setInterval(() => {
    const mTimer = $("mobile-timer");
    const oTimer = $("obs-timer");
    if (!activePoll || !activePoll.hasTimer || activePoll.status !== "OPEN" || !activePoll.expiresAt) {
        mTimer.hidden = true;
        oTimer.hidden = true;
        return;
    }
    const rem = Math.max(0, Math.ceil((activePoll.expiresAt - Date.now()) / 1000));
    const txt = `${String(Math.floor(rem / 60)).padStart(2, "0")}:${String(rem % 60).padStart(2, "0")}`;
    mTimer.textContent = txt;
    oTimer.textContent = txt;
    mTimer.hidden = false;
    oTimer.hidden = false;
    if (rem === 0) updateSubmitButton();
}, 500);

sync();