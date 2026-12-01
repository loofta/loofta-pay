-- Allow the "private Earn deposit held 7 days" MagicBlock quest (quest id 212) in the push ledger.
ALTER TABLE magicblock_quest_pushes DROP CONSTRAINT IF EXISTS magicblock_quest_pushes_quest_type_check;
ALTER TABLE magicblock_quest_pushes
  ADD CONSTRAINT magicblock_quest_pushes_quest_type_check
  CHECK (quest_type IN ('lottery_ticket', 'private_payment', 'private_earn_deposit'));
