// What waits for the user (F24) as they are asked: one question a thing, the most pressing first, the to-dos of one
// kind together ("4 dekont ekstrede görünmüyor"). A place nobody knows is asked about on its own: each has its own
// answer.

import type { Question, TodoItem } from "../../api/types";

/** The kinds asked about together; a place nobody knows is asked about on its own. */
export type PaperKind = Exclude<TodoItem["kind"], "uncategorized">;

export interface Ask {
  id: string; // the first question's key
  kind: Exclude<Question["kind"], "todo"> | "what" | "papers";
  keys: string[]; // what settles it
  question: Question;
  todos: TodoItem[]; // the to-dos behind it
}

/** The questions as they are asked, the to-dos of a kind where the first of them stands. */
export function asksOf(questions: readonly Question[]): Ask[] {
  const asks: Ask[] = [];
  const groups = new Map<string, Ask>();
  for (const question of questions) {
    const { todo } = question;
    if (question.kind !== "todo" || !todo) {
      asks.push({
        id: question.key,
        kind: question.kind === "todo" ? "papers" : question.kind,
        keys: [question.key],
        question,
        todos: [],
      });
      continue;
    }
    const group = groups.get(todo.kind);
    if (group && todo.kind !== "uncategorized") {
      group.keys.push(question.key);
      group.todos.push(todo);
      continue;
    }
    const ask: Ask = {
      id: question.key,
      kind: todo.kind === "uncategorized" ? "what" : "papers",
      keys: [question.key],
      question,
      todos: [todo],
    };
    groups.set(todo.kind, ask);
    asks.push(ask);
  }
  return asks;
}
