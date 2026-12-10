-- Labels: a name and a colour the person makes ("Work" in blue), to put on
-- an entry or a to-do. One label per item, or none. They are private to
-- their owner, and go with the account when it is deleted.
--
-- The name is 1 to 24 characters and the colour one of nine keys ("red",
-- "blue"…, in lowercase); LabelService checks both, and caps a person at 30,
-- because that is where the message the person reads belongs.
CREATE TABLE labels (
    id         BIGSERIAL    PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       VARCHAR(24)  NOT NULL,
    color      VARCHAR(8)   NOT NULL,
    created_at TIMESTAMP    NOT NULL
);

-- One "Work" per person, whatever its case. Also the index every read uses,
-- since each one starts from the person.
CREATE UNIQUE INDEX uq_labels_user_name ON labels (user_id, lower(name));

-- Deleting a label takes it off whatever carried it; the entry or to-do
-- itself stays as it was.
ALTER TABLE behaviors ADD COLUMN label_id BIGINT REFERENCES labels(id) ON DELETE SET NULL;
ALTER TABLE todos     ADD COLUMN label_id BIGINT REFERENCES labels(id) ON DELETE SET NULL;

-- So taking a label off its items finds them without reading every row.
-- Most rows have no label, and those are left out.
CREATE INDEX idx_behaviors_label_id ON behaviors (label_id) WHERE label_id IS NOT NULL;
CREATE INDEX idx_todos_label_id     ON todos (label_id)     WHERE label_id IS NOT NULL;
