// Bugün: does the money last, what comes next, what waits for the person. The thread is drawn from the service's answer
// (F23); on the first day, with no document yet, there is only its beginning.

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useDashboard, useInHand, useNow, useSetup } from "../../api/queries";
import type { InHand } from "../../api/types";
import { type Holdings, readHoldings, saveHoldings } from "../../lib/preferences";
import { useWide } from "../parts/hooks";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { isFirstDay } from "./firstDay";
import { Hanging } from "./Hanging";
import { Headline, Unknown } from "./Headline";
import { Lying } from "./Lying";
import { Nedim } from "./Nedim";
import { leftWith, stepsOf } from "./picture";
import { Questions, useAsks } from "./Questions";
import { Ahead, Latest, ThisMonth } from "./Sections";
import { Start } from "./Start";
import { termsOf, type Wish, wishSteps } from "./wish";
import { WishLine } from "./WishLine";

export default function Today() {
  const { t } = useTranslation("today");
  const setup = useSetup();
  return (
    <>
      <Title>{t("title")}</Title>
      {setup.isPending ? (
        <div className="field today plain-head">
          <Waiting query={setup} />
        </div>
      ) : setup.data && isFirstDay(setup.data) ? (
        <Start />
      ) : (
        <TodayWithMoney />
      )}
    </>
  );
}

function TodayWithMoney() {
  const { t } = useTranslation("today");
  const isWide = useWide();
  const [counted, setCounted] = useState<Holdings>(readHoldings);
  const [wish, setWish] = useState<Wish | null>(null);
  const found = useAsks();
  const inHand = useInHand(counted);
  const cards = useNow().data?.cards;
  const sayings = useDashboard().data?.sayings ?? [];
  const hand = inHand.data;
  const terms = useMemo(() => termsOf(cards ?? []), [cards]);
  const steps = useMemo(
    () => (hand ? stepsOf(hand, wishSteps(wish, terms), t("wish.title")) : []),
    [hand, wish, terms, t],
  );
  if (!hand) {
    return (
      <div className="field today plain-head">
        <Waiting query={inHand} />
      </div>
    );
  }
  const count = (): void => {
    const next = counted === "all" ? "tl" : "all";
    saveHoldings(next);
    setCounted(next);
  };
  const hasOther = hand.counted === "tl" || hand.other.minor > 0;
  const nedim = <Nedim sayings={sayings} />;
  if (!hand.is_known) {
    return (
      <>
        <div className="field today plain-head unknown">
          <Unknown isTl={hand.counted === "tl"} onCount={count} />
          {nedim}
        </div>
        <Under found={found} hand={hand} isWide={isWide} />
      </>
    );
  }
  const left = leftWith(hand, steps);
  const headline = (
    <Headline
      hand={hand}
      left={left}
      isWished={left !== hand.left.minor}
      waiting={found.asks.length}
      onCount={hasOther ? count : null}
      wish={<WishLine hand={hand} terms={terms} wish={wish} onWish={setWish} />}
    />
  );
  return (
    <>
      <div className="field today">
        {isWide ? (
          <Lying hand={hand} steps={steps} aside={nedim}>
            {headline}
          </Lying>
        ) : (
          <Hanging hand={hand} steps={steps} aside={nedim}>
            {headline}
          </Hanging>
        )}
      </div>
      <Under found={found} hand={hand} isWide={isWide} />
    </>
  );
}

interface UnderProps {
  found: ReturnType<typeof useAsks>;
  hand: InHand;
  isWide: boolean;
}

/** What stands under the thread; on a phone the thread itself tells what is ahead, when there is one. */
function Under({ found, hand, isWide }: UnderProps) {
  return (
    <div className="paper two">
      <Questions found={found} today={hand.today} />
      {isWide || !hand.is_known ? <Ahead hand={hand} /> : null}
      <Latest today={hand.today} />
      <ThisMonth />
    </div>
  );
}
