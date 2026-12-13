import { render, screen, waitFor, within } from "@testing-library/react";
import { action, BEYOND, comparison, forecast, metrics, mlStatus, plan } from "./test/b4Fixtures";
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
    renderAt("/status");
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
    renderAt("/status?object=school-a1");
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
    renderAt("/status?object=shelter-c3");
    await screen.findByRole("heading", { level: 2, name: "Укриття громади В3" });
    expect(screen.queryByRole("article", { name: "Ліфт" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Запас енергії" })).getByText("Не передбачено")).toBeInTheDocument();
  });

  it("switches object via the selector and remembers it", async () => {
    renderAt("/status?object=school-a1");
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

describe("resilience: every page under backend failure", () => {
  const PAGES = ["/status", "/dispatcher", "/analytics", "/analytics/school-a1", "/events", "/demo"];
  const failing = (status: number | "offline") =>
    createHttpAdapter({
      baseUrl: "",
      fetchImpl: async () => {
        if (status === "offline") throw new TypeError("Failed to fetch");
        return new Response("", { status });
      },
    });

  it.each(PAGES)("%s: offline → localized error with retry, no crash", async (path) => {
    setApiAdapter(failing("offline"));
    renderAt(path);
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("Не вдається з'єднатися із сервером."))).toBe(true);
    expect(screen.getAllByRole("button", { name: "Повторити" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it.each(PAGES)("%s: HTTP 500 → localized server error", async (path) => {
    setApiAdapter(failing(500));
    renderAt(path);
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("Помилка сервера (500)."))).toBe(true);
  });

  it.each(PAGES)("%s: pending backend → loading state", async (path) => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: () => new Promise<Response>(() => {}) }));
    renderAt(path);
    expect((await screen.findAllByRole("status")).some((s) => /Завантаження/.test(s.textContent ?? ""))).toBe(true);
  });

  it("retry recovers once the backend is back", async () => {
    setApiAdapter(failing("offline"));
    renderAt("/dispatcher");
    await screen.findByRole("alert");
    setApiAdapter(createMockAdapter());
    await userEvent.click(screen.getByRole("button", { name: "Повторити" }));
    expect(await screen.findByRole("link", { name: "Міська лікарня Б2" })).toBeInTheDocument();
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
    expect(await screen.findByText(/Результати ML надходять лише з бекенду|лише від бекенду|лише з бекенд/)).toBeInTheDocument();
    // The mock never fabricates forecasts or plans.
    expect(screen.getByRole("region", { name: "План оптимізації" })).toHaveTextContent("Недоступно для демонстраційних даних");
    expect(screen.getByRole("region", { name: "Обмежувальний ресурс" })).toHaveTextContent("Недоступно для демонстраційних даних");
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
        const { consumers: _c, equipment: _e, maintenance: _m, ...rest } = await base.getObject(id);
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
    await userEvent.click(screen.getByRole("button", { name: "Пауза" }));
    expect(await screen.findByText("На паузі")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Продовжити" })).toBeEnabled();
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

  it("with the real backend: start + resume, pause, runtime speed, manual steps; mock controls hidden", async () => {
    const b4 = fakeBackend();
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: b4.fetch }));
    renderAt("/demo");
    expect(screen.queryByRole("heading", { name: "Демо-керування (лише тестові дані)" })).not.toBeInTheDocument();
    const start = await screen.findByRole("button", { name: "Старт" });
    await waitFor(() => expect(start).toBeEnabled());
    expect(screen.getByRole("button", { name: "Крок" })).toBeDisabled();
    // Scenario list comes from GET /simulation/scenarios.
    await userEvent.click(screen.getByRole("radio", { name: "prolonged-outage" }));
    await userEvent.click(start);
    expect(b4.posts.find((p) => p.path === "/api/v1/simulation/start")?.body).toEqual({ object_id: "school-a1", scenario_id: "prolonged-outage", speed_factor: 60 });
    expect(b4.posts.map((p) => p.path)).toContain("/api/v1/simulation/resume");
    expect(await screen.findByText("Запущено")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Швидкість"), "120");
    await waitFor(() => expect(b4.posts.find((p) => p.path === "/api/v1/simulation/speed")?.body).toEqual({ speed_factor: 120 }));
    await userEvent.click(screen.getByRole("button", { name: "Пауза" }));
    expect(await screen.findByText("На паузі")).toBeInTheDocument();
    // Step × 10 = ten explicit POST /step calls; polling itself never posts.
    await userEvent.selectOptions(screen.getByLabelText("Кроків за натискання"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Крок × 10" }));
    await waitFor(() => expect(b4.posts.filter((p) => p.path === "/api/v1/simulation/step")).toHaveLength(10));
    expect(await screen.findByText("00:10")).toBeInTheDocument();
  });
});

describe("Main page", () => {
  beforeEach(() => setApiAdapter(createMockAdapter()));

  it("leads to the working demo and makes no API-backed claims", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/smart energy coordinator/i);
    expect(screen.queryByTestId("api-mode")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: /Запустити програму/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Простір симуляції" })).toBeInTheDocument();
  });

  it("public mode has no Demo, so the entry leads to the status board", async () => {
    renderAt("/", "public");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("link", { name: /Запустити програму|^Демо/ })).not.toBeInTheDocument();
    for (const a of screen.getAllByRole("link", { name: /^Статус громади/ })) expect(a).toHaveAttribute("href", "/status");
  });

  it("burger menu opens and closes with Escape", async () => {
    renderAt("/");
    await userEvent.click(screen.getByRole("button", { name: "Відкрити меню" }));
    expect(screen.getByRole("button", { name: "Закрити меню" })).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Відкрити меню" })).toHaveAttribute("aria-expanded", "false");
    await screen.findByRole("heading", { level: 1 });
  });
});

describe("Demo workspace with a live run", () => {
  it("shows blackout, flows, forecast and the ML score from the backend only", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend({ running: true }).fetch }));
    const { container } = renderAt("/demo");
    // grid.outage is an active alert of this run.
    expect(await screen.findByText("Мережі немає, працюють власні джерела")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Мережа.*Офлайн/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Сонячні панелі|Акумулятор/ }).length).toBeGreaterThan(0));
    expect(container.querySelector(".workspace__scene--blackout")).not.toBeNull();
    expect(await screen.findByText("Першим закінчиться: Електроживлення")).toBeInTheDocument();
    expect(await screen.findByText("Незвичні показання")).toBeInTheDocument();
    // The journal is a page of its own; an open alert stays visible next to the twin.
    expect(screen.getByRole("link", { name: "Журнал: активних 1" })).toHaveAttribute("href", "/events");
    expect(screen.getAllByText("Відключення зовнішньої мережі", { exact: false }).length).toBeGreaterThan(0);
  });

  it("collapsing the side panels keeps the plan, the equipment selection and the run", async () => {
    const b = fakeBackend({ running: true });
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: b.fetch }));
    renderAt("/demo");
    await userEvent.click(await screen.findByRole("button", { name: "Обчислити план" }));
    expect(await screen.findByText("Рекомендацій: 1")).toBeInTheDocument();
    const battery = () => screen.getByRole("button", { name: /Акумуляторний блок/ });
    await userEvent.click(battery());
    expect(battery()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Категорія" })).toHaveValue("battery");
    const planRequests = () => b.gets.filter((p) => p.includes("/optimization/plan")).length;

    await userEvent.click(screen.getByRole("button", { name: "Презентація" }));
    expect(screen.queryByRole("button", { name: "Обчислити перепланування" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Показати керування" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Показати аналітику" })).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(screen.getByRole("button", { name: "Показати керування" }));
    await userEvent.click(screen.getByRole("button", { name: "Показати аналітику" }));
    expect(screen.getByText("Рекомендацій: 1")).toBeInTheDocument();
    expect(battery()).toHaveAttribute("aria-pressed", "true");
    expect(planRequests()).toBe(1);
    expect(b.posts).toEqual([]);
  });

  it("does not present the last run's ML score as another object's", async () => {
    const base = createMockAdapter();
    const http = createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend({ running: true }).fetch });
    // A stopped run of school-a1 is still the latest one; another object is selected.
    setApiAdapter({ ...http, listObjects: base.listObjects, getObject: base.getObject, simulationStatus: async () => ({ ...(await http.simulationStatus()), running: false, auto_running: false }) });
    renderAt("/demo");
    expect(await screen.findByText("Незвичні показання")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Об'єкт"), "hospital-b2");
    await waitFor(() => expect(screen.queryByText("Незвичні показання")).not.toBeInTheDocument());
  });

  it("Demo keeps the navigation in a keyboard-operable menu", async () => {
    setApiAdapter(createMockAdapter());
    renderAt("/demo");
    const burger = screen.getByRole("button", { name: "Відкрити меню" });
    await userEvent.click(burger);
    const nav = screen.getByRole("navigation");
    expect(within(nav).getByRole("link", { name: "Статус громади" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(burger).toHaveFocus();
    expect(burger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(burger);
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    await userEvent.click(within(nav).getByRole("button", { name: "Налаштування" }));
    expect(burger).toHaveAttribute("aria-expanded", "false");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("computes the plan on click and confirming only journals it", async () => {
    const b = fakeBackend({ running: true });
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: b.fetch }));
    renderAt("/demo");
    await userEvent.click(await screen.findByRole("button", { name: "Обчислити план" }));
    expect(await screen.findByText(/Відключити Спортзал/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Підтвердити план" }));
    expect(await screen.findByText(/План збережено в журналі/)).toBeInTheDocument();
    expect(b.posts.map((p) => p.path)).toEqual(["/api/v1/simulation/plan/save"]);
    await userEvent.click(screen.getByRole("button", { name: "Порівняти стратегії" }));
    expect(await screen.findByText("C · Оптимізатор SEAC")).toBeInTheDocument();
  });
});

describe("Real backend shapes (HTTP adapter against a fake B3/B4 server)", () => {
  it("Resident handles autonomy_hours=null and reads indoor temperature from telemetry", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend({ running: true }).fetch }));
    renderAt("/status?object=school-a1");
    expect(await screen.findByRole("heading", { level: 2, name: "Школа А1" })).toBeInTheDocument();
    expect(await screen.findByText(/Прогнозу немає/)).toBeInTheDocument();
    expect(await screen.findByText("19,5 °C")).toBeInTheDocument();
    // A telemetry reading has no health threshold: no "OK" badge is implied.
    expect(within(screen.getByRole("article", { name: "Температура в приміщенні" })).queryByText("Норма")).not.toBeInTheDocument();
    // Real alerts (contract 0.3.1) in "Important alerts", localized from reason_code, with the category icon.
    const alertsSection = screen.getByRole("heading", { name: /Важливі сповіщення/ }).closest("section")!;
    expect(await within(alertsSection).findByText("Відключення зовнішньої мережі")).toBeInTheDocument();
    expect(within(alertsSection).getByText("Мережа")).toBeInTheDocument();
    // Recent events: only the current run (run-1), not the previous run's battery event.
    const recent = screen.getByRole("heading", { name: "Останні події" }).closest("section")!;
    expect(await within(recent).findByText("Активна")).toBeInTheDocument();
    expect(within(recent).queryByText(/Заряд акумулятора/)).not.toBeInTheDocument();
    expect(screen.getByRole("note", { name: "" })).toHaveTextContent(/Жива симуляція/);
    // Elevator state comes from the runtime state of the active run (elevator-1: false).
    expect(await within(screen.getByRole("article", { name: "Ліфт" })).findByText("Офлайн")).toBeInTheDocument();
  });

  it("Dispatcher shows null autonomy as unavailable and marks the live object", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend({ running: true }).fetch }));
    renderAt("/dispatcher");
    const row = (await screen.findByRole("link", { name: "Школа А1" })).closest("tr")!;
    expect(within(row).getAllByRole("cell")[2]).toHaveTextContent("Недоступно"); // autonomy column
    expect(await within(row).findByText("Жива симуляція")).toBeInTheDocument();
    // Summary count == len(detail.alerts) by contract: one warning, nothing unclassified.
    expect(within(row).queryByText(/без класифікації/)).not.toBeInTheDocument();
  });

  it("Event Journal defaults to the current run, filters by status and acknowledges (never resolves)", async () => {
    const b = fakeBackend({ running: true });
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: b.fetch }));
    renderAt("/events");
    expect(await screen.findByText("Відключення зовнішньої мережі")).toBeInTheDocument();
    expect(screen.queryByText(/Заряд акумулятора/)).not.toBeInTheDocument();
    expect(b.gets.some((g) => g.startsWith("/api/v1/events?") && g.includes("simulation_run_id=run-1"))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Ознайомлений" }));
    expect(b.posts.map((p) => p.path)).toContain("/api/v1/events/e1/acknowledge");
    expect(await screen.findByText("Ознайомлено", { selector: ".event-status" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ознайомлений" })).not.toBeInTheDocument();
    // History of earlier runs on request.
    await userEvent.selectOptions(screen.getByLabelText("Прогін симуляції"), "all");
    expect(await screen.findByText(/Заряд акумулятора/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Стан"), "resolved");
    await waitFor(() => expect(b.gets.some((g) => g.includes("status=resolved"))).toBe(true));
    await waitFor(() => expect(screen.queryByText("Відключення зовнішньої мережі")).not.toBeInTheDocument());
  });

  it("Analytics charts real telemetry on the simulation_minute axis", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend({ running: true }).fetch }));
    renderAt("/analytics/school-a1");
    expect(await screen.findByRole("figure", { name: "Потужність за джерелами" })).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("Вісь часу: симульований час від початку сценарію.")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Сонячна генерація" })).toBeInTheDocument();
    // Keys the fake backend does not send stay "unavailable" — never invented.
    const fuel = screen.getByText("Запас палива", { selector: "figcaption" }).closest("figure")!;
    expect(fuel).toHaveTextContent("Для цього об'єкта немає телеметрії.");
  });

  it("Analytics shows the live forecast, runtime consumers and services of the active run", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend({ running: true }).fetch }));
    renderAt("/analytics/school-a1");
    const limiting = await screen.findByRole("region", { name: "Обмежувальний ресурс" });
    expect(await within(limiting).findByText("Електроживлення")).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "Спортзал" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Обладнання під живленням в активній симуляції" })).toHaveTextContent("elevator-1");
  });

  it("Analytics computes the plan only on click, previews it virtually and journals the contract actions", async () => {
    const b4 = fakeBackend({ running: true });
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: b4.fetch }));
    renderAt("/analytics/school-a1");
    const compute = await screen.findByRole("button", { name: "Обчислити план" });
    expect(b4.gets.some((p) => p.includes("/optimization/plan"))).toBe(false);
    expect(b4.gets.some((p) => p.includes("/compare"))).toBe(false);
    await userEvent.click(compute);
    expect(await screen.findByText(/Відключити Спортзал/)).toBeInTheDocument();
    expect(b4.gets.find((p) => p.includes("/optimization/plan"))).toBe("/api/v1/simulation/optimization/plan?target_horizon_minutes=4320");
    await userEvent.click(screen.getByRole("button", { name: "Перевірити ефект" }));
    expect(await screen.findByLabelText("Результат перевірки")).toBeInTheDocument();
    expect(b4.posts.find((p) => p.path.endsWith("/virtual-execute"))?.body).toEqual({ shed_consumer_ids: ["gym"], horizon_minutes: 4320 });
    await userEvent.click(screen.getByRole("button", { name: "Підтвердити план" }));
    expect(await screen.findByText(/План збережено в журналі/)).toBeInTheDocument();
    const saved = b4.posts.find((p) => p.path.endsWith("/plan/save"))?.body as Array<{ consumer_id: string; action: string }>;
    expect(saved.map((a) => `${a.action}:${a.consumer_id}`)).toEqual(["shed:gym", "restore:cafeteria"]);
    await userEvent.click(screen.getByRole("button", { name: "Порівняти стратегії" }));
    expect(await screen.findByRole("rowheader", { name: "C · Оптимізатор SEAC" })).toBeInTheDocument();
  });

  it("Analytics explains that optimization needs this object to be the active run", async () => {
    setApiAdapter(createHttpAdapter({ baseUrl: "", fetchImpl: fakeBackend().fetch }));
    renderAt("/analytics/school-a1");
    expect((await screen.findAllByText(/Доступно, коли цей об'єкт є активною симуляцією/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Обчислити план" })).not.toBeInTheDocument();
  });
});

/**
 * Minimal fake of the backend B3/B4 API (shapes from contracts/openapi.json):
 * one object, live detail without telemetry/alerts, timeseries keyed by
 * telemetry key with SIMULATED-MINUTE timestamps, journal events, the
 * scenario catalogue, the auto-advance loop flags and the optimizer endpoints.
 */
function fakeBackend({ running = false }: { running?: boolean } = {}) {
  const posts: { path: string; body: unknown }[] = [];
  const gets: string[] = [];
  const state = { object_id: running ? "school-a1" : null, simulation_run_id: running ? "run-1" : null, scenario_id: running ? "extended-outage" : null, running, auto_running: running, sim_time: running ? 30 : 0, real_time: 0, speed_factor: 60 };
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
  // Contract 0.3.1: ts = real UNIX seconds of the virtual instant; simulation_minute = the axis.
  const ch = (key: string, unit: string, v: number) => ({ resource_id: key, quantity: key, unit, data: [1, 2, 3].map((m) => ({ ts: 1_765_000_000 + m * 60, simulation_minute: m, value: v + m, created_at: "2026-12-12T10:00:00Z" })) });
  const series = [ch("grid_power_kw", "kW", 0), ch("solar_power_kw", "kW", 5), ch("voltage_v", "V", 228), ch("indoor_temperature_c", "degC", 16.5)];
  const events = [
    { id: "e1", object_id: "school-a1", simulation_run_id: "run-1", code: "grid.outage", severity: "warning", status: "active", message: L("External grid outage.", "Відключення зовнішньої мережі."), params: {}, raised_at: "2026-12-12T10:00:00Z", acknowledged_at: null, resolved_at: null, decision: null },
    { id: "e0", object_id: "school-a1", simulation_run_id: "run-0", code: "battery.low_reserve", severity: "warning", status: "resolved", message: L("Battery low.", "Акумулятор низький."), params: {}, raised_at: "2026-12-11T10:00:00Z", acknowledged_at: null, resolved_at: "2026-12-11T11:00:00Z", decision: null },
  ];
  /** detail.alerts = the current run's non-resolved events (AlertItem projection). */
  const alerts = () =>
    state.simulation_run_id
      ? events
          .filter((e) => e.simulation_run_id === state.simulation_run_id && e.status !== "resolved")
          .map((e) => ({ id: e.id, object_id: e.object_id, type: e.code.split(".")[0], reason_code: e.code, severity: e.severity, status: e.status, timestamp: e.raised_at, message: e.message, params: e.params, acknowledged_at: e.acknowledged_at, resolved_at: e.resolved_at }))
      : [];
  const scenarios = ["normal-day", "extended-outage", "prolonged-outage"].map((id) => ({ id, name: L(id, id), description: L("", ""), duration_minutes: 1440, step_seconds: 60 }));
  const runtime = {
    object_id: "school-a1",
    scenario_id: "extended-outage",
    sim_time_minutes: 30,
    consumers: [
      { consumer_id: "life-safety", name: L("Life safety", "Безпека життя"), priority: "critical", sheddable: false, served: true, unserved_reason: null },
      { consumer_id: "gym", name: L("Gym", "Спортзал"), priority: "deferrable", sheddable: true, served: false, unserved_reason: "insufficient_supply" },
      { consumer_id: "cafeteria", name: L("Cafeteria", "Їдальня"), priority: "normal", sheddable: true, served: true, unserved_reason: null },
    ],
    services: { "elevator-1": false, "boiler-1": true },
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), "http://b4.test");
    const path = url.pathname;
    if (init?.method === "POST") {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      posts.push({ path, body });
      if (path.endsWith("/start")) {
        Object.assign(state, { object_id: body.object_id, scenario_id: body.scenario_id, running: true, auto_running: false, sim_time: 0, speed_factor: body.speed_factor ?? 1 });
        return json({ started: true, object_id: body.object_id, scenario_id: body.scenario_id });
      }
      if (path.endsWith("/resume")) return (state.auto_running = true), json({ resumed: true, auto_running: true });
      if (path.endsWith("/pause")) return (state.auto_running = false), json({ paused: true });
      if (path.endsWith("/speed")) return (state.speed_factor = body.speed_factor), json({ speed_factor: body.speed_factor });
      if (path.endsWith("/step")) {
        if (state.running) state.sim_time += 1;
        return json({ sim_time: state.sim_time, running: state.running });
      }
      if (path.endsWith("/stop")) return (state.running = false), (state.auto_running = false), json({ stopped: true });
      if (path.endsWith("/virtual-execute")) return json({ object_id: "school-a1", scenario_id: "extended-outage", shed_consumer_ids: body.shed_consumer_ids, metrics: metrics({ overall: BEYOND }) });
      if (path.endsWith("/plan/save")) return json({ plan_id: "plan-1", scenario_id: "extended-outage", created_at: "2026-12-12T10:00:00Z", actions: body });
      const ack = path.match(/^\/api\/v1\/events\/([^/]+)\/acknowledge$/);
      if (ack) {
        const ev = events.find((e) => e.id === decodeURIComponent(ack[1]));
        if (!ev || ev.status === "resolved") return json({ detail: "Not found" }, 404);
        Object.assign(ev, { status: "acknowledged", acknowledged_at: "2026-12-12T10:05:00Z" });
        return json(ev);
      }
      return json({ reset: true });
    }
    gets.push(path + url.search);
    const active = () => (state.scenario_id ? null : json({ detail: "No simulation is currently active" }, 409));
    if (path === "/api/v1/objects") return json([{ ...summary, alerts: alerts().length }]);
    if (path === "/api/v1/objects/school-a1") return json({ ...detail, alerts: alerts() });
    if (path === "/api/v1/objects/school-a1/timeseries") {
      const key = url.searchParams.get("resource");
      const limit = Number(url.searchParams.get("limit") ?? 200);
      return json(series.filter((c) => !key || c.quantity === key).map((c) => ({ ...c, data: c.data.slice(-limit) })));
    }
    if (path === "/api/v1/events") {
      const run = url.searchParams.get("simulation_run_id");
      const st = url.searchParams.get("status");
      return json(events.filter((e) => (!run || e.simulation_run_id === run) && (!st || e.status === st)));
    }
    if (path === "/api/v1/simulation/status") return json(state);
    if (path === "/api/v1/simulation/scenarios") return json(scenarios);
    if (path === "/api/v1/simulation/runtime-state") return active() ?? json(runtime);
    if (path === "/api/v1/simulation/forecast") return active() ?? json(forecast());
    if (path === "/api/v1/simulation/optimization/plan") {
      return active() ?? json(plan({ actions: [action("gym", { priority: "deferrable" }), action("cafeteria", { action: "restore", reason_code: "optimizer.no_shed_needed", estimated_power_saving_kw: 0 })] }));
    }
    if (path === "/api/v1/simulation/ml/status") return json(mlStatus(state.scenario_id ? { active_object_compatible: true, current_score: 0.61, current_is_anomaly: true, score_history: [{ ts_minute: 29, score: 0.41, is_anomaly: false }, { ts_minute: 30, score: 0.61, is_anomaly: true }] } : {}));
    if (path === "/api/v1/simulation/compare") return active() ?? json(comparison());
    return json({ detail: "Not Found" }, 404);
  };
  return { fetch, posts, gets };
}
