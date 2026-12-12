import { DatabaseSync } from "node:sqlite";
import { Trip } from "./trip.js";
import { market, check } from "../line/service.js";
import { seed } from "../waybill.js";
export function depot(file, initial = true) {
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, entry TEXT NOT NULL)",
    );
    const load = db.prepare(
      "SELECT entry FROM events ORDER BY seq",
    );
    const append = db.prepare(
      "INSERT INTO events(seq,entry) VALUES (?,?)",
    );
    const route = market();
    const records = load
      .all()
      .map((row) => JSON.parse(row.entry));
    const trip = new Trip(route, records, (event) =>
      append.run(event.receipt.version, JSON.stringify(event)),
    );
    if (initial && !trip.version) {
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const data of seed(route))
          trip.run({
            type: "issue",
            key: "sample-" + data.id,
            version: trip.version,
            ...data,
          });
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
    check(
      trip.version === records.length || !records.length,
      "存档不一致",
    );
    return { trip, close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}
