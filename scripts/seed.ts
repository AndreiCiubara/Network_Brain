import fs from "node:fs";
import path from "node:path";
import { openDb } from "@/server/db";
import { importPeople, parsePeopleCsv } from "@/server/repositories/csv-import";

const file = process.argv[2] ?? path.join(process.cwd(), "seed", "people.csv");
if (!fs.existsSync(file)) {
  console.error(`No seed file at ${file}. Copy seed/people.example.csv to seed/people.csv and fill it in.`);
  process.exit(1);
}

const { rows, errors } = parsePeopleCsv(fs.readFileSync(file, "utf8"));
for (const e of errors) console.warn(`  line ${e.line}: ${e.message}`);

const result = importPeople(openDb(), rows);
console.log(
  `Imported ${result.created} people (${result.skipped.length} already present, ${errors.length} invalid rows).`,
);
if (result.circlesCreated.length) console.log(`Created circles: ${result.circlesCreated.join(", ")}`);
