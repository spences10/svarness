-- Only for v0 databases, after all transcript messages were validated and copied.
ALTER TABLE sessions DROP COLUMN transcript;
