// The first day: no document has been given yet, so there is nothing to tell and one thing to do.

import type { Setup } from "../../api/types";

export const isFirstDay = (setup: Setup): boolean =>
  setup.steps.some((step) => step.step === "documents" && !step.done);
