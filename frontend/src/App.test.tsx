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
    for (const title of ["Потужність навантаження: запит і забезпечення", "Потужність за джерелами", "Заряд акумулятора", "Температура акумулятора", "Запас води", "Запас палива", "Температура в приміщенні та надворі", "Напруга", "Струм"]) {
      expect(await screen.findByRole("figure", { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole("cell", { name: "Системи безпеки життя" })).toBeInTheDocument();
    expect(screen.getAllByText("Ніколи").length).toBeGreaterThan(0);
    expect(screen.getByRole("region", { name: "ML-оцінка аномалій" })).toHaveTextContent("Поки недоступно");
    expect(screen.getByRole("region", { name: "План оптимізації" })).toHaveTextContent("Очікує модуль оптимізації ресурсів на бекенді (B4).");
    expect(screen.getByRole("region", { name: "Лімітуючий ресурс" })).toHaveTextContent("Поки недоступно");
    expect(screen.getByRole("button", { name: "Підтвердити план" })).toBeDisabled();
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

  it("with the real backend: sends object_id + scenario_id + speed, explains manual stepping, hides mock controls", async () => {
    const b2 = fakeB2Backend();
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: b2.fetch }));
    renderAt("/demo");
    expect(await screen.findByText(/Симульований час рухається лише за вашою командою/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Крок" })).toBeDisabled();
    expect(screen.queryByRole("heading", { name: "Демо-керування (лише тестові дані)" })).not.toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Старт" });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.selectOptions(screen.getByLabelText("Сценарій"), "extended-outage");
    await userEvent.click(start);
    expect(b2.posts.find((p) => p.path === "/api/v1/simulation/start")?.body).toEqual({ object_id: "school-a1", scenario_id: "extended-outage", speed_factor: 60 });
    expect(await screen.findByText("Запущено")).toBeInTheDocument();
    // Step × 10 = ten explicit POST /step calls; polling itself never posts.
    await userEvent.selectOptions(screen.getByLabelText("Кроків за натискання"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Крок × 10" }));
    await waitFor(() => expect(b2.posts.filter((p) => p.path === "/api/v1/simulation/step")).toHaveLength(10));
    expect(await screen.findByText("00:10")).toBeInTheDocument();
  });
});

describe("Real backend B2 shapes (HTTP adapter against a fake B2 server)", () => {
  it("Resident handles autonomy_hours=null and reads indoor temperature from telemetry", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeB2Backend({ running: true }).fetch }));
    renderAt("/?object=school-a1");
    expect(await screen.findByRole("heading", { level: 2, name: "Школа А1" })).toBeInTheDocument();
    expect(await screen.findByText(/Бекенд ще не надає прогноз/)).toBeInTheDocument();
    expect(await screen.findByText("19,5 °C")).toBeInTheDocument();
    // A telemetry reading has no health threshold: no "OK" badge is implied.
    expect(within(screen.getByRole("article", { name: "Температура в приміщенні" })).queryByText("Норма")).not.toBeInTheDocument();
    expect(await screen.findByText("Почалося відключення зовнішньої мережі.")).toBeInTheDocument();
    expect(screen.getByRole("note", { name: "" })).toHaveTextContent(/Жива симуляція/);
  });

  it("Dispatcher shows null autonomy as unavailable and marks the live object", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeB2Backend({ running: true }).fetch }));
    renderAt("/dispatcher");
    const row = (await screen.findByRole("link", { name: "Школа А1" })).closest("tr")!;
    expect(within(row).getAllByRole("cell")[2]).toHaveTextContent("Недоступно"); // autonomy column
    expect(await within(row).findByText("Жива симуляція")).toBeInTheDocument();
    expect(within(row).getByText(/без класифікації: 1/)).toBeInTheDocument();
  });

  it("Analytics charts real B2 telemetry on a simulated-time axis", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeB2Backend({ running: true }).fetch }));
    renderAt("/analytics/school-a1");
    expect(await screen.findByRole("figure", { name: "Потужність за джерелами" })).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("Вісь часу: симульований час від початку сценарію.")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Сонячна генерація" })).toBeInTheDocument();
    // Keys the fake backend does not send stay "unavailable" — never invented.
    const fuel = screen.getByText("Запас палива", { selector: "figcaption" }).closest("figure")!;
    expect(fuel).toHaveTextContent("Для цього об'єкта немає телеметрії.");
  });
});

/**
 * Minimal fake of the backend B2 API (shapes from backend/app/models/api.py
 * and app/modules/view.py): one object, autonomy_hours null, live detail
 * without telemetry/alerts, timeseries keyed by telemetry key with
 * SIMULATED-MINUTE timestamps, real journal events, no autoplay.
 */
function fakeB2Backend({ running = false }: { running?: boolean } = {}) {
  const posts: { path: string; body: unknown }[] = [];
  const state = { object_id: running ? "school-a1" : null, scenario_id: running ? "extended-outage" : null, running, sim_time: running ? 30 : 0, real_time: 0, speed_factor: 1 };
  const L = (en: string, uk: string) => ({ en, uk });
  const summary = { id: "school-a1", name: L("School A1", "Школа А1"), category: "school", status: "degraded", autonomy_hours: null, alerts: 1 };
  const detail = {
    ...summary,
    description: L("Demo school", "Демо-школа"),
    resources: [
      { resource_id: "battery-dc", name: L("Battery", "Акумулятор"), unit: "kWh", level: 60, capacity: 100, status: "ok", trend: "falling" },
      { resource_id: "heat-system", name: L("Heating", "Опалення"), unit: "kW", level: 40, capacity: 60, status: "ok", trend: "stable" },
    ],
    timeseries: [],
    alerts: [],
  };
  const ch = (key: string, unit: string, v: number) => ({ resource_id: key, quantity: key, unit, data: [1, 2, 3].map((m) => ({ ts: m, value: v + m })) });
  const series = [ch("grid_power_kw", "kW", 0), ch("solar_power_kw", "kW", 5), ch("voltage_v", "V", 228), ch("indoor_temperature_c", "degC", 16.5)];
  const events = [{ id: "e1", object_id: "school-a1", code: "grid.outage.started", severity: "warning", message: L("External grid outage started.", "Почалося відключення зовнішньої мережі."), params: {}, raised_at: "2026-12-12T10:00:00Z", resolved_at: null, decision: null }];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), "http://b2.test");
    const path = url.pathname;
    if (init?.method === "POST") {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      posts.push({ path, body });
      if (path.endsWith("/start")) {
        Object.assign(state, { object_id: body.object_id, scenario_id: body.scenario_id, running: true, sim_time: 0, speed_factor: body.speed_factor ?? 1 });
        return json({ started: true, object_id: body.object_id, scenario_id: body.scenario_id });
      }
      if (path.endsWith("/step")) {
        if (state.running) state.sim_time += 1;
        return json({ sim_time: state.sim_time, running: state.running });
      }
      if (path.endsWith("/stop")) return (state.running = false), json({ stopped: true });
      return json({ reset: true });
    }
    if (path === "/api/v1/objects") return json([summary]);
    if (path === "/api/v1/objects/school-a1") return json(detail);
    if (path === "/api/v1/objects/school-a1/timeseries") {
      const key = url.searchParams.get("resource");
      const limit = Number(url.searchParams.get("limit") ?? 200);
      return json(series.filter((c) => !key || c.quantity === key).map((c) => ({ ...c, data: c.data.slice(-limit) })));
    }
    if (path === "/api/v1/events") return json(events);
    if (path === "/api/v1/simulation/status") return json(state);
    return json({ detail: "Not Found" }, 404);
  };
  return { fetch, posts };
}
