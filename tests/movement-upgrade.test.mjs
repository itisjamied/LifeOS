import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";

const library = JSON.parse(
  await fs.readFile(new URL("../src/lib/seed-2027-library.json", import.meta.url)),
);
const source = (
  await fs.readFile(new URL("../src/lib/movement-upgrade.ts", import.meta.url), "utf8")
)
  .replace(
    'import { supabase } from "@/integrations/supabase/client";',
    "const supabase = globalThis.movementTestClient;",
  )
  .replace(
    'import library from "./seed-2027-library.json";',
    `const library = ${JSON.stringify(library)};`,
  );

test("existing movement upgrades preserve IDs, history and custom fields, and retry safely", async () => {
  const fitness = {
    id: "fitness",
    user_id: "u",
    seed_key: "2027-fitness-class",
    name: "🏋🏽‍♀️ fitness class",
  };
  const prep = { id: "prep", user_id: "u", seed_key: "2027-preworkout-prep", enabled: true };
  const standard = {
    id: "strength",
    user_id: "u",
    task_id: "fitness",
    label: "full-body strength",
    steps: ["get ready for class", "full-body strength"],
    low_energy_steps: ["get ready for class", "full-body strength"],
    recovery_steps: ["get ready for class"],
    start_time: "09:45",
    sort_order: 11,
  };
  const custom = {
    ...structuredClone(standard),
    id: "custom",
    label: "reformer pilates",
    steps: ["my own prep", "pilates"],
    low_energy_steps: ["my low steps"],
    recovery_steps: ["my recovery steps"],
  };
  const tables = {
    tasks: [fitness, prep],
    task_variants: [standard, custom],
    lifeos_records: [],
    completions: [{ task_id: "fitness", date: "2026-12-27", done: true }],
  };
  const history = structuredClone(tables.completions);
  const customBefore = structuredClone(custom);
  let failMarker = true;
  let writes = 0;
  globalThis.movementTestClient = {
    from(table) {
      const filters = [];
      let operation = "select",
        payload,
        options;
      const query = {
        select() {
          return query;
        },
        eq(key, value) {
          filters.push([key, value]);
          return query;
        },
        maybeSingle() {
          return query;
        },
        update(value) {
          operation = "update";
          payload = value;
          return query;
        },
        upsert(value, opts) {
          operation = "upsert";
          payload = value;
          options = opts;
          return query;
        },
        then(resolve, reject) {
          return Promise.resolve()
            .then(() => {
              if (operation === "select")
                return {
                  data:
                    tables[table].find((row) =>
                      filters.every(([key, value]) => row[key] === value),
                    ) ?? null,
                  error: null,
                };
              writes++;
              assert.notEqual(table, "completions");
              if (table === "lifeos_records" && failMarker) {
                failMarker = false;
                return { error: new Error("retry me") };
              }
              if (operation === "update") {
                for (const row of tables[table].filter((row) =>
                  filters.every(([key, value]) => row[key] === value),
                ))
                  Object.assign(row, payload);
              } else {
                const keys = options.onConflict.split(",");
                const row = tables[table].find((row) =>
                  keys.every((key) => row[key] === payload[key]),
                );
                if (!row) tables[table].push(structuredClone(payload));
                else if (!options.ignoreDuplicates) Object.assign(row, payload);
              }
              return { data: null, error: null };
            })
            .then(resolve, reject);
        },
      };
      return query;
    },
  };
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const { upgradeMovement } = await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
  // Retry with the same stale snapshot, as two tabs could have loaded before either saved.
  const oldTasks = structuredClone(tables.tasks),
    oldVariants = structuredClone(tables.task_variants);
  await assert.rejects(upgradeMovement("u", oldTasks, oldVariants), /retry me/);
  assert.equal(await upgradeMovement("u", oldTasks, oldVariants), true);
  assert.equal(tables.task_variants.filter((v) => v.label === "at-home deep stretch").length, 1);
  assert.equal(fitness.name, "🏋🏽‍♀️ daily movement");
  assert.equal(prep.enabled, false);
  assert.ok(standard.steps.includes("walk to fitness studio"));
  assert.equal(standard.id, "strength");
  assert.equal(standard.start_time, "09:45");
  assert.equal(standard.sort_order, 11);
  assert.deepEqual(custom, customBefore);
  assert.deepEqual(tables.completions, history);
  const savedWrites = writes;
  assert.deepEqual(
    await Promise.all([
      upgradeMovement("u", tables.tasks, tables.task_variants),
      upgradeMovement("u", tables.tasks, tables.task_variants),
    ]),
    [false, false],
  );
  assert.equal(writes, savedWrites);
  delete globalThis.movementTestClient;
});
