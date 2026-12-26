// Whether the service answers, as the newest thing heard from it tells: here, away (it is stopped or cannot be
// reached), or out (the session ended). The frame says it once for every page (Strips.tsx).

import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { ApiError } from "../../api/client";

export type Reach = "here" | "away" | "out";

const AGAIN_MS = 15_000; // how often the shown answers are asked again while the service is away

interface Heard {
  reach: Reach;
  since: number; // when the last good answer came; 0 for none yet
}

export function heard(client: QueryClient): Heard {
  let newest = 0;
  let since = 0;
  let reach: Reach = "here";
  for (const { state } of client.getQueryCache().getAll()) {
    since = Math.max(since, state.dataUpdatedAt);
    if (state.dataUpdatedAt > newest) {
      newest = state.dataUpdatedAt;
      reach = "here";
    }
    const { error, errorUpdatedAt } = state;
    if (errorUpdatedAt > newest && error instanceof ApiError && (error.status === 0 || error.signedOut)) {
      newest = errorUpdatedAt;
      reach = error.signedOut ? "out" : "away";
    }
  }
  return { reach, since };
}

export function useReach(): Heard {
  const client = useQueryClient();
  const subscribe = useCallback((changed: () => void) => client.getQueryCache().subscribe(changed), [client]);
  const reach = useSyncExternalStore(subscribe, () => heard(client).reach);
  useEffect(() => {
    if (reach !== "away") {
      return undefined;
    }
    const timer = window.setInterval(() => void client.refetchQueries({ type: "active" }), AGAIN_MS);
    return () => window.clearInterval(timer);
  }, [client, reach]);
  return { reach, since: heard(client).since };
}
