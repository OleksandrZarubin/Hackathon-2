import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "./App";
import type { AppMode } from "./app/appMode";
import { setApiAdapter } from "./api/client";
import { createMockAdapter } from "./api/adapters/mockAdapter";
import { createHttpAdapter } from "./api/adapters/httpAdapter";
import type { ApiAdapter } from "./api/adapter";
import { ApiError } from "./api/errors";
import { NAV_ROUTES } from "./app/routes";

function renderAt(path: string, mode: AppMode = "operator") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes mode={mode} />
    </MemoryRouter>,
  );
}

describe("app shell", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it.each(NAV_ROUTES.map((r) => r.navTo))("route %s renders a heading without console errors", async (path) => {
    renderAt(path);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await screen.findByRole("navigation");
  });

  it("shows navigation, mock banner and data-source badge", async () => {
    renderAt("/");
    const nav = screen.getByRole("navigation");
    for (const label of ["Статус громади", "Диспетчер", "Аналітика", "Журнал подій", "Демо-панель"]) {
      expect(within(nav).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole("note")).toHaveTextContent("демонстраційні дані");
    expect(screen.getByTestId("api-mode")).toHaveTextContent("Тестові дані");
    await screen.findByRole("heading", { level: 2 });
  });

  it("public mode hides the Demo panel from navigation and routing", async () => {
    renderAt("/demo", "public");
    expect(await screen.findByRole("heading", { name: "Сторінку не знайдено" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation")).queryByRole("link", { name: "Демо-панель" })).not.toBeInTheDocument();
    expect(screen.getByText("Публічний режим")).toBeInTheDocument();
  });

  it("switches language at runtime and persists it", async () => {
    renderAt("/dispatcher");
    await screen.findByRole("heading", { name: "Диспетчерська панель" });
    await userEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(await screen.findByRole("heading", { name: "Dispatcher Dashboard" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "City Hospital B2" })).toBeInTheDocument();
    expect(localStorage.getItem("seac-lang")).toBe("en");
  });

  it("shows a localized error with retry when the backend is unreachable", async () => {
    const offline = createHttpAdapter({ baseUrl: "", fetchImpl: async () => { throw new TypeError("Failed to fetch"); } });
    setApiAdapter(offline);
    renderAt("/dispatcher");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не вдається з'єднатися із сервером.");
    expect(screen.getByRole("button", { name: "Повторити" })).toBeInTheDocument();
  });

  it("renders a not-found page for unknown routes", async () => {
    renderAt("/nope");
    expect(await screen.findByRole("heading", { name: "Сторінку не знайдено" })).toBeInTheDocument();
  });
});

describe("Resident Dashboard", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("shows the selected object's energy reserve, autonomy and services", async () => {
    renderAt("/?object=school-a1");
    expect(await screen.findByRole("heading", { level: 2, name: "Школа А1 — Шевченківський район" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Запас енергії" })).toHaveTextContent("85%");
    expect(screen.getByText("Прогноз автономності")).toBeInTheDocument();
    for (const name of ["Водопостачання", "Опалення", "Зв'язок", "Ліфт", "Температура в приміщенні"]) {
      expect(screen.getByRole("article", { name })).toBeInTheDocument();
    }
    // School has no connectivity resource → not applicable, not "OK".
    expect(within(screen.getByRole("article", { name: "Зв'язок" })).getByText("Не передбачено")).toBeInTheDocument();
    expect(screen.getByText(/Оновлено о/)).toBeInTheDocument();
  });

  it("hides missing equipment and marks missing storage as not applicable", async () => {
    renderAt("/?object=shelter-c3");
    await screen.findByRole("heading", { level: 2, name: "Укриття громади В3" });
    expect(screen.queryByRole("article", { name: "Ліфт" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Запас енергії" })).getByText("Не передбачено")).toBeInTheDocument();
  });

  it("switches object via the selector and remembers it", async () => {
    renderAt("/?object=school-a1");
    await screen.findByRole("heading", { level: 2, name: "Школа А1 — Шевченківський район" });
    await userEvent.selectOptions(screen.getByLabelText("Об'єкт"), "hospital-b2");
    expect(await screen.findByRole("heading", { level: 2, name: "Міська лікарня Б2" })).toBeInTheDocument();
    expect(localStorage.getItem("seac-object")).toBe("hospital-b2");
  });
});

describe("Dispatcher Dashboard", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("lists every object from the API with reserves and maintenance", async () => {
    renderAt("/dispatcher");
    expect(await screen.findByRole("link", { name: "Водонасосна станція Д4" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(1 + 4);
    expect(screen.getAllByRole("meter").length).toBeGreaterThan(4);
    expect(screen.getByText(/прострочено: 1/)).toBeInTheDocument();
  });

  it("filters by category and search, and sorts by name", async () => {
    renderAt("/dispatcher");
    await screen.findByRole("link", { name: "Міська лікарня Б2" });
    await userEvent.selectOptions(screen.getByLabelText("Категорія"), "hospital");
    expect(screen.getAllByRole("row")).toHaveLength(2);
    await userEvent.selectOptions(screen.getByLabelText("Категорія"), "");
    await userEvent.type(screen.getByLabelText("Пошук"), "укриття");
    expect(screen.getAllByRole("row")).toHaveLength(2);
    await userEvent.clear(screen.getByLabelText("Пошук"));
    await userEvent.click(screen.getByRole("button", { name: /^Об'єкт/ }));
    const names = screen.getAllByRole("rowheader").map((c) => c.textContent);
    expect(names).toEqual([...names].sort((a, b) => (a ?? "").localeCompare(b ?? "", "uk")));
  });

  it("navigates to analytics when a row is clicked", async () => {
    renderAt("/dispatcher");
    await userEvent.click(await screen.findByRole("link", { name: "Укриття громади В3" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Укриття громади В3" })).toBeInTheDocument();
  });
});

describe("Object Analytics", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("renders resources, charts, consumers and honest placeholders", async () => {
    renderAt("/analytics/school-a1");
    expect(await screen.findByRole("heading", { level: 2, name: "Школа А1 — Шевченківський район" })).toBeInTheDocument();
    for (const title of ["Споживання і генерація", "Заряд акумулятора", "Вода", "Температура в приміщенні", "Запас пального", "Напруга", "Струм"]) {
      expect(await screen.findByRole("figure", { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole("cell", { name: "Системи безпеки життя" })).toBeInTheDocument();
    expect(screen.getAllByText("Ніколи").length).toBeGreaterThan(0);
    expect(screen.getByRole("region", { name: "ML-оцінка аномалій" })).toHaveTextContent("Поки недоступно");
    expect(screen.getByRole("region", { name: "План економії ресурсів" })).toBeInTheDocument();
  });

  it("shows unavailable sections for telemetry the object does not have", async () => {
    renderAt("/analytics/shelter-c3");
    await screen.findByRole("heading", { level: 2, name: "Укриття громади В3" });
    await waitFor(() => expect(screen.getAllByText("Для цього об'єкта немає телеметрії.").length).toBeGreaterThanOrEqual(4));
  });

  it("states that consumers/equipment are unavailable when the API omits them (current contract)", async () => {
    const base = createMockAdapter();
    const contractOnly: ApiAdapter = {
      ...base,
      getObject: async (id) => {
        const { consumers: _c, equipment: _e, maintenance: _m, anomaly_score: _a, ...rest } = await base.getObject(id);
        return rest;
      },
    };
    setApiAdapter(contractOnly);
    renderAt("/analytics/school-a1");
    expect(await screen.findByText("API поки не надає дані про споживачів.")).toBeInTheDocument();
    expect(screen.getByText("API поки не надає стан обладнання.")).toBeInTheDocument();
  });
});

describe("Event Journal", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("filters by severity and shows the empty state when nothing matches", async () => {
    renderAt("/events");
    await screen.findByText(/Показано:/);
    await userEvent.selectOptions(screen.getByLabelText("Серйозність"), "critical");
    await waitFor(() => expect(screen.getAllByRole("row").slice(1).every((r) => within(r).queryByText("Критично"))).toBe(true));
    await userEvent.type(screen.getByLabelText("Пошук за кодом або текстом"), "zzz-no-match");
    expect(await screen.findByText("Жодна подія не відповідає фільтрам.")).toBeInTheDocument();
  });
});

describe("Demo Control Panel", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("starts a scenario and reflects the running status", async () => {
    renderAt("/demo");
    const start = await screen.findByRole("button", { name: "Старт" });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.click(start);
    expect(await screen.findByText("Запущено")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Пауза" })).toBeEnabled();
    expect(screen.getByRole("heading", { name: "Демо-керування (лише тестові дані)" })).toBeInTheDocument();
  });

  it("shows a localized error when a POST fails", async () => {
    const base = createMockAdapter();
    setApiAdapter({ ...base, startSimulation: async () => { throw new ApiError("http", "/api/v1/simulation/start", 500); } });
    renderAt("/demo");
    const start = await screen.findByRole("button", { name: "Старт" });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.click(start);
    expect(await screen.findByText("Дія не вдалася: старт")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Помилка сервера (500).");
  });

  it("disables unsupported controls with the real backend adapter", async () => {
    const base = createMockAdapter();
    const http = createHttpAdapter({ baseUrl: "", fetchImpl: async () => new Response(JSON.stringify({ scenario_id: null, running: false, sim_time: 0, real_time: 0, speed_factor: 1 })) });
    setApiAdapter({ ...http, listObjects: base.listObjects });
    renderAt("/demo");
    expect(await screen.findByText("API поки не підтримує зміну швидкості.")).toBeInTheDocument();
    expect(screen.getByLabelText("Швидкість")).toBeDisabled();
    expect(screen.queryByRole("heading", { name: "Демо-керування (лише тестові дані)" })).not.toBeInTheDocument();
  });
});
