// The name of what was chosen and the headings under it: beside its list a part of the page, on a phone a page.

import type { ReactNode } from "react";

import { useWide } from "./hooks";

interface HeadingProps {
  children: ReactNode;
}

export function Name({ children }: HeadingProps) {
  const Level = useWide() ? "h2" : "h1";
  return <Level className="name">{children}</Level>;
}

export function Sub({ children }: HeadingProps) {
  const Level = useWide() ? "h3" : "h2";
  return <Level className="sub">{children}</Level>;
}
