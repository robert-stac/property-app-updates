import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { escapeCsvCell } from "../src/utils/csv.ts";

describe("CSV escaping", () => {
  it("quotes cells containing commas, quotes, or newlines", () => {
    assert.equal(escapeCsvCell("Simple"), "Simple");
    assert.equal(escapeCsvCell("Plot 12, Kololo"), '"Plot 12, Kololo"');
    assert.equal(escapeCsvCell('Unit "A"'), '"Unit ""A"""');
    assert.equal(escapeCsvCell("Line1\nLine2"), '"Line1\nLine2"');
    assert.equal(escapeCsvCell(null), "");
  });
});
