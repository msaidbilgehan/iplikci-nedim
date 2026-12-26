// What the list can do that is asked for now and then: the largest first, all the filters, several rows at once, a
// search kept by name, a file for Excel.

import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useRemoveView, useSavedViews, useSaveView } from "../../api/queries";
import { filtersOf, paramsOfView, viewQuery } from "../../components/transactions/query";
import { Icon } from "../parts/Icon";
import { Menu } from "../parts/Menu";
import { say } from "../parts/message";
import { Sheet } from "../parts/Sheet";

interface ListMenuProps {
  params: URLSearchParams;
  isNarrowed: boolean;
  isByDay: boolean;
  onSort: () => void;
  onFilter: () => void;
  onChoose: () => void;
}

export function ListMenu({ params, isNarrowed, isByDay, onSort, onFilter, onChoose }: ListMenuProps) {
  const { t } = useTranslation("moves");
  const views = useSavedViews().data ?? [];
  const save = useSaveView();
  const remove = useRemoveView();
  const [isKeeping, setKeeping] = useState(false);
  const forget = (name: string, query: Record<string, string[]>): void => {
    void remove
      .mutateAsync(name)
      .then(() => say(t("menu.forgot", { name }), () => void save.mutateAsync({ name, query })))
      .catch(tellFailed);
  };
  const tellFailed = (error: unknown): void =>
    say(t("keep.failed", { error: error instanceof Error ? error.message : String(error) }));
  return (
    <>
      <Menu label={t("menu.label")}>
        <button type="button" data-done onClick={onFilter}>
          {t("menu.filter")}
        </button>
        <button type="button" data-done onClick={onSort}>
          {t(isByDay ? "menu.largest" : "menu.newest")}
        </button>
        <button type="button" data-done onClick={onChoose}>
          {t("menu.choose")}
        </button>
        {isNarrowed ? (
          <button type="button" data-done onClick={() => setKeeping(true)}>
            {t("menu.keep")}
          </button>
        ) : null}
        <a href={`/api/transactions.csv?${filtersOf(params, true).toString()}`} download data-done>
          {t("menu.csv")}
        </a>
        {views.length > 0 ? (
          <div role="group" aria-label={t("menu.kept")} className="kept-list">
            <p className="small">{t("menu.kept")}</p>
            {views.map(({ name, query }) => (
              <div key={name}>
                <Link to={`?${paramsOfView(query).toString()}`} data-done>
                  {name}
                </Link>
                <button type="button" aria-label={t("menu.forget", { name })} onClick={() => forget(name, query)}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </Menu>
      {isKeeping ? (
        <KeepSheet
          onClose={() => setKeeping(false)}
          onKeep={(name) => {
            setKeeping(false);
            void save
              .mutateAsync({ name, query: viewQuery(params) })
              .then(() => say(t("keep.saved", { name })))
              .catch(tellFailed);
          }}
        />
      ) : null}
    </>
  );
}

function KeepSheet({ onClose, onKeep }: { onClose: () => void; onKeep: (name: string) => void }) {
  const { t } = useTranslation("moves");
  const [name, setName] = useState("");
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (name.trim()) {
      onKeep(name.trim());
    }
  };
  return (
    <Sheet title={t("keep.title")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          {t("keep.name")}
          <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="small">{t("keep.hint")}</p>
        <div className="buttons end">
          <button type="submit" className="button main" disabled={!name.trim()}>
            {t("keep.save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
