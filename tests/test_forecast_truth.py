"""The forecast held against the truth (F09, F23): households whose every movement, past and to come, is known.

Their documents reach the program late, each in its own way, and go through the ledger itself (analysis.build). What
the forecast says the accounts will hold at each day's end is then compared with what they will: a payment counted
twice, or never, stood under "Elinizde … kalır" until the last review of 1.3.0 built households like these. The
households are drawn the same way on every run: a new one is found by raising EXAMPLES, not by luck."""

import hashlib
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from decimal import Decimal
from itertools import pairwise

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from iplikci.analysis import build
from iplikci.app import outlook
from iplikci.app.analysis import Analysis
from iplikci.app.in_hand import in_hand
from iplikci.categorize import DEFAULT_RULES, Categorizer, RuleSet
from iplikci.domain.codes import AccountType, TransactionKind
from iplikci.domain.dates import add_months
from iplikci.domain.models import Account, ParseResult, Statement, Transaction
from iplikci.insights import interpret

EXAMPLES = 40
FIRST = date(2026, 3, 1)  # the household's first day, and the first its lists cover
AHEAD = 60  # days the forecast looks ahead
OPENING = 500_000  # in each account on the first day
ME = "Örnek Kişi"
BANKS = ("TEB", "QNB", "Garanti")
RULES = (
    RuleSet.parse("Konut:\n  Kira:\n    Ev kirası: [EV KIRASI]\n_düzenli: [Kira]\n", "personal.yaml"),
    RuleSet.read(DEFAULT_RULES),
)
KINDS = {"number": TransactionKind.CARD_PAYMENT, "payment": TransactionKind.CARD_PAYMENT}


@dataclass(frozen=True)
class Card:
    """A credit card, what is paid of it every month and how the documents tell it."""

    name: str
    bank: str
    digits: str
    cut: int  # the day of the month its statements are cut on
    bill: int  # what is paid every month
    payer: int = 0  # the account that pays it
    in_turns: bool = False  # the household's two accounts pay it in turn
    share: Decimal = Decimal(1)  # of each statement paid; what is spent every month is what is paid
    # A statement's payments: (days before its due date, the part of what is paid of it).
    parts: tuple[tuple[int, Decimal], ...] = ((0, Decimal(1)),)
    # What the paying account's list prints: the card's number, a card payment without it, the user's own name, or the
    # receiving bank alone.
    row: str = "number"
    lag: int = 1  # days after its cut a statement comes
    has_due: bool = True  # its statements print the due date, ten days after the cut
    # Paid once on top of what it asks: (days after the due date, how much), the last time before today. What is spent
    # stays the same, so its next statements ask as much less.
    extra: tuple[int, int] | None = None

    @property
    def account(self) -> Account:
        label = f"{self.bank} •{self.digits}"
        return Account(self.name, label, self.bank, AccountType.CREDIT_CARD, number=self.digits)

    def printed(self) -> tuple[TransactionKind, str, str]:
        """(kind, description, counterparty) of a payment on the paying account's list."""
        text = {
            "number": f"5555 66** **** {self.digits} NO.LU KARTA ÖDEME",
            "payment": "KREDİ KARTI ÖDEME",
            "name": f"FAST {self.bank} ANA SUBE",
            "bank": f"{self.bank.upper()} BANKASI A.Ş.",
        }[self.row]
        return KINDS.get(self.row, TransactionKind.TRANSFER_CANDIDATE), text, ME if self.row == "name" else ""


@dataclass(frozen=True)
class Moved:
    """Money that leaves an account (above zero) or comes into it, and what its list prints: nothing for a loan's
    installment, which only its own receipt tells."""

    day: date
    account: int
    amount: Decimal
    kind: TransactionKind | None = None
    text: str = ""
    who: str = ""


@dataclass(frozen=True)
class Household:
    """An account per bank; the first gets the salary. lags: how many days before today each account's list ends."""

    today: date
    banks: tuple[str, ...]
    lags: tuple[int, ...]
    salary: int  # the day of the month it comes
    rent: tuple[int, int]  # the day, the account that pays it
    cards: tuple[Card, ...] = ()
    loan: tuple[int, int] | None = None  # the day, the paying account: its installments' receipts come the same day
    card_receipts: bool = False  # the card's bank mails a receipt of each payment the same day
    transfer_receipts: bool = False  # the paying account's bank mails a receipt of each transfer the same day
    type: AccountType = AccountType.CURRENT
    months: tuple[date, ...] = field(default=(), init=False)

    def __post_init__(self) -> None:
        last = self.today + timedelta(days=AHEAD + 40)
        count = (last.year - FIRST.year) * 12 + last.month - FIRST.month + 1
        object.__setattr__(self, "months", tuple(add_months(FIRST, k) for k in range(count)))

    def account(self, index: int) -> Account:
        bank = self.banks[index]
        return Account(f"hesap-{index}", f"{bank} hesabı", bank, self.type, number=f"90011122{index}")

    # --- what happens ---------------------------------------------------------------------------------------------

    def bills(self, card: Card) -> list[tuple[date, Decimal, list[tuple[date, int, Decimal]]]]:
        """The card's statements: (cut, what it asks, the payments of it as (day, account, amount))."""
        found: list[tuple[date, Decimal, list[tuple[date, int, Decimal]]]] = []
        dues = [month.replace(day=card.cut) + timedelta(days=10) for month in self.months]
        more = timedelta(days=card.extra[0]) if card.extra else timedelta(0)
        paid_more = max((k for k, due in enumerate(dues) if card.extra and due + more <= self.today), default=None)
        held = Decimal(0)  # of the household's money, by the card
        for k, due in enumerate(dues):
            payer = k % 2 if card.in_turns else card.payer
            asked = card.bill - held
            paid = [(due - timedelta(days=before), payer, asked * part) for before, part in card.parts if asked > 0]
            found.append((due - timedelta(days=10), card.bill / card.share - held, paid))
            held = max(held - card.bill, Decimal(0))
            if card.extra and k == paid_more:
                paid.append((due + more, payer, Decimal(card.extra[1])))
                held += card.extra[1]
        return found

    def movements(self) -> list[Moved]:
        found: list[Moved] = []
        for month in self.months:
            salary = month.replace(day=self.salary)
            found.append(Moved(salary, 0, Decimal(-40000), TransactionKind.INCOME, "MAAS ODEMESI ORNEK ISVEREN A.S."))
            day, payer = self.rent
            found.append(Moved(month.replace(day=day), payer, Decimal(15000), TransactionKind.PURCHASE, "EV KIRASI"))
            if self.loan is not None:
                found.append(Moved(month.replace(day=self.loan[0]), self.loan[1], Decimal(3000)))
        for card in self.cards:
            for _, _, paid in self.bills(card):
                found += [Moved(day, payer, amount, *card.printed()) for day, payer, amount in paid]
        return sorted(found, key=lambda m: (m.day, m.account, m.text))

    def held(self, day: date) -> Decimal:
        """What the accounts hold together at the end of a day."""
        return Decimal(OPENING) * len(self.banks) - sum(
            (m.amount for m in self.movements() if m.day <= day), Decimal(0)
        )

    # --- what the program sees of it ------------------------------------------------------------------------------

    def lists(self) -> list[ParseResult]:
        found: list[ParseResult] = []
        for index in range(len(self.banks)):
            account, until = self.account(index), self.today - timedelta(days=self.lags[index])
            told = [m for m in self.movements() if m.account == index and m.day <= until]
            rows = [
                Transaction(m.day, m.text, m.amount, m.kind, account.id, counterparty=m.who)
                for m in told
                if m.kind is not None
            ]
            closing = Decimal(OPENING) - sum((m.amount for m in told), Decimal(0))
            made = Statement(account.id, until, "TRY", f"liste-{index}", Decimal(OPENING), closing, rows, start=FIRST)
            found.append(ParseResult(parser="teb.account_html", accounts=[account], statements=[made], holder=ME))
        return found

    def statements(self, card: Card) -> list[ParseResult]:
        """The card's statements that have come: each with the month's purchases and the payments since the last."""
        found: list[ParseResult] = []
        before, paid = Decimal(0), list[tuple[date, int, Decimal]]()
        for cut, total, payments in self.bills(card):
            spent = total - before + sum((amount for _, _, amount in paid), Decimal(0))
            rows = [Transaction(cut - timedelta(days=20), "ORNEK MARKET", spent, TransactionKind.PURCHASE, card.name)]
            rows += [
                Transaction(day, "ÖDEME TEŞEKKÜR EDERİZ", -amount, TransactionKind.CARD_PAYMENT, card.name)
                for day, _, amount in paid
            ]
            due = cut + timedelta(days=10) if card.has_due else None
            made = Statement(card.name, cut, "TRY", f"{card.name}-{cut}", before, total, rows, due_date=due)
            if cut + timedelta(days=card.lag) <= self.today:
                found.append(
                    ParseResult(parser="teb.bonus_card", accounts=[card.account], statements=[made], holder=ME)
                )
            before, paid = total, payments
        return found

    def receipts(self) -> list[ParseResult]:
        found: list[ParseResult] = []

        def slip(parser: str, account: Account, rows: list[Transaction], key: str) -> None:
            found.append(ParseResult(parser=parser, accounts=[account], transactions=rows, receipt_key=key, holder=ME))

        for card in self.cards if self.card_receipts else ():
            for day, _, amount in (payment for _, _, paid in self.bills(card) for payment in paid):
                if day <= self.today:
                    kind = TransactionKind.CARD_PAYMENT_NO_STATEMENT
                    row = Transaction(day, f"•{card.digits} borç ödemesi", amount, kind, card.name)
                    slip("teb.card_payment_receipt", card.account, [row], f"kart-{card.name}-{day}")
        for index in range(len(self.banks)) if self.transfer_receipts else ():
            account = self.account(index)
            for m in self.movements():
                if m.account == index and m.day <= self.today and m.kind is TransactionKind.TRANSFER_CANDIDATE:
                    row = Transaction(m.day, m.text, m.amount, m.kind, account.id, counterparty=m.who)
                    slip("teb.interbank_receipt", account, [row], f"fast-{index}-{m.day}-{m.amount}")
        if self.loan is not None:
            loan = Account("kredi", "Kredi …4321", self.banks[self.loan[1]], AccountType.LOAN, number="4321")
            for day in (month.replace(day=self.loan[0]) for month in self.months):
                if day <= self.today:
                    rows = [
                        Transaction(day, "taksit, anapara", Decimal(2000), TransactionKind.LOAN_PRINCIPAL, "kredi"),
                        Transaction(day, "taksit, faiz", Decimal(1000), TransactionKind.INTEREST_FEE, "kredi"),
                    ]
                    slip("qnb.edekont", loan, rows, f"kredi-{day}")
        return found

    def analysis(self) -> Analysis:
        read = [*self.lists(), *(made for card in self.cards for made in self.statements(card)), *self.receipts()]
        documents = [(Doc(f"belge-{n}"), result, None) for n, result in enumerate(read)]
        ds = build(documents, Categorizer.from_layers(*RULES), {"ad_soyad": [ME]})
        found = Analysis.__new__(Analysis)  # only what the use cases read
        for name, value in {"dataset": ds, "insights": interpret(ds), "aliases": {}}.items():
            object.__setattr__(found, name, value)
        return found


@dataclass(frozen=True)
class Doc:
    name: str
    origin: str = ""

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.name.encode()).hexdigest()


def gaps(home: Household) -> list[tuple[date, Decimal]]:
    """What the forecast says the accounts hold less what they will, on the days after today that it changes, but for
    a gap no longer than the days a card is paid before or after its due date."""
    shift = max((abs(days) for card in home.cards for days, _ in card.parts), default=0)
    expected = outlook.cash_flow(home.analysis(), home.today).forecast
    summed = dict(expected.summed())
    changes: list[tuple[date, Decimal]] = []
    for n in range(1, AHEAD):
        day = home.today + timedelta(days=n)
        gap = summed[day] - expected.owed(day) - home.held(day)
        if abs(gap - (changes[-1][1] if changes else 0)) > Decimal("0.05"):
            changes.append((day, gap))
    changes.append((home.today + timedelta(days=AHEAD), Decimal(0)))  # where the days looked at end
    return [(day, gap) for (day, gap), (end, _) in pairwise(changes) if abs(gap) > 1 and (end - day).days > shift]


# --- the households -------------------------------------------------------------------------------------------------


@st.composite
def households(
    draw: st.DrawFn,
    accounts: tuple[int, int] = (1, 2),
    cards: tuple[int, int] = (1, 1),
    at: str = "any",  # the cards' bank: the paying account's ("own"), another ("other") or any
    rows: Sequence[str] = ("number",),
    cuts: tuple[int, int] = (1, 28),
    lags: tuple[int, int] = (0, 40),
    **of_card: st.SearchStrategy,
) -> Household:
    count = draw(st.integers(*accounts))
    banks = BANKS[:count]
    found: list[Card] = []
    for k in range(draw(st.integers(*cards))):
        payer = draw(st.integers(0, count - 1))
        bank = {"own": banks[payer], "other": next(b for b in BANKS if b != banks[payer])}.get(at)
        found.append(
            Card(
                name=f"kart-{k}",
                bank=bank or draw(st.sampled_from(BANKS)),
                digits=("1234", "9876", "5550")[k],
                cut=draw(st.integers(*cuts)),
                bill=(2000, 7000, 11000)[k],
                payer=payer,
                row=draw(st.sampled_from(rows)),
                **{name: draw(value) for name, value in of_card.items()},
            )
        )
    return Household(
        today=draw(st.dates(date(2026, 11, 1), date(2027, 3, 31))),
        banks=banks,
        lags=tuple(draw(st.integers(*lags)) for _ in banks),
        salary=draw(st.integers(1, 28)),
        rent=(draw(st.integers(1, 28)), draw(st.integers(0, count - 1))),
        cards=tuple(found),
    )


HALF = Decimal("0.5")
SOONER = st.integers(0, 9).map(lambda days: ((days, Decimal(1)),))
LATER = st.integers(-6, 0).map(lambda days: ((days, Decimal(1)),))
FAMILIES = {
    "no card": households(cards=(0, 0)),
    "cards of any bank, their numbers on the list": households(cards=(2, 3)),
    "two cards of one bank, neither named": households(accounts=(1, 1), cards=(2, 2), at="own", rows=("payment",)),
    "a card of another bank, by the user's name or the bank alone": households(at="other", rows=("name", "bank")),
    "a card of another bank, by a card payment that names none": households(at="other", rows=("payment",)),
    "statements a month late": households(lag=st.integers(1, 30), parts=SOONER),
    "statements that print no due date": households(lag=st.integers(1, 30), has_due=st.just(False)),
    "paid after the due date": households(at="own", parts=LATER),
    "paid in two parts": households(lag=st.integers(1, 15), parts=st.just(((5, HALF), (0, HALF)))),
    "a part of the statement paid": households(share=st.just(Decimal("0.4")), parts=SOONER),
    "paid by two accounts in turn": households(accounts=(2, 2), in_turns=st.just(True)),
    # The statement paid past is in hand by then: before it, a larger payment is all it asked.
    "paid more than it asked": households(
        lags=(0, 0), lag=st.integers(1, 10), extra=st.tuples(st.integers(1, 17), st.sampled_from((800, 2000, 5000)))
    ),
    "receipts of the cards' payments": households(cards=(1, 2), lag=st.integers(1, 30)).map(
        lambda home: replace(home, card_receipts=True)
    ),
    "receipts of the transfers that pay a card": households(at="other", rows=("name", "bank")).map(
        lambda home: replace(home, transfer_receipts=True)
    ),
    "a loan told by its receipts": households(accounts=(2, 2)).map(lambda home: replace(home, loan=(14, 1))),
    "an overdraft account": households(accounts=(1, 1)).map(lambda home: replace(home, type=AccountType.OVERDRAFT)),
}


@pytest.mark.parametrize("family", FAMILIES)
def test_every_payment_is_counted_once_whichever_documents_have_come(family: str):
    @settings(max_examples=EXAMPLES, deadline=None, derandomize=True, suppress_health_check=list(HealthCheck))
    @given(FAMILIES[family])
    def check(home: Household) -> None:
        assert gaps(home) == []

    check()


@settings(max_examples=EXAMPLES * 2, deadline=None, derandomize=True, suppress_health_check=list(HealthCheck))
@given(households(cards=(0, 2)))
def test_the_line_and_what_is_left_are_what_the_accounts_will_hold(home: Household):
    """Bugün's line day by day, from the last salary to the next: known days as they were, the rest as they will be,
    today before what it still brings and asks; and the least there is before the next salary."""
    found, today = in_hand(home.analysis(), home.today), home.today
    unseen = [m for m in home.movements() if m.day == today and home.lags[m.account] > 0]
    this_morning = home.held(today) + sum((m.amount for m in unseen), Decimal(0))
    told = dict(found.days)
    assert {day: told[day] for day in told if day != today} == {day: home.held(day) for day in told if day != today}
    assert told[today] == this_morning
    # Tonight's low counts too, before a salary of today is there to pay what today asks.
    tonight = this_morning - sum((m.amount for m in unseen if m.amount > 0), Decimal(0))
    days = range(1, (found.last - today).days + 1)
    assert found.left == min(this_morning, tonight, *(home.held(today + timedelta(days=n)) for n in days))
