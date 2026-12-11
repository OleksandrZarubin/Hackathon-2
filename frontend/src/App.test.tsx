import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "./App";
import { setApiAdapter } from "./api/client";
import { createMockAdapter } from "./api/adapters/mockAdapter";
import type { ApiAdapter } from "./api/adapter";
import { ApiError } from "./api/errors";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("app shell", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("renders navigation for all five screens in Ukrainian by default", async () => {
    renderAt("/");
    const nav = screen.getByRole("navigation");
    for (const label of ["Статус громади", "Диспетчер", "Аналітика", "Журнал подій", "Демо-панель"]) {
      expect(within(nav).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(await screen.findByRole("heading", { level: 1, name: "Статус енергопостачання громади" })).toBeInTheDocument();
    expect(screen.getByTestId("api-mode")).toHaveTextContent("Тестові дані");
  });

  it("switches language at runtime", async () => {
    renderAt("/dispatcher");
    await screen.findByRole("heading", { name: "Диспетчерська панель" });
    await userEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(await screen.findByRole("heading", { name: "Dispatcher Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "EN" })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByRole("link", { name: "City Hospital B2" })).toBeInTheDocument();
  });

  it("renders every object from the data source, not a fixed list", async () => {
    renderAt("/dispatcher");
    expect(await screen.findByText("Водонасосна станція Д4")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(1 + 4);
  });

  it("deep-links to object analytics", async () => {
    renderAt("/analytics/shelter-c3");
    expect(await screen.findByRole("heading", { level: 2, name: "Укриття громади В3" })).toBeInTheDocument();
    expect(screen.getByText("Питна вода")).toBeInTheDocument();
  });

  it("shows a localized error with retry when the backend is unreachable", async () => {
    const failing = { ...createMockAdapter(), mode: "http", listObjects: async () => { throw new ApiError("network", "/api/v1/objects"); } } satisfies ApiAdapter;
    setApiAdapter(failing);
    renderAt("/dispatcher");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не вдається з'єднатися із сервером.");
    expect(screen.getByRole("button", { name: "Повторити" })).toBeInTheDocument();
  });

  it("renders a not-found page for unknown routes", async () => {
    renderAt("/nope");
    expect(await screen.findByRole("heading", { name: "Сторінку не знайдено" })).toBeInTheDocument();
  });
});
