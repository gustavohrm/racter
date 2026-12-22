import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";

import { i18n } from "../i18n";
import { theme } from "./theme";
import { ThemeSwitch } from "./theme-switch";

const STORAGE_KEY = "racter:theme";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  theme.init();
});

describe("the theme control", () => {
  it("offers the system's setting, light, and dark", () => {
    render(<ThemeSwitch />);

    const names = screen.getAllByRole("radio").map((choice) => choice.closest("label")?.textContent);
    expect(names).toEqual(["System", "Light", "Dark"]);
  });

  it("is labelled for assistive technology", () => {
    render(<ThemeSwitch />);

    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  });

  it("applies dark to the page and remembers it", async () => {
    render(<ThemeSwitch />);
    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));

    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("dark");
  });

  it("applies light to the page", async () => {
    render(<ThemeSwitch />);
    await userEvent.click(screen.getByRole("radio", { name: "Light" }));

    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });

  it("forgets the choice when the system's setting is picked again", async () => {
    render(<ThemeSwitch />);
    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
    await userEvent.click(screen.getByRole("radio", { name: "System" }));

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.getByRole("radio", { name: "System" })).toBeChecked();
  });
});
