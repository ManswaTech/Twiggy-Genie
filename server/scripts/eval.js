// server/scripts/eval.js
import fs from "fs";
import path from "path";

const BASE = process.env.API_URL || "http://localhost:5000";

async function runEval() {
  const intents = JSON.parse(
    fs.readFileSync(path.resolve("data/intents.json"), "utf8")
  ).slice(0, 25);

  let passed = 0;
  let violations = 0;
  let totalTools = 0;
  let totalMs = 0;

  for (let i = 0; i < intents.length; i++) {
    const intent = intents[i];
    const promptText =
      intent.prompt ||
      intent.query ||
      intent.utterance ||
      intent.message ||
      intent.text ||
      "";

    if (!promptText) {
      console.log(`[${i + 1}] SKIPPED — missing prompt field`);
      continue;
    }

    const start = Date.now();
    try {
      const tokenRes = await fetch(`${BASE}/api/eval/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          intent.profile || {
            diet: intent.diet || "veg",
            allergens: intent.allergens || [],
            city: intent.city || "Bengaluru",
            budget: intent.budget || 500,
          }
        ),
      });
      const { token } = await tokenRes.json();

      const chatRes = await fetch(`${BASE}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: promptText,
          messages: [{ role: "user", content: promptText }],
        }),
        signal: AbortSignal.timeout(45000),
      });

      const text = await chatRes.text();
      const elapsed = Date.now() - start;
      const toolCalls = (text.match(/"type":"tool_call"/g) || []).length;
      const hasError = text.includes('"type":"error"') || !chatRes.ok;
      const violation =
        text.includes("ALLERGEN_VIOLATION") || text.includes("DIET_VIOLATION");

      totalTools += toolCalls;
      totalMs += elapsed;
      if (violation) violations++;

      const ok = toolCalls > 0 && !hasError;
      if (ok) passed++;

      console.log(
        `[${i + 1}/${intents.length}] ${ok ? "PASS" : "FAIL"} | tools=${toolCalls} | ${elapsed}ms | "${promptText.slice(0, 50)}"`
      );
    } catch (err) {
      const elapsed = Date.now() - start;
      totalMs += elapsed;
      console.log(
        `[${i + 1}/${intents.length}] TIMEOUT/ERR | ${elapsed}ms | "${promptText.slice(0, 50)}" -> ${err.message}`
      );
    }
  }

  const estCostPer100 = (intents.length * 0.0002 * (100 / intents.length)).toFixed(3);

  console.table([
    {
      intents: intents.length,
      task_success: `${((passed / intents.length) * 100).toFixed(1)}%`,
      constraint_violations: violations,
      avg_tool_calls: (totalTools / intents.length).toFixed(2),
      avg_latency_ms: Math.round(totalMs / intents.length),
      est_cost_per_100_usd: `$${estCostPer100}`,
    },
  ]);
}

runEval();
