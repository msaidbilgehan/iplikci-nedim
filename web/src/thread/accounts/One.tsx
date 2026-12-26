// One account: what is on it and which day that is of, what belongs to its kind (Kinds.tsx), its last movements, how its
// balance went, and what runs through it. Its name and the day it closed are the user's own to say.

import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { ApiError } from "../../api/client";
import { useAccount, useCloseAccount, useLabels, useRename } from "../../api/queries";
import type { AccountItem, AccountPage, Series } from "../../api/types";
import { labelOf } from "../../lib/labels";
import { hrefOf } from "../../lib/links";
import { monthDays, rowsLink } from "../../lib/rows";
import { addDocument } from "../frame/AddSheet";
import { dayName, dayShort, monthName, onDay } from "../lib/days";
import { abs, exact, foreign, whole } from "../lib/money";
import { accountName, clip, shortName } from "../lib/names";
import { nameOf } from "../moves/names";
import { Fold } from "../parts/Fold";
import { Name, Sub } from "../parts/Heading";
import { useGiveBack } from "../parts/hooks";
import { Line } from "../parts/Line";
import { Menu } from "../parts/Menu";
import { say } from "../parts/message";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { movesOf } from "./address";
import { Course } from "./Course";
import { Kind } from "./Kinds";

const LAST = 5; // movements; the rest is a press away
const NAME_MOST = 60; // accounts.rename
const LONGEST = 30; // the letters of a movement's name beside the list; the movement has it whole
const NOT_FOUND = 404;

const wrong = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface OneProps {
  id: string;
  today: string; // the service's
}

export function One({ id, today }: OneProps) {
  const { t } = useTranslation("balances");
  const page = useAccount(id, 0);
  const found = page.data?.account.account.id === id ? page.data : undefined; // not the one chosen before
  if (!found) {
    const isGone = page.error instanceof ApiError && page.error.status === NOT_FOUND;
    return isGone ? <p className="calm">{t("one.gone")}</p> : <Waiting query={page} />;
  }
  return (
    <article className="move">
      <Title>{accountName(found.account.account.label)}</Title>
      <Head item={found.account} today={today} />
      <Late item={found.account} />
      <Kind page={found} today={today} />
      <Last page={found} today={today} />
      <Course curve={found.curve} today={today} />
      <Through page={found} />
    </article>
  );
}

function Head({ item, today }: { item: AccountItem; today: string }) {
  const { t } = useTranslation("balances");
  const labels = useLabels().data ?? {};
  const [form, setForm] = useState<"" | "name" | "closing">("");
  const back = useGiveBack<HTMLDivElement>(form !== "");
  const close = useCloseAccount(item.account.id);
  const name = accountName(item.account.label);
  const reopen = (): void => {
    const was = item.closed_on;
    void close
      .mutateAsync(null)
      .then(() => say(t("closing.reopened", { name }), was ? () => close.mutate(was) : undefined))
      .catch((error: unknown) => say(t("closing.failed", { error: wrong(error) })));
  };
  const said = [
    t("one.what", { kind: labelOf(labels, "AccountType", item.type), bank: item.bank }),
    item.closed_on
      ? t("one.closedOn", { day: onDay(item.closed_on, today) })
      : item.closed
        ? t("one.closedOld")
        : item.balance && item.day && item.group !== "cards"
          ? t("one.at", { day: dayName(item.day, today) })
          : "",
    item.alias ? t("one.bankName", { label: accountName(item.label) }) : "",
  ];
  return (
    <header>
      {form === "name" ? (
        <NameForm item={item} onDone={() => setForm("")} />
      ) : (
        <div className="title" ref={back} tabIndex={-1}>
          <Name>{name}</Name>
          <Menu label={t("one.menu", { name })}>
            <Link to={movesOf(item.account.id)} data-done>
              {t("one.moves")}
            </Link>
            <button type="button" data-done onClick={() => setForm("name")}>
              {t("one.rename")}
            </button>
            <button type="button" data-done onClick={() => setForm("closing")}>
              {t(item.closed_on ? "one.closeDay" : "one.close")}
            </button>
            {item.closed_on ? (
              <button type="button" data-done onClick={reopen}>
                {t("one.reopen")}
              </button>
            ) : null}
          </Menu>
        </div>
      )}
      {item.closed || item.type === "debit_card" || item.type === "loan" ? null : (
        <p className="big">{item.balance ? exact(item.group === "cards" ? abs(item.balance) : item.balance) : t("one.noBalance")}</p>
      )}
      <p>{said.filter(Boolean).join(" ")}</p>
      {form === "closing" ? (
        <ClosingForm item={item} name={name} today={today} onDone={() => setForm("")} />
      ) : null}
    </header>
  );
}

function NameForm({ item, onDone }: { item: AccountItem; onDone: () => void }) {
  const { t } = useTranslation("balances");
  const rename = useRename(item.account.id);
  const [draft, setDraft] = useState(item.alias || accountName(item.label));
  const save = (event: FormEvent): void => {
    event.preventDefault();
    const name = draft.trim();
    onDone();
    if (name === item.alias || (!item.alias && name === accountName(item.label))) {
      return;
    }
    void rename
      .mutateAsync(name)
      .then(() => say(name ? t("name.saved", { name }) : t("name.gone"), () => rename.mutate(item.alias)))
      .catch((error: unknown) => say(t("name.failed", { error: wrong(error) })));
  };
  return (
    <form className="form" onSubmit={save} onKeyDown={(event) => (event.key === "Escape" ? onDone() : undefined)}>
      <label>
        {t("name.label")}
        <input
          autoFocus
          value={draft}
          maxLength={NAME_MOST}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setDraft(event.target.value)}
        />
      </label>
      <p className="small">{t("name.hint")}</p>
      <Buttons save={t("name.save")} cancel={t("name.cancel")} onCancel={onDone} />
    </form>
  );
}

interface ClosingFormProps {
  item: AccountItem;
  name: string;
  today: string;
  onDone: () => void;
}

/** The day it closed; the service refuses one before the account's last movement, and says so here. */
function ClosingForm({ item, name, today, onDone }: ClosingFormProps) {
  const { t } = useTranslation("balances");
  const close = useCloseAccount(item.account.id);
  const was = item.closed_on;
  const [day, setDay] = useState(was ?? today);
  const save = (event: FormEvent): void => {
    event.preventDefault();
    void close
      .mutateAsync(day)
      .then(() => {
        onDone();
        say(t("closing.saved", { name }), () => close.mutate(was));
      })
      .catch(() => undefined); // told in the form
  };
  return (
    <form className="form" onSubmit={save} onKeyDown={(event) => (event.key === "Escape" ? onDone() : undefined)}>
      <label>
        {t("closing.label")}
        <input
          autoFocus
          type="date"
          required
          value={day}
          max={today}
          aria-invalid={close.isError || undefined}
          onChange={(event) => {
            setDay(event.target.value);
            close.reset();
          }}
        />
      </label>
      {close.isError ? (
        <p role="alert" className="wrong">
          {close.error.message}
        </p>
      ) : (
        <p className="small">{t("closing.hint")}</p>
      )}
      <Buttons save={t("closing.save")} cancel={t("closing.cancel")} onCancel={onDone} isBusy={close.isPending} />
    </form>
  );
}

interface ButtonsProps {
  save: string;
  cancel: string;
  onCancel: () => void;
  isBusy?: boolean;
}

function Buttons({ save, cancel, onCancel, isBusy = false }: ButtonsProps) {
  return (
    <div className="buttons">
      <button type="submit" className="button main" disabled={isBusy}>
        {save}
      </button>
      <button type="button" className="button" onClick={onCancel}>
        {cancel}
      </button>
    </div>
  );
}

/** What its documents owe: a balance no document prints, one that is late, months without any. */
function Late({ item }: { item: AccountItem }) {
  const { t } = useTranslation("balances");
  const { freshness } = item;
  if (item.closed) {
    return null;
  }
  const missing = freshness?.missing ?? [];
  const isUnknown = item.balance === null && item.group === "current";
  if (!freshness?.late && missing.length === 0 && !isUnknown) {
    return null;
  }
  const title = freshness?.late ? "one.late" : missing.length > 0 ? "one.missing" : null;
  const months = missing.map((month) => `${monthName(month)} ${month.slice(0, 4)}`).join(", ");
  return (
    <div className="gap">
      {title ? <b>{t(title)}</b> : null}
      {freshness?.late ? <p>{freshness.note}</p> : null}
      {missing.length > 0 ? <p>{t("one.missingText", { months })}</p> : null}
      {isUnknown ? <p>{t("one.noBalanceText")}</p> : null}
      <button type="button" className="link" onClick={addDocument}>
        {t("one.add")}
      </button>
    </div>
  );
}

function Last({ page, today }: { page: AccountPage; today: string }) {
  const { t } = useTranslation("balances");
  const { t: tm } = useTranslation("moves");
  const id = page.account.account.id;
  if (page.rows.length === 0) {
    return <p className="calm">{t("last.none")}</p>;
  }
  return (
    <section>
      <Sub>{t("last.title")}</Sub>
      <ol className="rows tight">
        {page.rows.slice(0, LAST).map((row, i, rows) => (
          <Line
            key={row.fingerprint}
            to={movesOf(id, row.fingerprint)}
            when={dayShort(row.day, today)}
            isWhenSaid={rows[i - 1]?.day === row.day}
            sub={foreign(row.original) || undefined}
            name={clip(nameOf(row, tm), LONGEST)}
            amount={row.amount}
            incoming={row.direction === "in"}
            hasTally={false}
          />
        ))}
      </ol>
      <p className="after">
        <Link to={movesOf(id)}>{t("last.all")}</Link>
      </p>
    </section>
  );
}

/** What runs through it, folded: the regular payments and incomes, what the bank charged, its documents. */
function Through({ page }: { page: AccountPage }) {
  const { t } = useTranslation("balances");
  const { payments, income, fees, account } = page;
  const first = fees.months[0];
  const last = fees.months.at(-1);
  const { freshness } = account;
  return (
    <div>
      <Regular series={payments} said={t("regular.out", { count: payments.length })} isIncome={false} />
      <Regular series={income} said={t("regular.in", { count: income.length })} isIncome />
      {fees.total.minor > 0 && first && last ? (
        <Fold said={t("fees.title", { amount: whole(fees.total) })}>
          <ul className="rows tight">
            {fees.categories.map((fee) => (
              <Line
                key={fee.category}
                to={hrefOf(
                  rowsLink({
                    account: account.account.id,
                    kind: "interest_fee",
                    category: fee.category,
                    from: monthDays(first).from,
                    to: monthDays(last).to,
                  }),
                )}
                name={fee.category}
                amount={fee.amount}
                hasTally={false}
              />
            ))}
          </ul>
          <p className="small">
            {t("fees.text", { from: `${monthName(first)} ${first.slice(0, 4)}`, to: `${monthName(last)} ${last.slice(0, 4)}` })}
          </p>
        </Fold>
      ) : null}
      {freshness ? (
        <Fold said={t("papers.title")}>
          <dl className="facts">
            <dt>{t("papers.last")}</dt>
            <dd>
              <Link to={`/belgeler/${freshness.document}`}>{freshness.name}</Link>
              <span className="times">{t("papers.reach", { day: dayName(freshness.last) })}</span>
            </dd>
          </dl>
          {freshness.expected ? (
            <p className="small">{t("papers.next", { day: onDay(freshness.expected) })}</p>
          ) : null}
          {account.note ? <p className="small">{account.note}</p> : null}
        </Fold>
      ) : null}
    </div>
  );
}

function Regular({ series, said, isIncome }: { series: readonly Series[]; said: string; isIncome: boolean }) {
  const { t } = useTranslation("balances");
  if (series.length === 0) {
    return null;
  }
  return (
    <Fold said={said}>
      <ul className="rows tight">
        {series.map((one) => (
          <Line
            key={one.id}
            to={`/abonelikler?seri=${encodeURIComponent(one.id)}`}
            name={shortName(one.payee)}
            sub={one.next_day ? t("regular.next", { day: dayName(one.next_day) }) : undefined}
            amount={one.amount}
            incoming={isIncome}
            hasTally={false}
          />
        ))}
      </ul>
    </Fold>
  );
}
