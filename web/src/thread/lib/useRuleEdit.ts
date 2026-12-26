// The user's rules changed by one press (F15): what a place counts as, an income that comes every month, a payment that
// goes on after all. The older interface shows what would change before it writes; here what was done is said, with a
// way to take it back: the rule file as it was before is written again.

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/client";
import { keys, refreshOutlook, refreshTransactions } from "../../api/queries";
import type { CategoryRules, RuleChange, RuleEdit, TransactionPage } from "../../api/types";
import { fold } from "../../lib/turkish";

const RULES = "/api/rules/categories";

export interface Edited {
  change: RuleChange;
  before: string; // the rule file as it was
}

/** Refreshes what a new analysis moves. */
function useRefresh(): () => void {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: keys.categoryRules });
    void client.invalidateQueries({ queryKey: keys.invoices });
    refreshTransactions(client);
    refreshOutlook(client);
  };
}

/** Write a rule and keep the file as it was, for taking it back. */
export function useRuleEdit() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (rule: RuleEdit): Promise<Edited> => {
      const { content } = await api.get<CategoryRules>(RULES);
      return { change: await api.put<RuleChange>(RULES, rule), before: content };
    },
    onSuccess: refresh,
  });
}

/** The rule file as it was before, written again. */
export function useRuleUndo() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (before: string) => api.put<RuleChange>(RULES, { action: "write", content: before }),
    onSuccess: refresh,
  });
}

const LETTERS = /[^\p{L}\p{N}]/gu;
const MOST_TRIED = 5;

/**
 * The patterns a rule for a place may take, the surest first: its name where the bank prints it so, the first two words
 * of what the bank printed, then its words alone, the longest first. A pattern matches at the start of a word, with
 * Turkish letters and case folded.
 */
export function patternsOf(merchant: string, description: string): string[] {
  const words = description
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((word) => /\p{L}/u.test(word) && word.replace(LETTERS, "").length >= 3);
  const longest = [...words].sort((a, b) => b.length - a.length);
  const printed = fold(description);
  return [merchant, words.slice(0, 2).join(" "), ...longest]
    .filter((pattern, i, all) => pattern !== "" && printed.includes(fold(pattern)) && all.indexOf(pattern) === i)
    .slice(0, MOST_TRIED);
}

export interface Lesson {
  merchant: string;
  category: string;
}

/** Thrown when no pattern of a place's movements moves them and only them. */
export class NoRule extends Error {}

/**
 * Teach what a place counts as: the first of its patterns that moves its movements, and no other place's, becomes the
 * rule. A payment company's name on many shops' movements ("IYZICO") is never one.
 */
export function useLearn() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ merchant, category }: Lesson): Promise<Edited> => {
      const own = new URLSearchParams({ merchant, limit: "1" });
      const { rows, totals } = await api.get<TransactionPage>(`/api/transactions?${own.toString()}`);
      const { content } = await api.get<CategoryRules>(RULES);
      for (const pattern of patternsOf(merchant, rows[0]?.description ?? merchant)) {
        const rule = { action: "merchant", category, merchant, patterns: [pattern] } as const;
        const found = await api.post<RuleChange>(`${RULES}/preview`, rule);
        const isOwn = found.examples.every((row) => fold(row.before.merchant) === fold(merchant));
        if (found.changed > 0 && found.changed <= totals.count && isOwn) {
          return { change: await api.put<RuleChange>(RULES, rule), before: content };
        }
      }
      throw new NoRule(merchant);
    },
    onSuccess: refresh,
  });
}
