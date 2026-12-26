// The lines of Ayarlar: each says how it is set and opens in its place; one is open at a time, and the address keeps
// which (?acik=).

import { type ReactNode, useId } from "react";
import { Link } from "react-router";

import { Icon } from "../parts/Icon";

interface GroupProps {
  name: string;
  children: ReactNode;
}

export function Group({ name, children }: GroupProps) {
  const id = useId();
  return (
    <section className="group-of-lines" aria-labelledby={id}>
      <h2 id={id}>{name}</h2>
      <ul className="lines">{children}</ul>
    </section>
  );
}

export const lineId = (key: string): string => `ayar-${key}`;

interface OpeningProps {
  id: string;
  name: string;
  now: string; // how it is set
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** A line that opens under itself. */
export function OpeningLine({ id, name, now, isOpen, onToggle, children }: OpeningProps) {
  const box = useId();
  return (
    <li id={lineId(id)} className={isOpen ? "open" : undefined}>
      <h3>
        <button
          type="button"
          className="line"
          aria-expanded={isOpen}
          aria-controls={isOpen ? box : undefined}
          onClick={onToggle}
        >
          <span>{name}</span> <small>{now}</small>
          <Icon name="down" size={18} />
        </button>
      </h3>
      {isOpen ? (
        <div id={box} className="answer">
          {children}
        </div>
      ) : null}
    </li>
  );
}

interface LeadingProps {
  id: string;
  name: string;
  now: string;
  to: string;
}

/** A line that leads to a page of its own. */
export function LeadingLine({ id, name, now, to }: LeadingProps) {
  return (
    <li id={lineId(id)}>
      <h3>
        <Link className="line" to={to}>
          <span>{name}</span> <small>{now}</small>
          <Icon name="right" size={18} />
        </Link>
      </h3>
    </li>
  );
}

interface DoingProps {
  id: string;
  name: string;
  now: string;
  children: ReactNode; // its button
}

/** A line whose button stands on it. */
export function DoingLine({ id, name, now, children }: DoingProps) {
  return (
    <li id={lineId(id)}>
      <div className="line doing">
        <h3>{name}</h3>
        <small>{now}</small>
        {children}
      </div>
    </li>
  );
}
