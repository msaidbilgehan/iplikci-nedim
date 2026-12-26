import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ComponentType, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ApiError } from "./api/client";
import "./i18n";
import { checkOnReturn, reloadOnUpdate } from "./lib/appUpdate";
import { applyLook, applyTheme, isDark, type Look, readLook, readTheme, systemIsDark } from "./lib/preferences";
import "./index.css";

// The remembered interface and theme go on <html> before anything renders. This module does it: the CSP allows no
// inline script.
const look = readLook();
applyLook(look);
applyTheme(isDark(readTheme(), systemIsDark()));

// After an update the new build shows at once, in a tab kept open too (lib/appUpdate.ts). A page served over plain
// HTTP from another computer has no service workers.
const workers = "serviceWorker" in navigator ? navigator.serviceWorker : undefined;
reloadOnUpdate(workers, () => window.location.reload());
checkOnReturn(workers, document);

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      // An ended session does not come back by asking again, nor does what is not there.
      retry: (count, error) => !(error instanceof ApiError && error.isFinal) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

// Two interfaces over one service (ADR-0027). Each brings its own screens and stylesheet, so only the chosen one is
// loaded; choosing the other loads the page afresh (lib/preferences: openLook).
const INTERFACES: Readonly<Record<Look, () => Promise<{ App: ComponentType }>>> = {
  thread: () => import("./thread/App"),
  classic: () => import("./ClassicApp"),
};

const root = document.getElementById("root");
if (root) {
  const { App } = await INTERFACES[look]();
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queries}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}
