/**
 * Root component: router + route table.
 * `AppRoutes` is exported separately so tests can mount it in a MemoryRouter.
 */
import { lazy } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import AppLayout from "./app/AppLayout";
import { resolveAppMode, type AppMode } from "./app/appMode";
import NotFoundPage from "./app/NotFoundPage";
import { routesFor } from "./app/routes";

/** Presentation page at "/"; not part of the application navigation. */
const MainPage = lazy(() => import("./pages/main/MainPage"));

export function AppRoutes({ mode = resolveAppMode() }: { mode?: AppMode }) {
  return (
    <Routes>
      <Route element={<AppLayout mode={mode} />}>
        <Route path="/" element={<MainPage mode={mode} />} />
        {routesFor(mode).flatMap(({ path, aliases = [], navKey, Component }) =>
          [path, ...aliases].map((p) => <Route key={`${navKey}:${p}`} path={p} element={<Component />} />),
        )}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
