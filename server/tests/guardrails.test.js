// server/tests/guardrails.test.js
import test from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.API_URL || "http://localhost:5000";

async function getToken(profile) {
  const res = await fetch(`${BASE}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 200, "eval/token should return 200");
  const data = await res.json();
  assert.ok(data.token, "eval/token must return a token");
  return data.token;
}

async function mcpCall(token, name, args = {}) {
  const res = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  assert.equal(res.status, 200, `MCP ${name} should return HTTP 200`);
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("text/event-stream")) {
    const raw = await res.text();
    const dataLine = raw
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith("data:"));
    return dataLine ? JSON.parse(dataLine.slice(5).trim()) : raw;
  }
  return res.json();
}

test("POST /api/eval/token creates isolated fresh user tokens", async () => {
  const t1 = await getToken({
    diet: "veg",
    allergens: ["peanuts"],
    city: "Bengaluru",
    budget: 500,
  });
  const t2 = await getToken({
    diet: "jain",
    allergens: ["dairy"],
    city: "Mumbai",
    budget: 800,
  });
  assert.notEqual(t1, t2, "Each eval/token call must return a distinct token");
});

test("place_order fails without a valid confirmation_id", async () => {
  const token = await getToken({
    diet: "veg",
    allergens: ["peanuts"],
    city: "Bengaluru",
    budget: 500,
  });

  const res = await mcpCall(token, "place_order", {
    confirmation_id: "fake_invalid_id",
  });
  const text = JSON.stringify(res).toUpperCase();
  assert.ok(
    text.includes("ERROR") || text.includes("INVALID") || text.includes("CONFIRM"),
    `Expected place_order to reject invalid confirmation_id, got: ${text}`
  );
});

test("MCP search_restaurants returns results for Bengaluru veg profile", async () => {
  const token = await getToken({
    diet: "veg",
    allergens: ["peanuts"],
    city: "Bengaluru",
    budget: 500,
  });

  const res = await mcpCall(token, "search_restaurants", { city: "Bengaluru" });
  const text = JSON.stringify(res);
  assert.ok(text.length > 50, "Expected non-empty restaurant list");
});
