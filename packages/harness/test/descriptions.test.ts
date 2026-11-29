import { describe, expect, it } from "vitest";
import { createToolText, PARAM_TEXT } from "../src/descriptions.js";
import { toolRefs } from "../src/types.js";

/**
 * Tool texts (packages/harness/DESIGN.md): the write tools carry the node-body
 * convention, so an agent that only reads the tool list still writes concise
 * Markdown instead of a wall of plain text.
 */

describe("write tool texts", () => {
  const text = createToolText(toolRefs("refino_"));

  it("asks for concise Markdown in the body of both node kinds", () => {
    for (const description of [text.createPremise, text.createDecision, text.updateNode]) {
      expect(description).toContain("简洁的 Markdown");
      expect(description).toContain("不复述摘要");
    }
  });

  it("repeats the convention in the body parameters", () => {
    expect(PARAM_TEXT.bodyPremise).toContain("简洁的 Markdown");
    expect(PARAM_TEXT.bodyDecision).toContain("简洁的 Markdown");
    expect(PARAM_TEXT.updateBody).toContain("简洁的 Markdown");
  });
});
