import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAssistantErrorDetail } from "./assistantErrors.js";

test("keeps string API details readable", () => {
  assert.equal(normalizeAssistantErrorDetail("  Assistant unavailable.  "), "Assistant unavailable.");
});

test("extracts messages from FastAPI validation details", () => {
  assert.equal(
    normalizeAssistantErrorDetail([
      { type: "string_too_short", loc: ["body", "question"], msg: "String should have at least 3 characters" },
      { type: "value_error", loc: ["body", "question"], msg: "Question must not be blank" },
    ]),
    "String should have at least 3 characters Question must not be blank",
  );
});

test("uses a safe fallback for unknown response shapes", () => {
  assert.equal(normalizeAssistantErrorDetail({ error: { message: "private detail" } }), "The assistant could not respond. Please try again.");
  assert.equal(normalizeAssistantErrorDetail([{}]), "The assistant could not respond. Please try again.");
});
