import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import AutonomyIndicator from "./AutonomyIndicator";
import DataFreshness from "./DataFreshness";
import ResourceLevelBar from "./ResourceLevelBar";
import ServiceStatusCard from "./ServiceStatusCard";
import StatusBadge from "./StatusBadge";
import TelemetryChart from "./TelemetryChart";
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
        section={{ group: "voltage", unit: "V", channels: [{ resource_id: "grid", quantity: "electricity.voltage", unit: "V", data: [{ ts: 1_765_000_000, value: 229 }, { ts: 1_765_000_060, value: 231 }] }] }}
        resourceNames={{ grid: { en: "Grid", uk: "Мережа" } }}
        colorSlots={{ "grid|electricity.voltage": 0 }}
      />,
    );
    expect(screen.getByRole("figure", { name: "Напруга" })).toBeInTheDocument();
    expect(screen.getByText("Показати таблицею")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Мережа" })).toBeInTheDocument();
    expect(screen.getByText("231 В")).toBeInTheDocument();
  });
});
