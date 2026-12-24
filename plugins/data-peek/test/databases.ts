// Databases that SQLite 3.50.4 made, through Python's `sqlite3`, for the tests of the pages. They are packed with gzip,
// as most of a small database is empty.

import { unzipped } from "./bytes.ts";

/*
CREATE TABLE settings (name TEXT, value TEXT);
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, city TEXT);
INSERT INTO customers VALUES (1, 'Ada', 'Oslo'), (2, 'Bob', 'Rome'), (3, 'Cem', 'Oslo'), (4, 'Dora', NULL);
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer INTEGER, day TEXT, total REAL, note TEXT);
INSERT INTO orders VALUES (10, 1, '2026-10-01', 1200.5, NULL), (11, 1, '2026-10-03', 5.25, 'gift'),
    (12, 2, '2026-10-03', 100, NULL), (13, 3, '2026-11-01', 7, 'late'), (14, 9, '2026-11-02', 0.75, 'gift');
CREATE VIEW totals AS SELECT name, sum(total) AS total FROM customers JOIN orders ON customer = customers.id
    GROUP BY name;
CREATE VIEW faulty AS SELECT soundex(name) AS sound FROM customers;
*/
export const SHOP = await unzipped(`
H4sIAAAAAAAC/+1VO2/TUBQ+x3bspiFIPEyIRNTLlkpJlaSCrSIPTBWaxsUxj4xu7QRLTizFN6UdGMLIyMzPgD/AxIKYGPgDiJ2RBd97m0eREF1AoOaTfB/f
F59j3XNuvs6Dlk890gtHA4eSTZAAEaqEAIAWPyrMkYgfZWGP8HtosPHyKnsR8Tvbq/H0Af4UVEV875GsZbJZnOxQZz/wwpHrjSIxKg3LqNkGsWv1lkEER/K+
S5pt29g2LLJnNXdrVpfsGN0CORhHNBx4o6laIK5zTGzjiV0gNKROQOJorQIZhvERMnrdlbTM2hpOMjzz9P1otpBP5Z/Rv/6EoTPwTjIe+FQkX2+imsnlsM+T
RB6l/rAfTWfpVIopS/ILkQ6dYOyxEifkNDsvCZY4p2D1V/Aj4Df8gp/jxRL/M1YUBXS4G46clKzAFb3hDcwoCFMS29TDfSv+u0kh29Rchyms/gl8DnH13+Mb
fB0vl/hbyF1UAW9qerJSqtwulsvFUuXOVyH1/R69lmYy6vJMLmuBQ73LFzgPkuBLxdKmeyOlQjIONaeq+jzS9VWuwkwtV1+9m91/GT4BvkUznrbg1ll8NiF8
dqIrmp7NrrxIHvreM+6IkRhPPOhR03gsnDIitQ7pGC2jYXNPK5BoPMhzaZ1Jwk7vWebugiveN5vtqUmb7bkdb81/s+G7qyTGtmU+3CP1Lg++9P+z+D8Pxeov
YRrwKabP/X3sJng7Ty6xdu4544Aei3GxnQWz0M5ROB663hE/YN7LnPipl//Vq/ID7knQ2QAMAAA=
`);

/*
CREATE TABLE "to do: now" (id INTEGER PRIMARY KEY, text TEXT);
INSERT INTO "to do: now" VALUES (1, 'Write'), (2, 'Read');
CREATE VIEW first AS SELECT text FROM "to do: now" LIMIT 1;
*/
export const NOTES = await unzipped(`
H4sIAAAAAAAC/wsO9MksSVVIyy/KTSxRMGZgYmBkZHBQUGBgYGAGYiYGBACxWZD4jAyEATODXpcIL0gzoz8D4wIgMbyBPxO7qLg4RyNjWWZqeVpmUXEJmHAO
cnUMcVUI83QNVwALKDgGKwS7+rg6hyiUpFaUKLgF+fsqKJXkK6TkWynk5ZcrKfh4+nqGKBjGMbKLKyoyNrKXJCblpCIUIFhMUMNDHJ18XFHN0MhMUfD0C3F1
dw1SCAjy9HUMilTwdo3UgdgZ4hoRogmJm7cMjN+AxCgY3oCdiZlBNCg1MYWDkZlBPLwImPMBDGssMAAEAAA=
`);
