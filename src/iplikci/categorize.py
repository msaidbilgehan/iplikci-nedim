"""Assign merchant, category, group and necessity to transactions using the category rules."""

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import cast

import yaml

from .domain.codes import CARD_TYPES, AccountType, CategoryReason, Necessity, TransactionKind
from .domain.labels import NECESSITY
from .domain.models import TRY, Account, DeclaredIncome, Transaction
from .domain.text import fold, nfc, title_tr

# The generic rules shipped with the app. The user's own rules go above them in a file of their own.
DEFAULT_RULES = Path(__file__).parent / "rules" / "default.yaml"
PERSONAL_TEMPLATE = """\
# Kişisel kategori kurallarınız. Uygulamayla gelen genel kuralların üstüne biner: burada tutan bir kural
# onlardan önce gelir. Yapı aynıdır: Ana grup → Kategori → İşletme ya da kişi adı → [desenler].
#
# Kişiye özgü kararlar buraya yazılır: kira ve aidat alıcıları, aile ve kişiler, gelir kaynakları, biten
# ödemeler (_biten), her ay gelen gelirler (_düzenli_gelir), bir işyerinin gerekliliği (_gereklilik_işyeri).
"""

FINANCE_GROUP = "Banka & Finans"
OTHER_GROUP = "Diğer"
UNCATEGORIZED = "Diğer Harcamalar"
OTHER_INCOME = "Diğer Gelirler"
TO_PEOPLE = "Kişilere Gönderilen"

# Every chart gives a group and a necessity level the same colour: the first eight groups (rule-file
# order) take categorical slots 1-8, later groups and "Diğer" the neutral colour (0). Blue / yellow /
# magenta passed the palette checks as an adjacent stack of necessity levels in both modes.
MAX_COLORED_GROUPS = 8
NECESSITY_SLOTS = {Necessity.REQUIRED: 1, Necessity.OPTIONAL: 4, Necessity.UNNECESSARY: 5, Necessity.UNKNOWN: 0}


def group_slot(groups: list[str], group: str) -> int:
    i = groups.index(group) if group in groups else len(groups)
    return i + 1 if i < MAX_COLORED_GROUPS and group != OTHER_GROUP else 0


# Kinds that are not purchases get a fixed category in the finance group.
KIND_CATEGORY = {
    TransactionKind.LOAN_PRINCIPAL: "Kredi & Borç Anapara",
    TransactionKind.CASH_ADVANCE: "Nakit Avans & Çekim",
    TransactionKind.CARD_PAYMENT_NO_STATEMENT: "Ekstresiz Kart Ödemeleri",
    TransactionKind.CARD_PAYMENT: "Kart Borcu Ödemeleri",
    TransactionKind.OWN_TRANSFER: "Hesaplar Arası Transfer",
    # Trades a brokerage statement prints; a BES or capital payment gets its category from a rule instead.
    TransactionKind.INVESTMENT: "Hisse Senedi Alım-Satımı",
}
FX_CATEGORY = "Döviz & Altın Alım-Satımı"
FEE_CATEGORIES = {
    "card_interest": "Kredi Kartı Faizi",
    "overdraft_interest": "Ek Hesap (KMH) Faizi",
    "loan_interest": "Kredi Faizi",
    "transfer_fee": "Transfer & İşlem Ücretleri",
    "card_fee": "Kart Aidatı & Ücretleri",
}

# The categories the program keeps for a kind of row stand for that kind: a transfer a rule or the user puts in one is
# that kind (a payment to "Hesaplar Arası Transfer" is an own transfer, not a purchase).
_CATEGORY_KIND = {
    **{category: kind for kind, category in KIND_CATEGORY.items()},
    FX_CATEGORY: TransactionKind.OWN_TRANSFER,
    **dict.fromkeys(FEE_CATEGORIES.values(), TransactionKind.INTEREST_FEE),
}

# `_tür` of a category, as the rule file writes it (folded), per money direction (out, in).
_KIND_BY_TYPE = {
    "": (TransactionKind.PURCHASE, TransactionKind.REFUND),
    "gelir": (TransactionKind.P2P_TRANSFER, TransactionKind.INCOME),
    "kisi": (TransactionKind.P2P_TRANSFER, TransactionKind.INCOME),
    "borc": (TransactionKind.LOAN_PRINCIPAL, TransactionKind.LOAN_PRINCIPAL),
    "yatirim": (TransactionKind.INVESTMENT, TransactionKind.INVESTMENT),
}

_GENERIC = "_"
_WEAK = "_ZAYIF"
_TYPE_KEY = "_TUR"
_EXCEPT_KEY = "_HARIC"
_MONTH = re.compile(r"\d{4}-\d{2}")
_NONE: tuple[str, ...] = ()


@dataclass
class Rule:
    group: str
    category: str
    merchant: str  # "" for generic keywords
    regex: re.Pattern
    squashed: str  # multi-word pattern without spaces, for descriptions printed without spaces
    pattern: str = ""  # as the rule file writes it
    layer: str = ""  # the name of the rule file (RuleSet.name)

    def find(self, folded: str, squashed: str, unless: Sequence[str] = _NONE) -> int | None:
        """Where the pattern first matches, passing over a match that runs into one of `unless`, the words its
        category's `_hariç` says are not it ("KIRA" in "KIRAATHANESİ"); a later match still counts."""
        for m in self.regex.finditer(folded):
            if not any(folded.startswith(word, m.start()) for word in unless):
                return m.start()
        if self.squashed:
            words = [word.replace(" ", "") for word in unless]
            at = squashed.find(self.squashed)
            while at != -1:
                if not any(squashed.startswith(word, at) for word in words):
                    return at
                at = squashed.find(self.squashed, at + 1)
        return None


def _compile(pattern: str) -> tuple[re.Pattern, str]:
    pattern = str(pattern)
    if pattern.startswith("re:"):
        return re.compile(pattern[3:]), ""
    p = fold(pattern)
    # Match at the start of a word: "BIM" finds "BIM A.S." but not "EBIM".
    return re.compile(r"(?<![A-Z])" + re.escape(p)), (p.replace(" ", "") if " " in p else "")


def _level(value: str, name: str) -> Necessity:
    """A necessity level as the rule file writes it (its Turkish label)."""
    level = {fold(label): code for code, label in NECESSITY.items()}.get(fold(value))
    if not level:
        raise ValueError(f"{name}: bilinmeyen gereklilik '{value}' (seçenekler: {', '.join(NECESSITY.values())})")
    return level


def _ended(entries: dict, name: str) -> dict[str, str]:
    """`_biten`: merchant -> month ("YYYY-MM") after which no payment is expected.
    YAML reads 2026-10-12 as a date, so only the year and month are kept."""
    out = {}
    for merchant, when in entries.items():
        month = str(when)[:7]
        if not _MONTH.fullmatch(month):
            raise ValueError(f"{name}: _biten altında '{merchant}' için ay YYYY-AA biçiminde olmalı (ör. 2026-10)")
        out[fold(str(merchant))] = month
    return out


# `_düzenli_gelir`'s fields, folded: the amount, its currency (TL when left out) and the day of the month.
_INCOME_FIELDS = ("TUTAR", "PARA", "GUN")
_CURRENCY = re.compile(r"[A-Z]{3}")


def _declared(entries: dict, name: str) -> dict[str, DeclaredIncome]:
    """`_düzenli_gelir`: payer -> {tutar, para, gün}, an income the user says comes every month."""
    out: dict[str, DeclaredIncome] = {}
    for merchant, value in entries.items():
        where = f"{name}: _düzenli_gelir altında '{merchant}'"
        if not isinstance(value, dict):  # the user's file, not a bug: a ValueError, as every other rule's
            example = "{tutar: 1800, para: EUR, gün: 5}"
            raise ValueError(f"{where} için {{tutar: …, para: …, gün: …}} yazılmalı (ör. {example})")  # noqa: TRY004
        fields = {fold(str(k)): v for k, v in cast(dict[object, object], value).items()}
        if unknown := sorted(set(fields) - set(_INCOME_FIELDS)):
            raise ValueError(f"{where} için bilinmeyen alan: {', '.join(unknown).lower()} (tutar, para, gün)")
        try:
            amount = Decimal(str(fields.get("TUTAR", "")))
        except InvalidOperation:
            amount = Decimal(0)
        if not amount.is_finite() or amount <= 0:
            raise ValueError(f"{where} için tutar sıfırdan büyük bir sayı olmalı (ör. tutar: 1800)")
        currency = str(fields.get("PARA", "TL")).strip().upper()
        currency = TRY if currency in ("TL", TRY) else currency
        if not _CURRENCY.fullmatch(currency):
            raise ValueError(f"{where} için para TL ya da üç harfli bir kod olmalı (ör. para: EUR)")
        day = fields.get("GUN")
        if not isinstance(day, int) or isinstance(day, bool) or not 1 <= day <= 31:
            raise ValueError(f"{where} için gün 1 ile 31 arasında bir sayı olmalı (ör. gün: 1)")
        out[fold(str(merchant))] = DeclaredIncome(nfc(str(merchant)), amount, currency, day)
    return out


def _earliest(rules: list[Rule], f: str, sq: str, unless: Mapping[str, Sequence[str]]) -> Rule | None:
    best, best_pos = None, None
    for rule in rules:
        pos = rule.find(f, sq, unless.get(rule.category, _NONE))
        if pos is not None and (best_pos is None or pos < best_pos):
            best, best_pos = rule, pos
    return best


@dataclass
class RuleSet:
    """The rules of one rule file (a layer)."""

    name: str
    groups: list[str] = field(default_factory=list)  # in file order
    categories: dict[str, str] = field(default_factory=dict)  # category -> group, in file order
    types: dict[str, str] = field(default_factory=dict)  # category -> `_tür`
    exceptions: dict[str, list[str]] = field(default_factory=dict)  # category -> `_hariç`, folded
    necessity: dict[str, Necessity] = field(default_factory=dict)  # category -> level
    merchant_necessity: dict[str, Necessity] = field(default_factory=dict)  # folded merchant -> level
    ended: dict[str, str] = field(default_factory=dict)  # folded merchant -> last month with a payment
    income: dict[str, DeclaredIncome] = field(default_factory=dict)  # folded payer -> the income it brings monthly
    regular: set[str] = field(default_factory=set)  # categories of commitments: rent, dues, bills, subscriptions
    named: list[Rule] = field(default_factory=list)
    generic: list[Rule] = field(default_factory=list)
    weak: list[Rule] = field(default_factory=list)
    bank_categories: dict[str, str] = field(default_factory=dict)

    @classmethod
    def read(cls, path: Path) -> "RuleSet":
        return cls.parse(path.read_text(encoding="utf-8"), path.name)

    @classmethod
    def parse(cls, text: str, name: str) -> "RuleSet":
        data = yaml.safe_load(text) or {}
        if not isinstance(data, dict):
            raise ValueError(f"{name} 'Ana grup: …' eşlemelerinden oluşmalı")  # noqa: TRY004 - the user's file, not a bug
        rules = cls(name)
        for group, categories in data.items():
            group = nfc(str(group))
            key = fold(group)
            if key == "_BANKA_KATEGORILERI":
                rules.bank_categories = {fold(k): nfc(str(v)) for k, v in (categories or {}).items()}
                continue
            if key == "_GEREKLILIK":
                for level, names in (categories or {}).items():
                    for category in names or []:
                        rules.necessity[nfc(str(category))] = _level(str(level), name)
                continue
            if key == "_GEREKLILIK_ISYERI":
                rules.merchant_necessity = {fold(str(k)): _level(str(v), name) for k, v in (categories or {}).items()}
                continue
            if key == "_BITEN":
                rules.ended = _ended(categories or {}, name)
                continue
            if key == "_DUZENLI_GELIR":
                rules.income = _declared(categories or {}, name)
                continue
            if key == "_DUZENLI":
                rules.regular = {nfc(str(c)) for c in categories or []}
                continue
            if group.startswith("_"):
                continue
            rules.groups.append(group)
            for category, merchants in (categories or {}).items():
                category = nfc(str(category))
                rules.categories[category] = group
                for merchant, patterns in (merchants or {}).items():
                    merchant = nfc(str(merchant))
                    if fold(merchant) == _TYPE_KEY:
                        rules.types[category] = fold(str(patterns)).lower()
                        continue
                    if fold(merchant) == _EXCEPT_KEY:
                        words = [patterns] if isinstance(patterns, str) else patterns or []
                        rules.exceptions[category] = [fold(str(word)) for word in words]
                        continue
                    if isinstance(patterns, str):
                        patterns = [patterns]
                    target = {_GENERIC: rules.generic, _WEAK: rules.weak}.get(fold(merchant), rules.named)
                    for p in patterns or []:
                        regex, squashed = _compile(p)
                        merchant_name = "" if target is not rules.named else merchant
                        target.append(Rule(group, category, merchant_name, regex, squashed, str(p), name))
        return rules

    def strong(self, f: str, sq: str, unless: Mapping[str, Sequence[str]]) -> Rule | None:
        """Named merchants in file order, then the generic keyword found first in the description; `unless` holds
        each category's `_hariç`, every layer's together."""
        for rule in self.named:
            if rule.find(f, sq, unless.get(rule.category, _NONE)) is not None:
                return rule
        return _earliest(self.generic, f, sq, unless)


class Categorizer:
    """The rules of one or more layers, the first layer first: the user's own rules go above the ones shipped
    with the app (docs/domain/categorization.md). A rule of an upper layer that matches wins; only when none does
    are the layers below tried."""

    def __init__(self, *paths: Path):
        self._combine([RuleSet.read(p) for p in paths])

    @classmethod
    def layered(cls, personal: Path | None, defaults: Path | None = DEFAULT_RULES) -> "Categorizer":
        """The user's rules over the defaults; a personal file that does not exist yet is simply left out."""
        return cls(*(p for p in (personal, defaults) if p is not None and (p is defaults or p.exists())))

    @classmethod
    def from_layers(cls, *layers: RuleSet) -> "Categorizer":
        c = cls.__new__(cls)
        c._combine(list(layers))
        return c

    def _combine(self, layers: list[RuleSet]) -> None:
        self.layers = layers
        self.groups: list[str] = []
        self.categories: dict[str, str] = {}
        self.types: dict[str, str] = {}
        self.exceptions: dict[str, tuple[str, ...]] = {}
        self.necessity: dict[str, Necessity] = {}
        self.merchant_necessity: dict[str, Necessity] = {}
        self.ended: dict[str, str] = {}
        self.income: dict[str, DeclaredIncome] = {}
        self.regular: set[str] = set()
        # From the bottom layer up: an upper layer's value replaces the one below; the defaults' group order (and
        # so the colours) stays, and groups only an upper layer has come after them. A category's `_hariç` adds up:
        # the user's own file can keep a shipped keyword off a word as well.
        for layer in reversed(layers):
            self.groups += [g for g in layer.groups if g not in self.groups]
            self.categories.update(layer.categories)
            self.types.update(layer.types)
            for category, words in layer.exceptions.items():
                self.exceptions[category] = (*self.exceptions.get(category, _NONE), *words)
            self.necessity.update(layer.necessity)
            self.merchant_necessity.update(layer.merchant_necessity)
            self.ended.update(layer.ended)
            self.income.update(layer.income)
            self.regular |= layer.regular
        for group in (FINANCE_GROUP, OTHER_GROUP):
            if group not in self.groups:
                self.groups.append(group)
        for category in (*KIND_CATEGORY.values(), FX_CATEGORY, *FEE_CATEGORIES.values()):
            self.categories.setdefault(category, FINANCE_GROUP)
        for category in (UNCATEGORIZED, OTHER_INCOME, TO_PEOPLE):
            self.categories.setdefault(category, OTHER_GROUP)
        self.types.setdefault(OTHER_INCOME, "gelir")
        self.types.setdefault(TO_PEOPLE, "kisi")
        # "Diğer" always sorts last so it can take the neutral color.
        self.groups = [g for g in self.groups if g != OTHER_GROUP] + [OTHER_GROUP]

    def match(self, description: str, weak: bool = True) -> Rule | None:
        f = fold(description)
        sq = f.replace(" ", "")
        for layer in self.layers:
            rule = layer.strong(f, sq, self.exceptions)
            if rule:
                return rule
        if weak:
            for layer in self.layers:
                rule = _earliest(layer.weak, f, sq, self.exceptions)
                if rule:
                    return rule
        return None

    def kind_for(self, category: str, amount: Decimal) -> TransactionKind:
        """The kind a transfer takes in category: the kind a category the program keeps for one stands for, else the
        category's `_tür` for the money's way (a purchase or a refund without one)."""
        kept = _CATEGORY_KIND.get(category)
        if kept is not None:
            return kept
        out_kind, in_kind = _KIND_BY_TYPE.get(self.types.get(category, ""), _KIND_BY_TYPE[""])
        return out_kind if amount > 0 else in_kind

    def counts_income(self, category: str) -> bool:
        """Whether money in, in category, is income: a category of `_tür` gelir or kişi, or one the program keeps for
        income ("Diğer Gelirler")."""
        return self.kind_for(category, Decimal(-1)) is TransactionKind.INCOME

    def resolve_kind(self, t: Transaction) -> bool:
        """Give a transfer candidate a kind and category when a rule names its party or purpose."""
        rule = self.match(f"{t.description} {t.counterparty}", weak=False)
        if not rule:
            return False
        t.kind = self.kind_for(rule.category, t.amount)
        t.category = rule.category
        t.merchant = rule.merchant or display_name(t.counterparty or t.description)
        _because(t, CategoryReason.TRANSFER_RULE, rule)
        return True

    def apply(self, txn: Transaction, account: Account | None) -> None:
        bank = account.bank if account else ""
        if txn.kind == TransactionKind.INTEREST_FEE:
            rule = self.match(txn.description, weak=False)
            txn.category = _fee_category(txn, account)
            txn.merchant = (
                rule.merchant if rule and rule.merchant else f"{bank} faiz & ücretleri" if bank else "Faiz & ücretler"
            )
            _because(txn, CategoryReason.FEE)
        elif txn.kind == TransactionKind.OWN_TRANSFER:
            f = fold(txn.description)
            txn.category = (
                FX_CATEGORY
                if any(p in f for p in ("DOVIZ", "DVZ", "ALTIN"))
                else KIND_CATEGORY[TransactionKind.OWN_TRANSFER]
            )
            txn.merchant = account.label if account else "Transfer"
            _because(txn, CategoryReason.OWN_TRANSFER)
        elif txn.category:
            pass  # decided while resolving transfers (rent, family, salary, ...), the reason with it
        elif txn.kind in KIND_CATEGORY:
            txn.category = KIND_CATEGORY[txn.kind]
            txn.merchant = _finance_merchant(txn, account, bank)
            _because(txn, CategoryReason.KIND)
        elif txn.kind == TransactionKind.INCOME:
            rule = self.match(f"{txn.description} {txn.counterparty}", weak=False)
            # Only a category that counts money in as income names an income: a shop's word in an employer's name
            # makes a salary no purchase.
            rule = rule if rule and self.counts_income(rule.category) else None
            txn.category = rule.category if rule else OTHER_INCOME
            txn.merchant = (rule.merchant if rule and rule.merchant else "") or display_name(
                txn.counterparty or txn.description
            )
            _because(txn, CategoryReason.RULE if rule else CategoryReason.INCOME, rule)
        elif txn.kind == TransactionKind.P2P_TRANSFER:
            txn.category, txn.merchant = TO_PEOPLE, display_name(txn.counterparty or txn.description)
            _because(txn, CategoryReason.PERSON)
        else:
            # Named merchants and keywords first, then the bank's own category
            # heading, and only then the weak keywords.
            rule = self.match(txn.description, weak=False)
            why = CategoryReason.RULE
            hint = "" if rule else self._bank_hint(txn.bank_category)
            if not rule and not hint:
                rule, why = self.match(txn.description), CategoryReason.WEAK_RULE
            if rule:
                txn.category = rule.category
                txn.merchant = rule.merchant or display_name(txn.description)
                if self.types.get(rule.category) == "yatirim":
                    txn.kind = TransactionKind.INVESTMENT  # e.g. a private pension paid by card
                _because(txn, why, rule)
            else:
                txn.category = hint or UNCATEGORIZED
                txn.merchant = display_name(txn.description)
                _because(txn, CategoryReason.BANK_CATEGORY if hint else CategoryReason.UNCATEGORIZED)
        txn.group = self.categories.get(txn.category, OTHER_GROUP)
        txn.necessity = self.necessity_for(txn)

    def name_by(self, txn: Transaction, name: str) -> None:
        """Give a row no rule named the category the rules give another name of its merchant: the seller a bill or a
        receipt names in full ("ÖRNEK ECZANESİ") where the bank prints a few characters ("IYZICO *ORNEK"). Only a
        category that counts the row as it is counted is taken; the row's kind, and so every total, stays."""
        if txn.category != UNCATEGORIZED:
            return
        rule = self.match(name)
        if rule is None or self.kind_for(rule.category, txn.amount) != txn.kind:
            return
        txn.category, txn.merchant = rule.category, rule.merchant or txn.merchant
        _because(txn, CategoryReason.INVOICE, rule)
        txn.group = self.categories.get(txn.category, OTHER_GROUP)
        txn.necessity = self.necessity_for(txn)

    def necessity_for(self, txn: Transaction) -> Necessity | None:
        """The necessity level the rules give a categorized row (None for rows that are no spending)."""
        if txn.kind == TransactionKind.INTEREST_FEE:
            return self.necessity.get(txn.category, Necessity.UNNECESSARY)
        if txn.kind not in (TransactionKind.PURCHASE, TransactionKind.REFUND, TransactionKind.P2P_TRANSFER):
            return None
        return self.merchant_necessity.get(fold(txn.merchant)) or self.necessity.get(txn.category, Necessity.UNKNOWN)

    def _bank_hint(self, bank_category: str) -> str:
        if not bank_category:
            return ""
        f = fold(bank_category)
        for layer in self.layers:
            for key, category in layer.bank_categories.items():
                if key in f:
                    return category
        return ""


def _because(txn: Transaction, why: CategoryReason, rule: Rule | None = None) -> None:
    """Note why the row got its category, and the rule that named it."""
    txn.reason = replace(txn.reason, category=why, rule=rule.pattern if rule else "", layer=rule.layer if rule else "")


# Garanti prints a transfer's fee with what the sender wrote on the transfer ("KESİNTİ VE EKLERİ-FAİZE YATIRMA").
_CHARGE = "KESINTI VE EKLERI"


def _fee_category(txn: Transaction, account: Account | None) -> str:
    """Split bank costs into what caused them: card interest, overdraft, loan, transfers, card fees."""
    before, charge, _ = fold(txn.description).partition(_CHARGE)
    f = before + charge  # the sender's words after it are none of the bank's
    kind = account.type if account else None
    card = kind in CARD_TYPES
    if card and any(
        p in f for p in ("YILLIK", "UYELIK", "AIDAT", "NAKIT AVANS UCRETI", "KART UCRETI", "ODEME UCRETI", "ATM")
    ):
        return FEE_CATEGORIES["card_fee"]
    # "BSMV H": İş Bankası prints the tax of a transfer's fee in a row of its own ("BSMV H1000000000001 8,44 TRY ÜZ.").
    transfer = ("UCRET", "EFT", "HAVALE", _CHARGE, "KAMBIYO", "KMV", "MASRAF", "KOMISYON", "BSMV H")
    if not card and kind != AccountType.LOAN and "FAIZ" not in f and any(p in f for p in transfer):
        return FEE_CATEGORIES["transfer_fee"]
    if kind == AccountType.LOAN:
        return FEE_CATEGORIES["loan_interest"]
    if not card:
        return FEE_CATEGORIES["overdraft_interest"]
    return FEE_CATEGORIES["card_interest"]


def _finance_merchant(txn: Transaction, account: Account | None, bank: str) -> str:
    if txn.kind == TransactionKind.LOAN_PRINCIPAL:
        return "QNB ihtiyaç kredisi" if account and account.type == AccountType.LOAN else f"{bank} taksitli nakit avans"
    if txn.kind == TransactionKind.CASH_ADVANCE:
        return f"{bank} nakit avans / çekim"
    if account:
        return account.label
    return "Transfer"


# --- merchant display names -------------------------------------------------

_NOISE = [
    re.compile(r"KAZANILAN(\s*MAX[İI]PUAN\s*:?\s*[\d.,]*)?", re.IGNORECASE),
    re.compile(r"-?\s*MAX[İI]PUAN\s*[İI]LAVE\s*:?\s*[\d.,]*", re.IGNORECASE),
    re.compile(r"İŞLEM\s*İPTALI", re.IGNORECASE),
    re.compile(r"^TAKSİTLENDİRME\s*/\s*", re.IGNORECASE),
    re.compile(r"\bFT:\s*\d+"),
    re.compile(r"\bFAT\.?\s*ÖDE\.?", re.IGNORECASE),
    re.compile(r"^\d{2}/\d{2}/\d{4}\s+"),
    re.compile(r"^\d{6,}\s*"),
]
_COUNTRIES = {
    "TR",
    "TU",
    "TUR",
    "IE",
    "DE",
    "NL",
    "US",
    "USA",
    "GB",
    "GBGB",
    "AZ",
    "CA",
    "LU",
    "SG",
    "FR",
    "UTUS",
    "CCAUS",
    "WAUS",
    "IRIR",
    "TRTR",
}
# Statements print the place of a purchase after the merchant's name: the Turkish provinces (and the centres
# printed instead of some), plus the cities online services bill from and a few nearby capitals. Aydın, Bingöl,
# Karaman and Tokat are left out: they are common surnames, and "MEHMET AYDIN" must stay a person's full name.
_CITIES = frozenset(
    {
        "ADANA",
        "ADAPAZARI",
        "ADIYAMAN",
        "AFYON",
        "AFYONKARAHISAR",
        "AGRI",
        "AKSARAY",
        "AMASYA",
        "ANKARA",
        "ANTAKYA",
        "ANTALYA",
        "ARDAHAN",
        "ARTVIN",
        "BALIKESIR",
        "BARTIN",
        "BATMAN",
        "BAYBURT",
        "BILECIK",
        "BITLIS",
        "BOLU",
        "BURDUR",
        "BURSA",
        "CANAKKALE",
        "CANKIRI",
        "CORUM",
        "DENIZLI",
        "DIYARBAKIR",
        "DUZCE",
        "EDIRNE",
        "ELAZIG",
        "ERZINCAN",
        "ERZURUM",
        "ESKISEHIR",
        "GAZIANTEP",
        "GIRESUN",
        "GUMUSHANE",
        "HAKKARI",
        "HATAY",
        "ICEL",
        "IGDIR",
        "ISPARTA",
        "ISTANBUL",
        "ISTANBU",
        "IZMIR",
        "IZMIT",
        "KAHRAMANMARAS",
        "KARABUK",
        "KARS",
        "KASTAMONU",
        "KAYSERI",
        "KILIS",
        "KIRIKKALE",
        "KIRKLARELI",
        "KIRSEHIR",
        "KOCAELI",
        "KONYA",
        "KUTAHYA",
        "MALATYA",
        "MANISA",
        "MARDIN",
        "MERSIN",
        "MUGLA",
        "MUS",
        "NEVSEHIR",
        "NIGDE",
        "ORDU",
        "OSMANIYE",
        "RIZE",
        "SAKARYA",
        "SAMSUN",
        "SANLIURFA",
        "SIIRT",
        "SINOP",
        "SIRNAK",
        "SIVAS",
        "TEKIRDAG",
        "TRABZON",
        "TUNCELI",
        "USAK",
        "VAN",
        "YALOVA",
        "YOZGAT",
        "ZONGULDAK",
        "AMSTERDAM",
        "ATHENS",
        "BAKU",
        "BELLEVUE",
        "BERLIN",
        "CORK",
        "CUPERTINO",
        "DUBLIN",
        "FRANCISCO",
        "LEFKOSA",
        "LONDON",
        "LUXEMBOURG",
        "NICOSIA",
        "PARIS",
        "REDMOND",
        "SEATTLE",
        "SINGAPORE",
        "SOFIA",
        "TBILISI",
    }
)
# A city glued to the merchant's name ("ANONISTANBUL") is cut off as well, longest name first; names shorter
# than five letters would cut real words ("KARAVAN").
_GLUED_CITIES = tuple(sorted((c for c in _CITIES if len(c) >= 5), key=len, reverse=True))


def clean_description(description: str) -> str:
    """Strip reward-point notes, reference numbers and the trailing city/country."""
    s = nfc(description)
    for rx in _NOISE:
        s = rx.sub(" ", s)
    tokens = s.split()
    while tokens:
        last = tokens[-1]
        f = fold(last)
        if f in _COUNTRIES or f in _CITIES:
            tokens.pop()
            continue
        city = next((c for c in _GLUED_CITIES if f.endswith(c) and len(f) > len(c)), None)
        if city and len(f) == len(last):
            tokens[-1] = last[: len(last) - len(city)]
            continue
        break
    return " ".join(tokens).strip(" -/*,")


def display_name(description: str) -> str:
    s = clean_description(description) or description.strip()
    letters = [c for c in s if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        return title_tr(s)
    return s
