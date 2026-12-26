// A button and what opens under it: a few actions, or a small choice. It closes with Escape, with a press beside it and
// when something in it is chosen (Radix keeps the focus and the place).

import * as Popover from "@radix-ui/react-popover";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";

import { Icon } from "./Icon";

interface MenuProps {
  label: string; // the button's name, and the opened box's
  /** What it holds; as a function, given what closes it, for a choice that is no press (a list's own menu). */
  children: ReactNode | ((close: () => void) => ReactNode);
  text?: ReactNode; // the button's own words; three dots without them
  className?: string;
  wide?: boolean; // more than a list of actions
}

/** The button's name begins with its own words, so that one who speaks to the page can say them. */
const nameOf = (text: ReactNode, label: string): string =>
  typeof text === "string" && text !== label ? `${text}: ${label}` : label;

export function Menu({ label, children, text, className, wide = false }: MenuProps) {
  const [isOpen, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent): void => {
    if (wide || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) {
      return;
    }
    const items = [...(box.current?.querySelectorAll<HTMLElement>("button, a") ?? [])];
    const at = items.findIndex((item) => item === document.activeElement);
    items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    event.preventDefault();
  };
  return (
    <Popover.Root open={isOpen} onOpenChange={setOpen}>
      <Popover.Trigger className={className ?? "button square"} aria-label={nameOf(text, label)}>
        {text ?? <Icon name="more" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={box}
          className={wide ? "menu wide" : "menu"}
          aria-label={label}
          align="end"
          sideOffset={6}
          collisionPadding={8}
          onKeyDown={move}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-done]")) {
              setOpen(false);
            }
          }}
        >
          {typeof children === "function" ? children(() => setOpen(false)) : children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
