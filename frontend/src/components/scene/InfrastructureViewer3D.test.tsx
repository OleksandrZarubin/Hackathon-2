import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

function view(objectId: string, onSelect = vi.fn()) {
  return <InfrastructureViewer3D objectId={objectId} detail={null} channels={[]} runtime={null} live={false} selected={null} onSelect={onSelect} fallback={<p>flat scheme</p>} />;
}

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
    expect(screen.queryByText("flat scheme")).toBeNull();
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
    expect(screen.getByText("flat scheme")).toBeInTheDocument();
    expect(viewer.dispose).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(await screen.findByRole("button", { name: "Генератор" })).toBeInTheDocument();
  });

  it("falls back to 2D when the GLB fails, and tries the next object again", async () => {
    viewer.load.mockRejectedValueOnce(new Error("404"));
    const { rerender } = render(view("school-a1"));
    expect(await screen.findByText("flat scheme")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Не вдалося завантажити");
    rerender(view("hospital-a1"));
    expect(await screen.findByRole("button", { name: "Генератор" })).toBeInTheDocument();
  });

  it("falls back to 2D on a lost context", async () => {
    render(view("school-a1"));
    await screen.findByRole("button", { name: "Генератор" });
    act(() => viewer.lost());
    expect(screen.getByText("flat scheme")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("3D недоступне");
  });

  it("shows the 2D scheme without WebGL", async () => {
    vi.stubGlobal("WebGL2RenderingContext", undefined);
    render(view("school-a1"));
    expect(await screen.findByText("flat scheme")).toBeInTheDocument();
    expect(viewer.load).not.toHaveBeenCalled();
  });

  it("shows only the scheme for an object without a model", () => {
    render(view("warehouse-9"));
    expect(screen.getByText("flat scheme")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
