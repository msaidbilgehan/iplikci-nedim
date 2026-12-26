// One document (/belgeler/:id): what it covers, how it came, whether its rows add up to what it prints; the document
// itself, and the rows read from it. A row chosen (?satir=) is marked where it is printed.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { useCalendar, useDocumentDetail, useLabels, useRemoveDocument, useReparse } from "../../api/queries";
import type { DocumentDetail, DocumentRow } from "../../api/types";
import { PAGE, ROW } from "../../components/documents/query";
import { Viewer } from "../../components/documents/Viewer";
import { localDay } from "../../lib/format";
import { labelOf } from "../../lib/labels";
import { dayName, dayShort, stretch } from "../lib/days";
import { abs, exact } from "../lib/money";
import { Fold } from "../parts/Fold";
import { Icon } from "../parts/Icon";
import { Line } from "../parts/Line";
import { Menu } from "../parts/Menu";
import { reasonOf, say } from "../parts/message";
import { Sheet } from "../parts/Sheet";
import { Title } from "../parts/Title";
import { isNowhere, Waiting } from "../parts/Waiting";
import { wayOf } from "./Arrived";
import { paperName, unreadOf } from "./names";

const LIST = "/belgeler";

export default function Paper() {
  const { t } = useTranslation("papers");
  const { id = "" } = useParams();
  const detail = useDocumentDetail(id);
  return (
    <div className="paper">
      <p className="back">
        <Link to={LIST}>
          <Icon name="left" />
          {t("paper.back")}
        </Link>
      </p>
      {detail.data ? (
        <One key={id} found={detail.data} />
      ) : isNowhere(detail.error) ? (
        <p className="calm">{t("paper.gone")}</p>
      ) : (
        <Waiting query={detail} />
      )}
    </div>
  );
}

function One({ found }: { found: DocumentDetail }) {
  const { t } = useTranslation("papers");
  const [params] = useSearchParams();
  const { document, rows } = found;
  const chosen = rows.find((row) => row.fingerprint === params.get(ROW)) ?? null;
  const isRead = document.status === "processed";
  return (
    <article className="move paper-one">
      <Title>{paperName(document.name)}</Title>
      <Head found={found} />
      {isRead ? null : (
        <div className="gap">
          <b>{t(`paper.${unreadOf(document.status)}`)}</b>
          {document.reason ? <p>{document.reason}</p> : null}
          <p>{t("paper.kept")}</p>
        </div>
      )}
      <div className={rows.length > 0 ? "paper-and-rows" : undefined}>
        <section aria-labelledby="asli">
          <h2 id="asli" className="sr">
            {t("paper.original")}
          </h2>
          <Viewer document={document} kind={found.view} row={chosen} />
        </section>
        {rows.length > 0 ? <Rows found={found} chosen={chosen} params={params} /> : null}
      </div>
      <Came found={found} />
    </article>
  );
}

function Head({ found }: { found: DocumentDetail }) {
  const { t } = useTranslation("papers");
  const leave = useLeave();
  const today = useCalendar().data?.today;
  const reparse = useReparse();
  const [isDropping, setDropping] = useState(false);
  const { document, rows, more_rows: hasMore } = found;
  const name = paperName(document.name);
  const { period_start: start, period_end: end } = document;
  const way = wayOf(document);
  const readAgain = (): void => {
    void reparse
      .mutateAsync(document.sha256)
      .then(({ status }) => {
        if (status === "removed") {
          leave(t("paper.company", { name }));
        } else {
          say(t(status === "processed" ? "paper.readAgain" : `paper.${unreadOf(status)}Again`, { name }));
        }
      })
      .catch((error: unknown) => say(t("paper.failed", { error: reasonOf(error) })));
  };
  const said = [
    start && end
      ? t("paper.days", { days: stretch(start, end, today) })
      : end
        ? t("paper.days", { days: dayName(end, today) })
        : "",
    rows.length > 0 ? t("paper.rows", { count: rows.length }) : document.status === "processed" ? t("paper.noRows") : "",
    way ? t(`paper.came.${way}`, { day: dayName(localDay(document.added_at), today) }) : "",
  ];
  return (
    <header>
      <div className="title">
        <h1 className="name">{name}</h1>
        <Menu label={t("paper.menu", { name })}>
          <a href={`/api/documents/${document.sha256}/download`} download data-done>
            {t("paper.download")}
          </a>
          <button type="button" data-done onClick={readAgain}>
            {t("paper.again")}
          </button>
          <button type="button" data-done onClick={() => setDropping(true)}>
            {t("paper.drop")}
          </button>
        </Menu>
      </div>
      <p>{said.filter(Boolean).join(" ")}</p>
      {hasMore ? <p className="small">{t("paper.rowsMore", { count: rows.length })}</p> : null}
      {reparse.isPending ? <p role="status">{t("paper.reading")}</p> : rows.length > 0 ? <Checks found={found} /> : null}
      {isDropping ? <DropSheet sha256={document.sha256} name={name} onClose={() => setDropping(false)} /> : null}
    </header>
  );
}

/** To the list, which says why the page is gone; to whom has gone on to another page meanwhile it is only said. */
function useLeave(): (said: string) => void {
  const navigate = useNavigate();
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  return (said) => {
    if (isHere.current) {
      void navigate(LIST, { replace: true, state: { said } });
    } else {
      say(said);
    }
  };
}

/** Whether the rows add up to what the document prints, statement by statement. */
function Checks({ found }: { found: DocumentDetail }) {
  const { t } = useTranslation("papers");
  return (
    <>
      {found.checks.map((check) => {
        const words =
          check.printed === null
            ? { counted: "", printed: "", amount: "" }
            : { counted: exact(check.counted), printed: exact(check.printed), amount: exact(abs(check.printed)) };
        return (
          <p key={`${check.account}${check.cut}${check.printed?.currency ?? ""}`} className={check.verified ? "checked" : "checked wrong"}>
            <Icon name={check.verified ? "check" : "close"} size={18} />
            {check.verified
              ? check.printed === null || check.balance_checks
                ? t("paper.fitsRows")
                : t("paper.fits", words)
              : check.printed === null || check.balance_checks
                ? t("paper.fitsNotRows")
                : t("paper.fitsNot", words)}
          </p>
        );
      })}
    </>
  );
}

interface RowsProps {
  found: DocumentDetail;
  chosen: DocumentRow | null;
  params: URLSearchParams;
}

/** The rows as they were read; one pressed is marked in the document, pressed again it is let go. */
function Rows({ found, chosen, params }: RowsProps) {
  const { t } = useTranslation("papers");
  const today = useCalendar().data?.today;
  const to = (row: DocumentRow): string => {
    const next = new URLSearchParams(params);
    next.delete(PAGE);
    if (row === chosen) {
      next.delete(ROW);
    } else {
      next.set(ROW, row.fingerprint);
    }
    return `?${next.toString()}`;
  };
  return (
    <section aria-labelledby="okunan">
      <h2 id="okunan">{t("paper.read")}</h2>
      {chosen ? (
        <p>
          {t("paper.chosen")}: {chosen.description}.{" "}
          <Link to={`/islemler?satir=${encodeURIComponent(chosen.fingerprint)}`}>{t("paper.toMove")}</Link>
        </p>
      ) : null}
      <ol className="rows tight read-rows">
        {found.rows.map((row, i, rows) => (
          <Line
            key={row.fingerprint}
            to={to(row)}
            when={dayShort(row.day, today)}
            isWhenSaid={rows[i - 1]?.day === row.day}
            name={row.description}
            sub={row.counted ? undefined : t("paper.notCounted")}
            amount={abs(row.amount)}
            incoming={row.amount.minor < 0}
            hasTally={false}
            isCurrent={row === chosen}
          />
        ))}
      </ol>
    </section>
  );
}

/** How it came, folded: the e-mail's sender and subject with the way to it, what it came with, who read it. */
function Came({ found }: { found: DocumentDetail }) {
  const { t } = useTranslation("papers");
  const labels = useLabels().data ?? {};
  const today = useCalendar().data?.today;
  const { arrivals, parent, attachments, document, parser_version: version } = found;
  return (
    <Fold said={t("paper.arrivals")}>
      <ul className="plain">
        {arrivals.map((one, i) => (
          <li key={`${one.received_at}${i}`}>
            {labelOf(labels, "SourceKind", one.kind)}, {dayName(localDay(one.received_at), today)}
            <br />
            <span>
              {[one.sender, one.subject || one.name].filter(Boolean).join(": ")}
              {one.gmail ? (
                <>
                  {" "}
                  <a href={one.gmail} target="_blank" rel="noreferrer">
                    {t("paper.gmail")}
                  </a>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {parent ? (
        <p>
          <Link to={`${LIST}/${parent}`}>{t("paper.parent")}</Link>
        </p>
      ) : null}
      {attachments.length > 0 ? (
        <p>
          {t("paper.attachments")}:{" "}
          {attachments.map((one, i) => (
            <span key={one.sha256}>
              {i > 0 ? ", " : ""}
              <Link to={`${LIST}/${one.sha256}`}>{one.name}</Link>
            </span>
          ))}
        </p>
      ) : null}
      {document.reader ? (
        <p className="small">
          {t("paper.reader", { reader: [document.reader, version].filter(Boolean).join(" ") })}
        </p>
      ) : null}
    </Fold>
  );
}

interface DropSheetProps {
  sha256: string;
  name: string;
  onClose: () => void;
}

/** Asked before, as it cannot be taken back from here: the original goes to the system's Trash (ADR-0003). */
function DropSheet({ sha256, name, onClose }: DropSheetProps) {
  const { t } = useTranslation("papers");
  const leave = useLeave();
  const remove = useRemoveDocument();
  const drop = (): void => {
    void remove
      .mutateAsync(sha256)
      .then(() => leave(t("paper.dropped", { name })))
      .catch(() => undefined); // told in the sheet
  };
  return (
    <Sheet title={t("paper.dropTitle")} onClose={onClose}>
      <p>{t("paper.dropText", { name })}</p>
      {remove.isError ? (
        <p role="alert" className="wrong">
          {remove.error.message}
        </p>
      ) : null}
      <div className="buttons end">
        <button type="button" className="button" onClick={onClose}>
          {t("paper.dropCancel")}
        </button>
        <button type="button" className="button main" disabled={remove.isPending} onClick={drop}>
          {t("paper.dropDo")}
        </button>
      </div>
    </Sheet>
  );
}
