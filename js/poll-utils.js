export function getVoteOptionIds(vote) {
    if (!vote) return [];
    if (Array.isArray(vote.optionIds)) return vote.optionIds;
    if (vote.optionIds && typeof vote.optionIds === "object") return Object.values(vote.optionIds);
    if (vote.optionId) return [vote.optionId];
    return [];
}

export function computePollTallies(options, pollVotes) {
    const votes = Object.values(pollVotes || {});
    const total = votes.length;
    const counts = {};
    options.forEach(o => { counts[o.id] = 0; });
    votes.forEach(v => {
        const uniqueIds = new Set(getVoteOptionIds(v));
        uniqueIds.forEach(id => {
            if (counts[id] !== undefined) counts[id] += 1;
        });
    });
    const max = Math.max(...Object.values(counts), 1);
    return { total, counts, max };
}
