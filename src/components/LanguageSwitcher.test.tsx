import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/i18n/LanguageContext";
import LanguageSwitcher from "./LanguageSwitcher";
import Footer from "./Footer";

function mockBrowserLocale(languages: string[], timeZone: string) {
  Object.defineProperty(window.navigator, "languages", {
    configurable: true,
    value: languages,
  });
  Object.defineProperty(window.navigator, "language", {
    configurable: true,
    value: languages[0] ?? "en",
  });
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
    () =>
      ({
        resolvedOptions: () => ({ timeZone }),
      }) as Intl.DateTimeFormat,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = "ar";
  document.documentElement.dir = "rtl";
  mockBrowserLocale(["ar-EG"], "Africa/Cairo");
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderWithProvider() {
  return render(
    <LanguageProvider>
      <LanguageSwitcher />
      <Footer />
    </LanguageProvider>,
  );
}

describe("LanguageSwitcher", () => {
  it("defaults to Arabic for an Egyptian/Arabic browser", () => {
    renderWithProvider();
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("defaults to Arabic from Egypt time zone even with English browser language", () => {
    mockBrowserLocale(["en-US"], "Africa/Cairo");
    renderWithProvider();
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("defaults to English outside Arabic language/region signals", () => {
    mockBrowserLocale(["en-US"], "America/New_York");
    renderWithProvider();
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("manual choice overrides region detection and persists", async () => {
    const user = userEvent.setup();
    mockBrowserLocale(["en-US"], "America/New_York");
    window.localStorage.setItem("locale", "ar");
    renderWithProvider();
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("ar");
    await user.selectOptions(select, "en");
    expect(window.localStorage.getItem("locale")).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("switches the active language and translated text", async () => {
    const user = userEvent.setup();
    renderWithProvider();

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    await user.selectOptions(select, "en");

    expect(select.value).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(screen.getByText(/Work\. Verified\. Trusted\./)).not.toBeNull();
  });

  it("persists the selected language to localStorage", async () => {
    const user = userEvent.setup();
    renderWithProvider();

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    await user.selectOptions(select, "en");

    expect(window.localStorage.getItem("locale")).toBe("en");
  });

  it("restores a previously selected language on mount", () => {
    window.localStorage.setItem("locale", "en");
    renderWithProvider();

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("falls back to Arabic when used without a provider", () => {
    render(<LanguageSwitcher />);
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("ar");
  });
});
