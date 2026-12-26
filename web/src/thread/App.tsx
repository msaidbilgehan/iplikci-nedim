// The thread: the interface since v1.3.0 (ADR-0027). Its rules are on one page, docs/tasarim.md.

import { createBrowserRouter, RouterProvider } from "react-router";

import { AppProviders } from "../components/AppProviders";
import { putOurWordsOver } from "./overlay";
import { routes } from "./routes";
import "./styles/index.css";

putOurWordsOver();
const router = createBrowserRouter(routes);

export function App() {
  return (
    <AppProviders view="simple">
      <RouterProvider router={router} />
    </AppProviders>
  );
}
