// The interface before the thread (until v1.3.0): kept whole for whoever prefers it, chosen in Settings (ADR-0027).

import { createBrowserRouter, RouterProvider } from "react-router";

import { AppProviders } from "./components/AppProviders";
import { routes } from "./routes";

const router = createBrowserRouter(routes);

export function App() {
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
