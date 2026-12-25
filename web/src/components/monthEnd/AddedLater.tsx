// What an ended month's documents have yet to add (F04, F06, F11), the same words wherever the month is told: the month
// is over, and a card's days after its cut come with the statement of the next one, weeks later. One account reads as
// a sentence, a few of them as a list, and more (in a month's first days every account of the month before is still to
// come) as their number, the list folded under it; the month's name leads to its page. A document that is there and
// that nothing brings by itself asks the user for it, with the way to Belge ekle. Until v1.2.8 every screen had a word
// of its own for it ("henüz kapanmadı", "bekliyor"), and a month that was over read as one still going on.

import { useTranslation } from "react-i18next";

import type { AccountRef, Destination } from "../../api/types";
import { cn } from "../../lib/cn";
import { formatMonth } from "../../lib/format";
import { Explain } from "../ui/Explain";
import { AddressStep, ScreenLink } from "../ui/Say";
import { SMALL } from "./parts";

const FEW = 3; // listed at once; more accounts fold

export interface LaterAccount {
  account: AccountRef;
  waiting_for: string; // "19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek"
  to_fetch: boolean; // its document is there and nothing brings it by itself
}

interface AddedLaterProps {
  month: string; // "2026-10"
  link: Destination; // its month-end page
  accounts: readonly LaterAccount[];
  much?: boolean; // much of the month is still to come: the figures beside this will change, and it is said
}

export function AddedLater({ month, link, accounts, much = false }: AddedLaterProps) {
  const { t } = useTranslation("monthEnd");
  const [only] = accounts;
  const single = accounts.length === 1 ? only : undefined;
  const fetch = accounts.filter((a) => a.to_fetch).length;
  const list = (
    <ul className="list-disc pl-5">
      {accounts.map((a) => (
        <li key={a.account.id}>
          <Later account={a} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className={cn("flex flex-col gap-1", SMALL)}>
      <p>
        <ScreenLink link={link}>{formatMonth(month)}</ScreenLink> {t("added.ended")}{" "}
        {single ? <Later account={single} /> : t("added.many", { count: accounts.length })}
        {much ? ` ${t("added.much")}` : null}
      </p>
      {single || accounts.length > FEW ? null : list}
      {fetch > 0 ? (
        <p className="flex flex-wrap items-center gap-x-3">
          <span>{t("added.fetch", { count: fetch })}</span>
          <AddressStep to="/belge-ekle" label={t("added.send")} />
        </p>
      ) : null}
      {accounts.length > FEW ? <Explain label={t("added.each")}>{list}</Explain> : null}
    </div>
  );
}

function Later({ account }: { account: LaterAccount }) {
  return (
    <>
      <span className="font-medium">{account.account.label}</span>: {account.waiting_for}.
    </>
  );
}
