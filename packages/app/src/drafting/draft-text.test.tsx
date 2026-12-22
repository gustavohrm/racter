import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DraftText, endOf } from "./draft-text";

describe("endOf", () => {
  it("leaves a short text whole", () => {
    expect(endOf(" *nods* Yes. ")).toBe("*nods* Yes.");
  });

  it("starts the end of a long one at a sentence", () => {
    const end = `*She looks up.* ${"The rain goes on. ".repeat(10)}Well?`;

    const shown = endOf(`${"Nobody spoke for a while. ".repeat(30)}${end}`);

    expect(shown).toMatch(/^… Nobody spoke/);
    expect(shown).toMatch(/Well\?$/);
    expect(shown.length).toBeLessThanOrEqual(322);
  });

  it("drops the asterisk of an action whose beginning is cut off", () => {
    const shown = endOf(`*${"He walks on. ".repeat(40)}* Done.`);

    expect(shown).not.toContain("*");
  });
});

describe("DraftText", () => {
  it("sets an action in italics, also while its end is still being written", () => {
    const { container, rerender } = render(<DraftText text="*nods* Yes." />);
    expect(container.innerHTML).toBe("<em>nods</em> Yes.");

    rerender(<DraftText text="Yes. *turns aw" isWriting />);
    expect(container.innerHTML).toBe("Yes. <em>turns aw</em>");

    rerender(<DraftText text="2 * 3" />);
    expect(container.innerHTML).toBe("2 * 3");
  });
});
