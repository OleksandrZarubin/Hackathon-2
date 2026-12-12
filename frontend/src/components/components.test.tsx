import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import AutonomyIndicator from "./AutonomyIndicator";
import DataFreshness from "./DataFreshness";
import ResourceLevelBar from "./ResourceLevelBar";
import ServiceStatusCard from "./ServiceStatusCard";
import StatusBadge from "./StatusBadge";
import TelemetryChart from "./TelemetryChart";
import AnomalyPanel from "./AnomalyPanel";
import { AcknowledgeButton, EventIcon, EventStatusBadge } from "./EventBits";
import { OptimizationPlanPanel, PlanConfirmation, ResourceAutonomyPanel, StrategyComparisonPanel } from "./OptimizerPanels";
import { action, comparison, forecast, plan, mlStatus } from "../test/b4Fixtures";
import userEvent from "@testing-library/user-event";
import { ErrorState } from "./states";
import { ApiError } from "../api/errors";
import { setApiAdapter } from "../api/client";
import { createMockAdapter } from "../api/adapters/mockAdapter";

describe("shared components", () => {
  it("StatusBadge shows text, not just colour", () => {
    render(<StatusBadge status="not_applicable" />);
    expect(screen.getByText("Не передбачено")).toBeInTheDocument();
  });

  it("ServiceStatusCard hides the value for not-applicable services", () => {
    render(<ServiceStatusCard service="water" status="not_applicable" value="99%" />);
    expect(screen.queryByText("99%")).not.toBeInTheDocument();
    expect(screen.getByText("На цьому об'єкті такої системи немає.")).toBeInTheDocument();
  });

  it("ResourceLevelBar exposes a meter with reserve; no fake % without capacity", () => {
    const { rerender } = render(<ResourceLevelBar level={25} capacity={100} unit="kWh" status="degraded" reserve={20} label="АКБ" />);
    expect(screen.getByRole("meter", { name: "АКБ" })).toHaveAttribute("aria-valuenow", "25");
    rerender(<ResourceLevelBar level={42} capacity={null} unit="kW" status="ok" label="Мережа" />);
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText("42 кВт")).toBeInTheDocument();
  });

  it("AutonomyIndicator labels mock values as a demo estimate and handles missing data", () => {
    setApiAdapter(createMockAdapter());
    const { rerender } = render(<AutonomyIndicator autonomy={{ value: 3, unit: "h" }} />);
    expect(screen.getByText("Демо-оцінка (тестові дані)")).toBeInTheDocument();
    rerender(<AutonomyIndicator autonomy={null} />);
    expect(screen.getByText("Недоступно")).toBeInTheDocument();
  });

  it("DataFreshness flags stale data", () => {
    render(<DataFreshness updatedAt={new Date()} isStale pollMs={2000} />);
    expect(screen.getByText(/дані можуть бути застарілими/)).toBeInTheDocument();
  });

  it("ErrorState localizes API errors", async () => {
    await i18n.changeLanguage("en");
    const retry = vi.fn();
    render(<ErrorState error={new ApiError("timeout", "/x")} onRetry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The server did not respond in time.");
  });

  it("TelemetryChart renders a figure with a data table view", () => {
    render(
      <TelemetryChart
        title="Напруга"
        section={{ group: "voltage", unit: "V", channels: [{ resource_id: "voltage_v", quantity: "voltage_v", unit: "V", data: [{ ts: 1_765_000_000, simulation_minute: 0, value: 229 }, { ts: 1_765_000_060, simulation_minute: 1, value: 231 }] }] }}
      />,
    );
    expect(screen.getByRole("figure", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("Показати таблицею")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("231 В")).toBeInTheDocument();
  });

  it("TelemetryChart plots simulation_minute and shows the virtual clock from ts", () => {
    // ts = real UNIX seconds of the virtual instant (run start + minute·60).
    const data = (v: number) => [{ ts: 1_765_000_600, simulation_minute: 10, value: v }, { ts: 1_765_004_500, simulation_minute: 75, value: v + 1 }];
    render(
      <TelemetryChart
        title="Температура"
        section={{ group: "temperature", unit: "degC", channels: [{ resource_id: "indoor_temperature_c", quantity: "indoor_temperature_c", unit: "degC", data: data(20) }, { resource_id: "outdoor_temperature_c", quantity: "outdoor_temperature_c", unit: "degC", data: data(-3) }] }}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Симульований час" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Віртуальний годинник" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "У приміщенні" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Надворі" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "01:15" })).toBeInTheDocument();
  });

  it("AnomalyPanel shows unavailable or loading, and a score only when the backend sends one", () => {
    const { rerender } = render(<AnomalyPanel />);
    const panel = () => screen.getByRole("region", { name: "ML-детектор аномалій (Isolation Forest)" });
    expect(panel()).toHaveTextContent("Недоступно");
    expect(panel()).toHaveTextContent(/коли працюватиме симуляція/);
    rerender(<AnomalyPanel loading />);
    expect(screen.getByRole("status")).toHaveTextContent("Завантаження стану моделі");
    // No model / malformed value → unavailable, never a number.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, null, undefined]) {
      rerender(<AnomalyPanel status={mlStatus({ current_score: bad })} />);
      expect(panel()).toHaveTextContent("Недоступно");
    }
    rerender(<AnomalyPanel status={mlStatus({ status: "not_trained" })} />);
    expect(panel()).toHaveTextContent(/немає навченої моделі/);
    rerender(<AnomalyPanel status={mlStatus({ active_object_compatible: false })} />);
    expect(panel()).toHaveTextContent(/не навчена для об'єкта/);
    rerender(<AnomalyPanel unsupported />);
    expect(panel()).toHaveTextContent(/лише з бекенду/);
    rerender(<AnomalyPanel error={new ApiError("http", "/x", 500)} />);
    expect(panel()).toHaveTextContent("Помилка сервера (500).");
    rerender(<AnomalyPanel status={mlStatus({ current_score: 0.734, current_is_anomaly: true })} />);
    expect(panel()).toHaveTextContent("Незвичні показання");
    expect(panel()).toHaveTextContent("Поріг: 0,55");
    expect(panel()).toHaveTextContent("0,73");
    expect(panel()).toHaveTextContent("Лише дорадча");
  });

  it("event bits: icon label, lifecycle badge and acknowledge only for active entries", async () => {
    const acked: string[] = [];
    const base = createMockAdapter();
    setApiAdapter({ ...base, acknowledgeEvent: async (id) => (acked.push(id), { ...(await base.listEvents())[0], status: "acknowledged" }) });
    const done = vi.fn();
    const { rerender } = render(
      <>
        <EventIcon code="grid.outage" />
        <EventStatusBadge status="active" />
        <AcknowledgeButton id="e1" status="active" onDone={done} />
      </>,
    );
    expect(screen.getByText("Мережа")).toBeInTheDocument();
    expect(screen.getByText("Активна")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ознайомлений" }));
    expect(acked).toEqual(["e1"]);
    expect(done).toHaveBeenCalled();
    rerender(<AcknowledgeButton id="e1" status="resolved" />);
    expect(screen.queryByRole("button", { name: "Ознайомлений" })).not.toBeInTheDocument();
  });

  it("optimizer panels show a reason without data and never offer a critical shed", () => {
    const { rerender } = render(<OptimizationPlanPanel state={{ reason: "Ще не обчислено." }} consumerNames={{}} />);
    expect(screen.getByText("Ще не обчислено.")).toBeInTheDocument();
    rerender(<OptimizationPlanPanel state={{ loading: true }} consumerNames={{}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Обчислення…");
    rerender(
      <OptimizationPlanPanel
        state={{ data: plan({ status: "partial_solution", actions: [action("gym"), action("icu", { priority: "critical" }), action("cafe", { action: "restore", reason_code: "optimizer.no_shed_needed" })] }) }}
        consumerNames={{ gym: { en: "Gym", uk: "Спортзал" }, cafe: { en: "Cafe", uk: "Їдальня" } }}
      />,
    );
    expect(screen.getByText("Часткове рішення")).toBeInTheDocument();
    expect(screen.getByText(/Ціль не досягається повністю/)).toBeInTheDocument();
    expect(screen.getByText(/Відключити Спортзал/)).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Їдальня" })).toBeInTheDocument();
    expect(screen.getByText("Не потрібно для цього плану")).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: "icu" })).not.toBeInTheDocument();
    expect(screen.getByText(/критичні споживачі ніколи не відключаються\): icu/)).toBeInTheDocument();
  });

  it("forecast panels render hours, beyond-horizon and not-applicable per subsystem", () => {
    render(<ResourceAutonomyPanel state={{ data: forecast() }} />);
    const row = (name: string) => screen.getByRole("rowheader", { name: new RegExp(name) }).closest("tr")!;
    expect(row("Електроживлення")).toHaveTextContent("Обмежує");
    expect(row("Водопостачання")).toHaveTextContent("Понад");
    expect(row("Опалення")).toHaveTextContent("Не передбачено");
  });

  it("strategy comparison shows A/B/C and baseline vs SEAC", () => {
    render(<StrategyComparisonPanel state={{ data: comparison() }} />);
    expect(screen.getByRole("rowheader", { name: "A · Без дій" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "C · Оптимізатор SEAC" })).toBeInTheDocument();
    expect(screen.getByText(/базовий варіант vs SEAC/)).toBeInTheDocument();
  });

  it("plan confirmation is disabled without a plan and only journals the contract actions when confirmed", async () => {
    const saved: unknown[] = [];
    const base = createMockAdapter();
    setApiAdapter({ ...base, savePlan: async (a) => (saved.push(a), base.savePlan(a)) });
    const { rerender } = render(<PlanConfirmation />);
    expect(screen.getByRole("button", { name: "Підтвердити план" })).toBeDisabled();
    const p = plan({ actions: [action("gym"), action("icu", { priority: "critical" })] });
    rerender(<PlanConfirmation plan={p} />);
    await userEvent.click(screen.getByRole("button", { name: "Підтвердити план" }));
    expect(await screen.findByText(/План збережено в журналі/)).toBeInTheDocument();
    expect(saved).toEqual([[action("gym")]]);
  });
});
