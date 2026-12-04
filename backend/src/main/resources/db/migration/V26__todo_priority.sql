-- A to-do can carry a priority tag: 'low', 'mid', 'high' or 'now'. Null
-- when it has none, which is how every to-do starts. The list puts Now
-- first, then High, Mid, Low, then the untagged ones.
ALTER TABLE todos ADD COLUMN priority VARCHAR(8);
