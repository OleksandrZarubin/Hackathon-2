import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import AutonomyIndicator from "./AutonomyIndicator";
import DataFreshness from "./DataFreshness";
import ResourceLevelBar from "./ResourceLevelBar";
import ServiceStatusCard from "./ServiceStatusCard";
import StatusBadge from "./StatusBadge";
import TelemetryChart from "./TelemetryChart";
import { OptimizationPlanPanel, PlanConfirmation, ResourceAutonomyPanel, StrategyComparisonPanel } from "./OptimizerPanels";
import { action, comparison, forecast, plan } from "../test/b4Fixtures";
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
        section={{ group: "voltage", unit: "V", channels: [{ resource_id: "voltage_v", quantity: "voltage_v", unit: "V", data: [{ ts: 1_765_000_000, value: 229 }, { ts: 1_765_000_060, value: 231 }] }] }}
        timeBase="epoch"
      />,
    );
    expect(screen.getByRole("figure", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("Показати таблицею")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("231 В")).toBeInTheDocument();
  });

  it("TelemetryChart labels B2 series and uses simulated time", () => {
    const data = (v: number) => [{ ts: 10, value: v }, { ts: 75, value: v + 1 }];
    render(
      <TelemetryChart
        title="Температура"
        section={{ group: "temperature", unit: "degC", channels: [{ resource_id: "indoor_temperature_c", quantity: "indoor_temperature_c", unit: "degC", data: data(20) }, { resource_id: "outdoor_temperature_c", quantity: "outdoor_temperature_c", unit: "degC", data: data(-3) }] }}
        timeBase="simMinutes"
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Симульований час" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "У приміщенні" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Надворі" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "01:15" })).toBeInTheDocument();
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
