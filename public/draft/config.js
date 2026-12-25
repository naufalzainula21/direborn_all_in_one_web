/* Direborn Draft Simulator settings (inside the team hub site).
   api: the site's Worker keeps one shared dataset for the whole team (D1 database).
   pollMs: how often (ms) the page checks for teammates' changes. */
window.DIREBORN_CONFIG = {
  api: "/api/draft",
  pollMs: 3000,
  // Pro data: read-only tournament stats, switched with Our data on the Heroes page. The first entry is the default;
  // a dropdown next to the switch picks another. Built by scripts/stats/*.py from OpenDota.
  // Whole leagues (every team's games) for the History tab's team buttons. Built by scripts/results/build_league.py.
  leagues: [
    { key: "EPL S21", url: "/data/leagues/epl-s21.json" },
    { key: "EPL S20", url: "/data/leagues/epl-s20.json" },
    { key: "EPL S19", url: "/data/leagues/epl-s19.json" }
  ],
  // Draft habits of every Tier 1 team, for "Play vs AI" (built by scripts/stats/build_teams.py).
  teams: "/data/stats/teams-7-42.json",
  pro: [
    { url: "/data/stats/patch-7-42.json", label: "Patch 7.42: Tier 1 (DreamLeague S30 + BLAST SLAM IX)", short: "Tier 1 7.42" },
    { url: "/data/stats/dreamleague-s30.json", label: "DreamLeague Season 30", short: "DreamLeague S30" },
    { url: "/data/stats/blast-slam-9.json", label: "BLAST SLAM IX", short: "BLAST SLAM IX" },
    // EPL sets (the EPL button, with a team filter) are worked out in the page from the league files above; epl = league keys.
    { epl: ["EPL S21"], label: "EPL SEA Season 21", short: "EPL S21" },
    { epl: ["EPL S20"], label: "EPL SEA Season 20", short: "EPL S20" },
    { epl: ["EPL S19"], label: "EPL SEA Season 19", short: "EPL S19" },
    { epl: ["EPL S21", "EPL S20", "EPL S19"], label: "All EPL SEA seasons (S19 to S21)", short: "EPL S19–S21" }
  ]
};
