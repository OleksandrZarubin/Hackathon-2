import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InfraId, InfraNode } from "../../domain/infrastructure";
import { EQUIPMENT_TONES } from "./equipment";
import InfrastructureViewer3D from "./InfrastructureViewer3D";
import type { ComponentId } from "./modelRegistry";

const viewer = vi.hoisted(() => ({
  load: vi.fn<(url: string) => Promise<ComponentId[] | null>>(),
  paint: vi.fn(),
  zoom: vi.fn(),
  reset: vi.fn(),
  dispose: vi.fn(),
  lost: () => {},
}));
vi.mock("./viewer", () => ({
  createViewer: (_host: HTMLElement, options: { onLost: () => void }) => {
    viewer.lost = options.onLost;
    return viewer;
  },
}));

const nodes: InfraNode[] = [
  { id: "water", state: "normal", value: { value: 4000, unit: "L" }, fill: 0.8, flow: 0, direction: "in", chart: "water" },
  { id: "battery", state: "warning", value: null, fill: 0.21, flow: 0, direction: "in", chart: "battery" },
  { id: "solar", state: "unknown", value: null, fill: null, flow: 0, direction: "in", chart: "supply" },
];

interface Opts {
  live?: boolean;
  selected?: ComponentId | null;
  pickedNode?: InfraId | null;
}
const detail = { resources: [], alerts: [] } as never;
function view(objectId: string, onSelect = vi.fn(), onNode = vi.fn(), { live = false, selected = null, pickedNode = null }: Opts = {}) {
  return <InfrastructureViewer3D objectId={objectId} detail={detail} channels={[]} runtime={null} live={live} selected={selected} onSelect={onSelect} nodes={nodes} pickedNode={pickedNode} onNode={onNode} moving />;
}
/** Tint the viewer was last asked to give a component. */
const lastTint = (id: ComponentId) => (viewer.paint.mock.lastCall?.[0] as Record<string, { color: string } | undefined> | undefined)?.[id];
const preview = () => screen.queryByRole("img", { name: /Зображення/ });
/** Card texts by id: the 2D view arranges the same cards differently. */
const cards = () => [...document.querySelectorAll("[data-infra]:not(g)")].map((c) => `${c.getAttribute("data-infra")}:${c.textContent}`).sort().join("|");

beforeEach(() => {
  vi.stubGlobal("WebGL2RenderingContext", class {});
  for (const fn of [viewer.load, viewer.paint, viewer.dispose]) fn.mockReset();
  viewer.load.mockResolvedValue(["solar_panels", "generator"]);
});

describe("InfrastructureViewer3D", () => {
  it("loads the object's model and offers its components", async () => {
    const onSelect = vi.fn();
    render(view("school-a1", onSelect));
    await userEvent.click(await screen.findByRole("button", { name: "Генератор" }));
    expect(onSelect).toHaveBeenCalledWith("generator");
    expect(viewer.load).toHaveBeenCalledWith("/models/school_web.glb");
    expect(preview()).toBeNull();
  });

  it("swaps the model with the object in the same viewer", async () => {
    const { rerender, unmount } = render(view("school-a1"));
    await screen.findByRole("button", { name: "Генератор" });
    rerender(view("hospital-a1"));
    await screen.findByRole("button", { name: "Генератор" });
    expect(viewer.load).toHaveBeenLastCalledWith("/models/hospital_web.glb");
    expect(viewer.dispose).not.toHaveBeenCalled();
    unmount();
    expect(viewer.dispose).toHaveBeenCalledTimes(1);
  });

  it("switches to Lite and to 2D and back", async () => {
    render(view("school-a1"));
    await userEvent.click(await screen.findByRole("button", { name: "Lite" }));
    expect(viewer.load).toHaveBeenLastCalledWith("/models/school_web_lite.glb");
    await userEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(preview()).toBeInTheDocument();
    expect(viewer.dispose).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(await screen.findByRole("button", { name: "Генератор" })).toBeInTheDocument();
  });

  it("falls back to 2D when the GLB fails, and tries the next object again", async () => {
    viewer.load.mockRejectedValueOnce(new Error("404"));
    const { rerender } = render(view("school-a1"));
    expect(await screen.findByRole("img", { name: /Зображення/ })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Не вдалося завантажити");
    rerender(view("hospital-a1"));
    expect(await screen.findByRole("button", { name: "Генератор" })).toBeInTheDocument();
  });

  it("falls back to 2D on a lost context", async () => {
    render(view("school-a1"));
    await screen.findByRole("button", { name: "Генератор" });
    act(() => viewer.lost());
    expect(preview()).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("3D недоступне");
  });

  it("shows the 2D scheme without WebGL", async () => {
    vi.stubGlobal("WebGL2RenderingContext", undefined);
    render(view("school-a1"));
    expect(await screen.findByRole("img", { name: /Зображення/ })).toBeInTheDocument();
    expect(viewer.load).not.toHaveBeenCalled();
  });

  it("shows each object's own preview in 2D, without 3D controls", async () => {
    const { rerender } = render(view("school-a1"));
    await userEvent.click(screen.getByRole("button", { name: "2D" }));
    for (const [id, file] of [["school-a1", "school"], ["residential-osbb-a1", "residential"], ["hospital-a1", "hospital"]]) {
      rerender(view(id));
      expect(preview()).toHaveAttribute("src", `/models/${file}_preview.webp`);
    }
    for (const name of ["Lite", "Скинути вид", "Наблизити"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("shows no reading before the run, configured values included", async () => {
    render(view("school-a1"));
    await screen.findByRole("button", { name: "Генератор" });
    const before = cards();
    expect(before).not.toContain("21%");
    expect(before).not.toContain("4000");
    expect(before).toContain("Очікування запуску.");
  });

  it("shows the same cards in 2D and 3D, with no invented values", async () => {
    render(view("school-a1", vi.fn(), vi.fn(), { live: true }));
    await screen.findByRole("button", { name: "Генератор" });
    const in3d = cards();
    await userEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(cards()).toBe(in3d);
    for (const label of ["Вода", "Опалення", "Сонячні панелі", "Мережа", "Генератор", "Акумулятор"]) expect(in3d).toContain(label);
    expect(in3d).toContain("21%");
    expect(in3d).toContain("Немає живих даних");
  });

  it("a card selects its equipment: chart, model highlight and plaque in one colour", async () => {
    viewer.load.mockResolvedValue(["solar_panels", "generator", "battery_room"]);
    const onSelect = vi.fn();
    const onNode = vi.fn();
    const { rerender } = render(view("school-a1", onSelect, onNode, { live: true }));
    await userEvent.click(await screen.findByRole("button", { name: /Акумулятор.*21%/ }));
    expect(onNode).toHaveBeenCalledWith("battery", "battery");
    expect(onSelect).not.toHaveBeenCalled();

    // The page stores the card; the previously chosen model part does not win.
    rerender(view("school-a1", onSelect, onNode, { live: true, selected: "generator", pickedNode: "battery" }));
    expect(lastTint("battery_room")?.color).toBe(EQUIPMENT_TONES.battery_room.accent);
    expect(lastTint("generator")).toBeUndefined();
    expect(screen.getByRole("button", { name: "Акумуляторний блок" })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(".eq-plaque")).toHaveAttribute("data-equipment", "battery_room");
    expect(screen.getByRole("button", { name: /Акумулятор.*21%/ })).toHaveAttribute("aria-pressed", "true");

    // Picking the same card again clears the selection everywhere.
    await userEvent.click(screen.getByRole("button", { name: /Акумулятор.*21%/ }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("a model part selects its card and plaque, and status stays a separate badge", async () => {
    const { rerender } = render(view("school-a1", vi.fn(), vi.fn(), { live: true }));
    await screen.findByRole("button", { name: "Генератор" });
    expect(screen.getByText("Виберіть обладнання на моделі, у списку або на картці.")).toBeInTheDocument();
    rerender(view("school-a1", vi.fn(), vi.fn(), { live: true, selected: "solar_panels" }));
    expect(lastTint("solar_panels")?.color).toBe(EQUIPMENT_TONES.solar_panels.accent);
    const plaque = document.querySelector<HTMLElement>(".eq-plaque")!;
    expect(plaque.style.getPropertyValue("--eq")).toBe(EQUIPMENT_TONES.solar_panels.accent);
    expect(screen.getByRole("button", { name: /Сонячні панелі.*Немає живих даних/ })).toHaveAttribute("aria-pressed", "true");
    // No solar telemetry in this run: no invented reading, no "OK" from the colour.
    expect(plaque).toHaveTextContent("Немає даних.");
    expect(plaque.querySelector(".status-badge--ok")).toBeNull();
  });

  it("before the run the plaque waits instead of showing configured values", async () => {
    render(view("school-a1", vi.fn(), vi.fn(), { selected: "generator" }));
    await screen.findByRole("button", { name: "Генератор" });
    expect(document.querySelector(".eq-plaque")).toHaveTextContent("Очікування запуску.");
  });

  it("keeps the selection colour in 2D, on the plaque and the link marker", async () => {
    render(view("school-a1", vi.fn(), vi.fn(), { live: true, pickedNode: "water" }));
    await userEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(document.querySelector(".eq-plaque")).toHaveAttribute("data-equipment", "water_tank");
    const link = document.querySelector<SVGGElement>('.energy__link[data-infra="water"]')!;
    expect(link.getAttribute("class")).toContain("is-picked");
    expect(link.style.getPropertyValue("--eq")).toBe(EQUIPMENT_TONES.water_tank.accent);
  });

  it("draws six connections in 2D only, coloured by state", async () => {
    render(view("school-a1"));
    await screen.findByRole("button", { name: "Генератор" });
    expect(document.querySelector(".energy")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "2D" }));
    const links = () => [...document.querySelectorAll(".energy__link")];
    expect(links()).toHaveLength(6);
    const link = (id: string) => document.querySelector(`.energy__link[data-infra="${id}"]`)!;
    expect(link("battery").getAttribute("class")).toContain("energy__link--warning");
    expect(link("solar").getAttribute("class")).toContain("energy__link--off");
    expect(document.querySelectorAll(".energy__pulse")).toHaveLength(0);
  });

  it("says so when the preview image is missing", async () => {
    const { rerender } = render(view("school-a1"));
    await userEvent.click(screen.getByRole("button", { name: "2D" }));
    fireEvent.error(preview()!);
    expect(screen.getByText("Зображення будівлі недоступне.")).toBeInTheDocument();
    rerender(view("hospital-a1"));
    expect(preview()).toBeInTheDocument();
  });

  it("keeps the cards for an object without a model", () => {
    render(view("warehouse-9", vi.fn(), vi.fn(), { live: true }));
    expect(screen.getByText("Зображення будівлі недоступне.")).toBeInTheDocument();
    expect(cards()).toContain("4");
    expect(screen.queryByRole("button", { name: "3D" })).toBeNull();
  });
});
