import { RTDB_BASE_URL } from "./firebase-config.js";
import { computePollTallies } from "./poll-utils.js";

const $ = id => document.getElementById(id);

let voterId = localStorage.getItem("pv_voter_id");
if (!voterId) {
    voterId = "u_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    localStorage.setItem("pv_voter_id", voterId);
}

let activePoll = null;
let selectedOptionIds = [];
let latestVotes = {};
let activeTab = "vote";
let renderedStructureKey = null;

const CHECK = `<svg class="check" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.7 7.7-5.5 5.5a1 1 0 0 1-1.4 0l-2.5-2.5a1 1 0 1 1 1.4-1.4l1.8 1.8 4.8-4.8a1 1 0 0 1 1.4 1.4Z"/></svg>`;
const MULTI_CHECK = `<span class="check-multi" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg></span>`;

function getLockedChoices(pollId) {
    const raw = localStorage.getItem(`pv_voted_${pollId}`);
    if (!raw) return [];
    if (raw.startsWith("[")) {
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [raw];
}

// Displays the custom character/text (e.g. "മ") instead of generic "Option A"
function getOptionDisplay(o) {
    const sub = (o.studio || "").trim();
    const main = (o.name || "").trim();
    if (sub) return sub;
    return main;
}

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
    if (!activePoll || isClosed() || selectedOptionIds.length === 0) return;
    const btn = $("cast-vote-btn");
    btn.disabled = true;
    btn.textContent = "Submitting…";

    const isMulti = !!activePoll.allowMultiple;
    const payload = isMulti
        ? { optionIds: selectedOptionIds, timestamp: Date.now() }
        : { optionId: selectedOptionIds[0], timestamp: Date.now() };

    try {
        await fetch(`${RTDB_BASE_URL}/votes/${activePoll.pollId}/${voterId}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        localStorage.setItem(
            `pv_voted_${activePoll.pollId}`,
            isMulti ? JSON.stringify(selectedOptionIds) : selectedOptionIds[0]
        );
        renderedStructureKey = null;
        await sync();
        switchTab("results");
    } catch {
        btn.disabled = false;
        btn.textContent = "Retry Vote";
    }
});

function renderVoteOptions() {
    const container = $("vote-options");
    const hint = $("vote-hint");
    if (!activePoll?.options) {
        container.innerHTML = "";
        if (hint) hint.hidden = true;
        return;
    }

    const isMulti = !!activePoll.allowMultiple;
    const lockedChoices = getLockedChoices(activePoll.pollId);
    const hasVoted = lockedChoices.length > 0;
    const closed = isClosed();
    const checkedIds = hasVoted ? lockedChoices : selectedOptionIds;

    if (hint) hint.hidden = !isMulti || hasVoted || closed;
    container.setAttribute("role", isMulti ? "group" : "radiogroup");

    const rowRole = isMulti ? "checkbox" : "radio";
    const indicator = isMulti ? MULTI_CHECK : CHECK;

    container.innerHTML = activePoll.options.map(o => `
    <div class="row" role="${rowRole}" tabindex="0" data-id="${o.id}" aria-checked="${checkedIds.includes(o.id)}">
      <div class="name">${getOptionDisplay(o)}</div>
      ${indicator}
    </div>
  `).join("");

    if (!hasVoted && !closed) {
        container.querySelectorAll(".row").forEach(el => {
            const pick = () => {
                const id = el.dataset.id;
                if (isMulti) {
                    selectedOptionIds = selectedOptionIds.includes(id)
                        ? selectedOptionIds.filter(x => x !== id)
                        : [...selectedOptionIds, id];
                } else {
                    selectedOptionIds = [id];
                }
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
    const lockedChoices = getLockedChoices(activePoll.pollId);
    const closed = isClosed();
    const isMulti = !!activePoll.allowMultiple;

    if (lockedChoices.length > 0) {
        btn.disabled = true;
        btn.textContent = "Vote Recorded";
    } else if (closed) {
        btn.disabled = true;
        btn.textContent = "Voting Closed";
    } else if (selectedOptionIds.length > 0) {
        btn.disabled = false;
        btn.textContent = isMulti && selectedOptionIds.length > 1
            ? `Cast Vote (${selectedOptionIds.length})`
            : "Cast Vote";
    } else {
        btn.disabled = true;
        btn.textContent = isMulti ? "Select one or more options" : "Select an option";
    }
}

function buildResultDOM(lockedChoices) {
    const buildList = (isObs) => activePoll.options.map(o => {
        const isPicked = !isObs && lockedChoices.includes(o.id);
        const youTag = isPicked ? `<span class="you">Your pick</span>` : "";
        return `
      <div class="result ${isPicked ? "picked" : ""}" data-opt="${o.id}">
        <div class="line">
          <span class="name">${getOptionDisplay(o)}${youTag}</span>
          <span class="pct tnum" data-pct>0%</span>
        </div>
        <div class="bar"><i data-bar style="width: 0%;"></i></div>
      </div>
    `;
    }).join("");

    $("mobile-results").innerHTML = buildList(false);
    $("obs-results").innerHTML = buildList(true);
}

function renderResults() {
    if (!activePoll?.options) return;

    const lockedChoices = getLockedChoices(activePoll.pollId);
    const structureKey = `${activePoll.pollId}:${lockedChoices.join(",")}:${activePoll.options.map(o => `${o.id}:${getOptionDisplay(o)}`).join(",")}`;

    if (renderedStructureKey !== structureKey) {
        renderedStructureKey = structureKey;
        buildResultDOM(lockedChoices);
    }

    const { total, counts, max } = computePollTallies(activePoll.options, latestVotes[activePoll.pollId]);

    activePoll.options.forEach(o => {
        const count = counts[o.id] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const isLead = total > 0 && count === max;

        document.querySelectorAll(`.result[data-opt="${o.id}"]`).forEach(row => {
            row.classList.toggle("lead", isLead);
            const pctEl = row.querySelector("[data-pct]");
            const barEl = row.querySelector("[data-bar]");
            if (pctEl && pctEl.textContent !== `${pct}%`) pctEl.textContent = `${pct}%`;
            if (barEl && barEl.style.width !== `${pct}%`) barEl.style.width = `${pct}%`;
        });
    });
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
                selectedOptionIds = [];
                renderedStructureKey = null;
                const alreadyVoted = getLockedChoices(poll.pollId).length > 0;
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