CREATE TABLE halls(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
 rows INTEGER NOT NULL, width INTEGER NOT NULL, wing INTEGER NOT NULL DEFAULT 0,
 capacity INTEGER GENERATED ALWAYS AS (rows * width) STORED
);
INSERT INTO halls(id,name,rows,width,wing) VALUES
(1,'Основной',8,10,0),(2,'Камерный',6,8,0),(3,'Большой',10,20,4);
CREATE TABLE shows(
 id INTEGER PRIMARY KEY AUTOINCREMENT, film INTEGER NOT NULL REFERENCES films ON DELETE CASCADE,
 hall INTEGER NOT NULL REFERENCES halls, starts TEXT NOT NULL, UNIQUE(hall,starts)
);
CREATE TABLE bookings(
 code TEXT PRIMARY KEY, show INTEGER NOT NULL REFERENCES shows ON DELETE RESTRICT,
 name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, created TEXT NOT NULL,
 UNIQUE(code,show)
);
CREATE TABLE seats(
 show INTEGER NOT NULL, seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 200), code TEXT NOT NULL,
 PRIMARY KEY(show,seat), FOREIGN KEY(code,show) REFERENCES bookings(code,show) ON DELETE CASCADE
);
CREATE INDEX schedule ON shows(film,starts);
CREATE VIEW sessions AS
 SELECT s.*,h.name AS room,h.rows,h.width,h.wing,h.capacity
 FROM shows s JOIN halls h ON h.id=s.hall;
CREATE TRIGGER seat_limit BEFORE INSERT ON seats
 WHEN NEW.seat > (SELECT capacity FROM sessions WHERE id=NEW.show)
 BEGIN SELECT RAISE(ABORT,'seat outside hall'); END;
