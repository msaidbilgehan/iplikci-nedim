// A movement, an account or a payment on its line: when, who, one more word, and the amount with its strands. The whole
// line opens it.

import type { ReactNode } from "react";
import { Link } from "react-router";

import type { Money } from "../../api/types";
import { Amount, Tally, type TallyTone } from "./Amount";

interface LineProps {
  to: string | null; // where it opens; words alone without one
  name: string;
  when?: string | undefined;
  isWhenSaid?: boolean; // the line above has the same day: it stands once for the eye, on every line for the ear
  before?: ReactNode; // what the line begins with: a box to choose it
  after?: ReactNode; // what it ends with where there is no amount: the way a document came
  sub?: string | undefined; // a second line under the name
  extra?: string | undefined; // beside the name where there is room
  cols?: readonly [string, string] | undefined; // on a wide window, columns instead of the second line
  hint?: string | undefined;
  amount?: Money | null | undefined;
  incoming?: boolean;
  tone?: TallyTone;
  hasTally?: boolean;
  isCurrent?: boolean;
  isNew?: boolean;
}

export function Line({
  to,
  name,
  when,
  isWhenSaid = false,
  before,
  after,
  sub,
  extra,
  cols,
  hint,
  amount,
  incoming = false,
  tone = "",
  hasTally = true,
  isCurrent = false,
  isNew = false,
}: LineProps) {
  const words = (
    <>
      {name} {extra ? <i className="extra">{extra} </i> : null}
      {sub ? <small>{sub}</small> : null}
    </>
  );
  return (
    <li className={isNew ? "row new" : "row"}>
      {before}
      {when === undefined ? null : (
        <span className="when">{isWhenSaid ? <span className="sr">{when}</span> : when}</span>
      )}
      {to ? (
        <Link to={to} preventScrollReset aria-current={isCurrent ? "true" : undefined}>
          {words}
        </Link>
      ) : (
        <span className="who">{words}</span>
      )}
      {cols ? (
        <>
          <span className="col">{cols[0]}</span>
          <span className="col">{cols[1]}</span>
        </>
      ) : null}
      {hint ? <span className="hint">{hint}</span> : null}
      {amount && hasTally && !incoming && amount.currency === "TRY" ? <Tally minor={amount.minor} tone={tone} /> : null}
      {amount ? <Amount value={amount} incoming={incoming} /> : null}
      {after}
    </li>
  );
}
