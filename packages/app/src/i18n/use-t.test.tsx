import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { i18n, t } from "./i18n";
import { useT } from "./use-t";

function Greeting() {
  const translate = useT();
  return <p>{translate("frame.nav.home")}</p>;
}

describe("the interface's language", () => {
  beforeAll(() => i18n.init({ locale: "en" }));

  it("translates a key to its English text", () => {
    expect(t("pages.notFound.home")).toBe("Go home");
  });

  it("gives components the translate function", () => {
    render(<Greeting />);

    expect(screen.getByText("Stories")).toBeInTheDocument();
  });
});
