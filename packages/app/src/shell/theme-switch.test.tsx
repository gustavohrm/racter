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

describe("the theme menu", () => {
  it("offers the system's setting, light, and dark", () => {
    render(<ThemeSwitch />);

    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["System", "Light", "Dark"]);
  });

  it("is labelled for assistive technology", () => {
    render(<ThemeSwitch />);

    expect(screen.getByRole("combobox", { name: "Theme" })).toBeInTheDocument();
  });

  it("applies dark to the page and remembers it", async () => {
    render(<ThemeSwitch />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "Dark");

    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("dark");
  });

  it("applies light to the page", async () => {
    render(<ThemeSwitch />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "Light");

    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });

  it("forgets the choice when the system's setting is picked again", async () => {
    render(<ThemeSwitch />);
    const menu = screen.getByRole("combobox", { name: "Theme" });
    await userEvent.selectOptions(menu, "Dark");
    await userEvent.selectOptions(menu, "System");

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(menu).toHaveValue("system");
  });
});
