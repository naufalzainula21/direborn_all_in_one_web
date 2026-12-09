/* Direborn Draft Simulator settings (inside the team hub site).
   api: the site's Worker keeps one shared dataset for the whole team (D1 database).
   pollMs: how often (ms) the page checks for teammates' changes. */
window.DIREBORN_CONFIG = {
  api: "/api/draft",
  pollMs: 3000
};
