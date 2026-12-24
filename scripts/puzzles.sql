CREATE TABLE puzzles (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL,
    fen TEXT NOT NULL,
    moves TEXT NOT NULL,
    rating INTEGER NOT NULL,
    themes TEXT NOT NULL
);
CREATE INDEX puzzles_by_rating ON puzzles (rating);
CREATE TABLE tags (theme TEXT NOT NULL, rating INTEGER NOT NULL, puzzle INTEGER NOT NULL, PRIMARY KEY (theme, rating, puzzle)) WITHOUT ROWID;
