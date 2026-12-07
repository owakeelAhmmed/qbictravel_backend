import { describe, it, expect } from "vitest";
import {
  sanitizeRichTextHtml,
  sanitizeServiceRichTextPayload,
} from "../richTextSanitizer.js";

describe("Backend Rich Text Sanitizer", () => {
  it("strips external styles/fonts/XSS and converts semantic bold spans", () => {
    const dirty =
      '<h1 style="font-family: Open Sans; font-size: 32px;">ATV</h1>' +
      '<p style="margin: 0 0 10px 3em;"><span style="font-weight: 700;">Note:</span> <script>alert(1)</script><a href="javascript:evil()">Click</a></p>';
    const clean = sanitizeRichTextHtml(dirty);
    expect(clean).toBe("<h2>ATV</h2><p><strong>Note:</strong> Click</p>");
  });

  it("sanitizes only description and metadata.itineraryContent while preserving plain text and unrelated metadata", () => {
    const payload = {
      name: "ATV",
      description: "Plain text legacy description\nLine 2",
      metadata: {
        editorType: "ATV",
        atvPricingConfig: { atvCharterPrice: 1800 },
        itineraryContent: '<ul style="font-family: Arial;"><li>Pick-up</li></ul>',
      },
    };
    const result = sanitizeServiceRichTextPayload(payload);
    expect(result.description).toBe("Plain text legacy description\nLine 2");
    expect(result.metadata.editorType).toBe("ATV");
    expect(result.metadata.atvPricingConfig).toEqual({ atvCharterPrice: 1800 });
    expect(result.metadata.itineraryContent).toBe("<ul><li>Pick-up</li></ul>");
  });
});
