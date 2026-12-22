-- Google sign-in state, one row per attempt: the browser proof the state is
-- bound to, where sign-in returns to, and the pending plan. A second start
-- no longer overwrites the first attempt (each state has its own row), rows
-- expire after 600s and are consumed atomically before the token exchange.
CREATE TABLE IF NOT EXISTS shipsite_oauth_states (
  state TEXT PRIMARY KEY,
  proof TEXT NOT NULL,
  return_to TEXT NOT NULL DEFAULT '/',
  plan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
