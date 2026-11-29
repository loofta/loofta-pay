-- What each user's free Ample pack is and what they pulled, kept on our side so admin can follow it up. Ample stays the source of
-- truth: rows are written from its responses and never decide whether someone may open a pack or receive a prize.
-- A user with a paid-up total but no pack (issue failed) has one placeholder row, pack_id 'none:<user_id>'.
CREATE TABLE IF NOT EXISTS ample_packs (
  pack_id             TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL,
  campaign            TEXT,
  campaign_state      TEXT,
  status              TEXT NOT NULL,
  receipt_state       TEXT,
  reward_id           TEXT,
  reward_kind         TEXT,
  reward_name         TEXT,
  reward_amount_usd   NUMERIC,
  min_deposit_usd     NUMERIC,
  deposit_needed_usd  NUMERIC,
  deposited_usd       NUMERIC,
  issued_at           TIMESTAMPTZ,
  opened_at           TIMESTAMPTZ,
  funding_deadline    TIMESTAMPTZ,
  draw_ends_at        TIMESTAMPTZ,
  fulfillment_url     TEXT,
  raw                 JSONB,
  last_error          TEXT,
  last_error_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ample_packs_user_idx ON ample_packs(user_id);

-- Security: all access goes through the backend (service role)
ALTER TABLE public.ample_packs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ample_packs FROM anon, authenticated;
