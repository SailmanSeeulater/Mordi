-- Email verification: a new account has to open a link sent to its address
-- before it can use the app, so a made-up or mistyped address gets nowhere.
-- email_verified_at is when that happened; null means still waiting.
--
-- The link is a row in user_tokens (V15) with the purpose EMAIL_VERIFICATION,
-- so nothing new is needed to store it: hashed, single-use, expiring.
ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMP;

-- Nobody who already has an account is locked out: every saved account that
-- exists today counts as verified, as of the day it was made. These people
-- signed up before anyone was asked to confirm an address; asking them now
-- would shut them out of their own data.
--
-- "Try it" accounts (guest_until set) are left null. A guest has no address
-- to confirm and is let in for being a guest; the day it is saved under a
-- real address, that address is asked to confirm like any other.
UPDATE users
SET email_verified_at = COALESCE(created_at, LOCALTIMESTAMP)
WHERE guest_until IS NULL;
