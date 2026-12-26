// While an answer is on its way, and when it does not come. The frame tells once that the service cannot be reached or
// that the session ended (Frame.tsx), so here only what is this part's own is told, with a way to ask again.

import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";

interface WaitingProps {
  query: Pick<UseQueryResult<unknown>, "isError" | "error" | "refetch">;
  lines?: number;
}

/** Whether the frame's own strip tells this error: the service is away, or the session ended. */
export const isFrames = (error: unknown): boolean => error instanceof ApiError && (error.status === 0 || error.signedOut);

/** The service knows no such thing: it is gone, or the address was never one. */
export const isNowhere = (error: unknown): boolean => error instanceof ApiError && error.isFinal && !error.signedOut;

export function Waiting({ query, lines = 4 }: WaitingProps) {
  const { t } = useTranslation();
  if (query.isError && !isFrames(query.error)) {
    return (
      <div role="alert" className="nothing">
        <p>
          {t("loadFailed")}. {query.error instanceof Error ? query.error.message : t("unexpected")}
        </p>
        <button type="button" className="button" onClick={() => void query.refetch()}>
          {t("retry")}
        </button>
      </div>
    );
  }
  return (
    <div role="status" className="waiting-lines">
      <span className="sr">{t("loading")}</span>
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} aria-hidden="true" />
      ))}
    </div>
  );
}
