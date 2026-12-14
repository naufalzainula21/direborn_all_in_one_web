/* Direborn Draft Simulator settings (inside the team hub site).
   api: the site's Worker keeps one shared dataset for the whole team (D1 database).
   pollMs: how often (ms) the page checks for teammates' changes. */
window.DIREBORN_CONFIG = {
  api: "/api/draft",
  pollMs: 3000,
  // Pro data: read-only tournament stats switch between it and Our data in the bar.
  // Whole leagues (every team's games) for the History tab's team buttons. Built by scripts/results/build_league.py.
  leagues: [{ url: "/data/leagues/epl-s21.json" }],
  pro: { url: "/data/stats/dreamleague-s30.json", label: "DreamLeague Season 30", short: "DreamLeague S30" }
};
