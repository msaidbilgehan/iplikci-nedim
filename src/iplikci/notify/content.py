"""What a notification says, at each level of detail (ADR-0010): in full the event, the amount, the merchant or other
party and the account's last digits; in summary the event, the amount and what it is about in words that name no
merchant, person or account number (the event's `about`: a category, a bank), so that "a subscription" says which;
at the least only the kind of event, the rest being in the app. The texts are Turkish and are made from the event
alone (its kind, target and detail, as the feed writes them: architecture §13), so a notification says what was true
when it happened; an event an older version wrote has no `about`, and its summary says only the event and the
amount."""

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from ..domain.codes import DetailLevel, EventKind, PaymentKind
from ..domain.labels import EVENT_KIND, MONTHS, PAYMENT_KIND, format_amount

APP = "İplikçi Nedim"
IN_THE_APP = "ayrıntı uygulamada"
DIGEST_LINES = 20  # a digest names this many notifications; the rest it counts
# A regular payment's new price is one event (subscription.price_changed) whichever way it went; its title and its
# summary say which.
PRICE_ROSE, PRICE_FELL = "Düzenli ödeme zammı", "Düzenli ödeme ucuzladı"
# A backup.failed of the monthly rehearsal: the backup was made, but it cannot be put back whole. Until 1.3.1 a rehearsal
# also failed when the backup was whole and only a document read again came out differently ("problems": 0).
NOT_RESTORED = "Yedek geri yüklenemiyor"
NOT_RESTORED_TEXT = (
    "Son yedeğin geri yükleme denemesi geçmedi: yedekte bozuk ya da eksik dosya var. Yeni bir yedek alın; alınınca "
    "deneme yinelenir."
)
READ_DIFFERENTLY = "Belge baştan farklı okundu"

E = EventKind


@dataclass(frozen=True, slots=True)
class Message:
    title: str  # the kind of event: a desktop notification's title, an e-mail's subject
    body: str


def label(kind: str) -> str:
    try:
        return EVENT_KIND[EventKind(kind)]
    except ValueError:
        return kind


def title(kind: str, d: Mapping[str, Any]) -> str:
    """What a notification of an event is titled: the kind of event, for a regular payment's new price whether it
    rose or fell, and for a backup whether it was not made or cannot be put back."""
    if kind == E.SUBSCRIPTION_PRICE_CHANGED:
        rose = _rose(d)
        if rose is not None:
            return PRICE_ROSE if rose else PRICE_FELL
    if kind == E.BACKUP_FAILED and d.get("stage") == "rehearsal":
        return READ_DIFFERENTLY if d.get("problems") == 0 else NOT_RESTORED
    return label(kind)


def _rose(d: Mapping[str, Any]) -> bool | None:
    """Whether a price change's new price is above its old one; None when the detail does not carry both."""
    try:
        old, new = Decimal(str(d.get("old", ""))), Decimal(str(d.get("new", "")))
    except InvalidOperation:
        return None
    return new > old if old.is_finite() and new.is_finite() and new != old else None


def _tl(value: Any, currency: str = "TL") -> str:
    """An amount the event carries as text ("1234.56"), as the interface writes it: "1.234,56 TL"."""
    try:
        amount = Decimal(str(value))
    except InvalidOperation:
        return ""
    return f"{format_amount(amount)} {currency}" if amount.is_finite() else ""


def _day(value: Any) -> str:
    try:
        return f"{date.fromisoformat(str(value)):%d.%m.%Y}"
    except ValueError:
        return ""


def _month(value: str) -> str:
    """A month as the interface writes it: "2026-10" → "Ekim 2026"."""
    found = re.fullmatch(r"(\d{4})-(0[1-9]|1[0-2])", value)
    return f"{MONTHS[int(found[2]) - 1]} {found[1]}" if found else value


def _when(days: Any) -> str:
    if not isinstance(days, int) or isinstance(days, bool):
        return ""
    return {0: "bugün", 1: "yarın"}.get(days, f"{days} gün sonra")


def _digits(account: Any) -> str:
    """The account's last digits, as the interface marks them: "teb-1234" → "•1234"."""
    found = re.search(r"(\d{4})$", str(account))
    return f"•{found[1]}" if found else ""


def _payment(value: Any) -> str:
    try:
        return PAYMENT_KIND[PaymentKind(value)]
    except ValueError:
        return "Ödeme"


def _where(d: Mapping[str, Any]) -> str:
    """The account's last digits and the day, in brackets: " (•1234, 01.11.2026)"."""
    parts = [p for p in (_digits(d.get("account", "")), _day(d.get("date", ""))) if p]
    return f" ({', '.join(parts)})" if parts else ""


def _about(d: Mapping[str, Any]) -> str:
    """What the event is about, in brackets: " (İnternet & Telefon)", " (TEB)"; "" when the event does not say."""
    about = str(d.get("about", "")).strip()
    return f" ({about})" if about else ""


def _text(kind: EventKind, target: str, d: Mapping[str, Any], full: bool) -> str:
    # A row of a foreign-currency account no rate values stays in its currency, which the event names (§13).
    title, amount = str(d.get("title", "")), _tl(d.get("amount", ""), str(d.get("currency") or "TL"))
    if kind is E.PAYMENT_DUE_SOON:
        when, payment = _when(d.get("days")), _payment(d.get("payment"))
        if not full:
            return f"{payment}{_about(d)} {when}: {amount}."
        minimum = f" Asgari ödeme {_tl(d['minimum'])}." if d.get("minimum") else ""
        return f"{title} · {payment}: {when} ({_day(d.get('due'))}), {amount}.{minimum}"
    if kind is E.BALANCE_FORECAST_NEGATIVE:
        return forecast_negative(d, full)
    if kind is E.EXPECTED_PAYMENT_MISSING:
        if not full:
            return f"Beklenen bir ödeme görünmedi{_about(d)}: {amount}."
        return f"{title}: {_day(d.get('expected'))} günü beklenen {amount} ödeme görünmedi."
    if kind is E.INCOME_RECEIVED:
        return f"{title}: {amount} geldi{_where(d)}." if full else f"Gelir geldi{_about(d)}: {amount}."
    if kind is E.INCOME_LATE:
        if not full:
            return f"Beklenen bir gelir gecikti{_about(d)}: {amount}."
        return f"{title}: {_day(d.get('expected'))} günü beklenen {amount} henüz gelmedi."
    if kind is E.SUBSCRIPTION_PRICE_CHANGED:
        old, new = _tl(d.get("old", "")), _tl(d.get("new", ""))
        if not full:
            rose = _rose(d)
            if rose is None:
                return f"Bir düzenli ödemenin tutarı değişti{_about(d)}: {old} yerine {new}."
            return f"Bir düzenli ödeme {'zamlandı' if rose else 'ucuzladı'}{_about(d)}: {old} yerine {new}."
        return f"{title}: {_day(d.get('since'))} gününden beri {old} yerine {new} ödeniyor."
    if kind is E.SUBSCRIPTION_PAID_AFTER_CANCEL:
        if not full:
            return f"İptal ettiğiniz bir abonelikten ödeme alındı{_about(d)}: {amount}."
        return (
            f"{title}: kurallarınızda {_month(str(d.get('cancelled', '')))} sonunda bittiği yazıyor, ama "
            f"{_day(d.get('date'))} günü {amount} ödendi. Aboneliği kontrol edin."
        )
    if kind is E.TRANSACTION_LARGE:
        return f"{title}: {amount}{_where(d)}." if full else f"Büyük harcama{_about(d)}: {amount}."
    if kind is E.EVIDENCE_UNMATCHED:
        if not full:
            return f"Bir dekont ekstrede görünmüyor{_about(d)}: {amount}."
        return f"{title}: {amount} tutarındaki dekont kapsayan ekstrede görünmüyor{_where(d)}."
    return _plain(kind, target, d)


def forecast_negative(d: Mapping[str, Any], full: bool) -> str:
    """balance.forecast_negative's text, which the dashboard's alert says in full too: an account's or the TL
    accounts' total's first day below zero. The total's also says why it falls and what covers it (feed.news.
    negative_detail): an income that comes in another currency leaves the TL accounts falling though the money is
    there."""
    when, balance = _when(d.get("days")), _tl(d.get("balance", ""))
    if d.get("account"):
        if not full:
            return f"Öngörüye göre bakiye{_about(d)} {when} eksiye düşüyor: {balance}."
        return f"{d.get('title', '')}: öngörüye göre bakiye {_day(d.get('day'))} günü ({when}) {balance} olacak."
    if not full:
        return f"Öngörüye göre TL hesaplarınızın toplamı {when} eksiye düşüyor: {balance}.{_covered(d, full)}"
    first = f"{d.get('title', '')}: öngörüye göre {_day(d.get('day'))} günü ({when}) {balance} olacak."
    return first + _covered(d, full)


def _covered(d: Mapping[str, Any], full: bool) -> str:
    """Why the TL accounts' total falls and whether the foreign currency and investments cover it, with the income
    expected into them by then, in a sentence or two after the first; "" for an event stored before they were told."""
    besides = " vadeli hesap faizi dışında" if d.get("interest") else ""
    said = (
        f" Öngörü TL hesaplarınıza{besides} düzenli bir gelir beklemiyor." if d.get("income") is False and full else ""
    )
    try:
        lowest = Decimal(str(d["lowest"]))
        cover, coming = Decimal(str(d.get("cover", "0"))), Decimal(str(d.get("coming", "0")))
    except (KeyError, InvalidOperation):
        return said
    if cover <= 0 and coming <= 0:
        return said
    # The money in hand may run short before the lowest day, an income into a currency account coming after it: then
    # it does not cover the shortfall either. An event stored before v1.1.6 tells no such day.
    enough = cover + coming >= -lowest and not d.get("short")
    if not full:
        held = "Döviz ve yatırımlarınız" if cover > 0 else "Döviz hesaplarınıza gelecek gelir"
        if cover > 0 and coming > 0:
            held = "Döviz ve yatırımlarınız ile oraya gelecek gelir"
        return f" {held} bunu karşılıyor." if enough else f" {held} bunun hepsini karşılamıyor."
    parts = [f"döviz ve yatırımlarınız bugünkü değeriyle {_tl(cover)}"] if cover > 0 else []
    if coming > 0:
        parts.append(f"o güne kadar döviz hesaplarınıza bugünkü kurla {_tl(coming)} daha gelmesi bekleniyor")
    what = ", ".join(parts)
    if enough:
        until = _day(d.get("lowest_day"))
        return (
            f"{said} {until} gününe kadar en çok {_tl(-lowest)} eksik kalıyor; {what}: eksiye düşmeden önce bir "
            "kısmını TL'ye çevirmeniz yeter."
        )
    return f"{said} En çok {_tl(-lowest)} eksik kalıyor; {what}, hepsini karşılamıyor."


def _plain(kind: EventKind, target: str, d: Mapping[str, Any]) -> str:
    """The events that carry no amount: the same text at both levels."""
    month = _month(target)
    if kind is E.MONTH_ENDED:
        return f"{month} bitti; ay sonu sayfası hazır. Kartların son günleri sonraki ekstreleriyle eklenecek."
    if kind is E.MONTH_CLOSED:
        return f"{month} kapandı: bütün belgeleri geldi ve doğrulandı."
    if kind is E.MONTH_NEEDS_CHECK:
        return f"{month} kontrol gerektiriyor: belgeleri birbirini tutmuyor."
    if kind is E.BACKUP_FAILED:
        if d.get("stage") != "rehearsal":
            return "Yedek alınamadı; İplikçi Nedim yeniden deneyecek."
        if d.get("problems") == 0:
            return "Yedek sağlam. Denemede baştan okunan bir belge farklı okundu; kayıtlarınız değişmedi."
        return NOT_RESTORED_TEXT
    if kind is E.PARSER_FORMAT_ALARM and d.get("reread"):
        return (
            "Yedeğin aylık denemesinde baştan okunan bir belge ilk seferki gibi okunamadı. Yedek sağlam, kayıtlarınız "
            "değişmedi; okuyucunun düzeltilmesi gerekiyor."
        )
    return {
        E.PARSER_FORMAT_ALARM: "Bir belge tanındı ama okunamadı; bankanın biçimi değişmiş olabilir.",
        E.MAIL_AUTH_FAILED: "E-posta girişi reddedildi ve alım durdu; e-posta kurulumunu yenileyin.",
        E.MAIL_BRIDGE_ALARM: "Tarayıcı eklentisi Gmail'in sayfasını tanımadı ve durdu; eklentiyi güncelleyin.",
        E.MAIL_BRIDGE_SILENT: "Tarayıcı eklentisi bir gündür görünmedi; yeni e-postalar tarayıcı açılınca gelir.",
        E.SYNC_FAILED: (
            "Eşitleme saatlerdir çalışmıyor: veriler öteki bilgisayarlara ve eşitleme klasörüne gitmiyor. "
            "Nedeni Ayarlar'da, eşitlemenin yanında."
        ),
        E.DOCUMENT_RECEIVED: "Yeni bir belge geldi.",
        E.DOCUMENT_PROCESSED: "Bir belge okundu.",
        E.DOCUMENT_UNPROCESSED: "Bir belge tanınmadı; işlenmeden saklandı.",
        E.DOCUMENT_UNREADABLE: "Bir belge okunamadı; Belgeler ekranına bakın.",
        E.TRANSACTION_CREATED: f"Yeni bir işlem{_where(d)}.",
        E.TRANSACTION_CONFIRMED: "Geçici bir işlem ekstreyle kesinleşti.",
        E.INVOICE_MATCHED: "Bir fatura onu ödeyen banka satırıyla eşleşti.",
        E.INVOICE_PENDING: "Bir fatura ödenmesini bekliyor.",
        E.INVOICE_UNMATCHED: "Bir fatura hiçbir banka satırıyla eşleşmedi; yalnızca bilgi.",
        E.BRIDGE_PAIRED: "Tarayıcı eklentisi eşleşti.",
        E.BRIDGE_REVOKED: "Bir tarayıcı eklentisinin eşleşmesi iptal edildi.",
    }.get(kind, f"{label(kind)}.")


def render(kind: str, target: str, detail: Mapping[str, Any], level: DetailLevel) -> Message:
    """The notification of an event at a level of detail."""
    heading = title(kind, detail)
    if level is DetailLevel.MINIMAL:
        return Message(heading, f"{heading} — {IN_THE_APP}.")
    if not target and "count" in detail:  # one event for many: only their number
        return Message(heading, f"{heading}: {detail['count']} yeni kayıt; {IN_THE_APP}.")
    try:
        code = EventKind(kind)
    except ValueError:
        return Message(heading, f"{heading}.")
    return Message(heading, _text(code, target, detail, level is DetailLevel.FULL))


def digest(messages: Sequence[Message]) -> Message:
    """The notifications kept back by the quiet hours or the channel's rate, in one message."""
    shown = [f"• {m.body}" for m in messages[:DIGEST_LINES]]
    if len(messages) > DIGEST_LINES:
        shown.append(f"… ve {len(messages) - DIGEST_LINES} bildirim daha; {IN_THE_APP}.")
    return Message("Bildirim özeti", f"Bekleyen {len(messages)} bildirim:\n" + "\n".join(shown))
