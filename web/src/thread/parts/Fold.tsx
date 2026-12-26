// What is asked for now and then, folded under its own words.

import type { ReactNode } from "react";

import { Icon } from "./Icon";

interface FoldProps {
  said: ReactNode;
  isOpen?: boolean; // from the start: what is chosen is in it
  children: ReactNode;
}

export function Fold({ said, isOpen = false, children }: FoldProps) {
  return (
    <details className="extras" open={isOpen}>
      <summary>
        {said}
        <Icon name="down" size={18} />
      </summary>
      <div>{children}</div>
    </details>
  );
}
