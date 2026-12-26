// What every screen stands in besides the router and the server state: the display preferences and the tooltips'
// timing. Both interfaces and the tests wrap the screens in it alike (ClassicApp, thread/App, test/render.tsx).

import * as Tooltip from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

import type { View } from "../lib/preferences";
import { ThemeProvider, ViewProvider } from "./Preferences";

interface AppProvidersProps {
  children: ReactNode;
  view?: View; // the thread shows the parts it shares in one view (components/Preferences.tsx)
}

export function AppProviders({ children, view }: AppProvidersProps) {
  return (
    <ThemeProvider>
      <ViewProvider {...(view ? { fixed: view } : {})}>
        {/* A hint opens after a short rest of the pointer, and at once on the next one. */}
        <Tooltip.Provider delayDuration={300} skipDelayDuration={300}>
          {children}
        </Tooltip.Provider>
      </ViewProvider>
    </ThemeProvider>
  );
}
