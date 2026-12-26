// The names the screens give the service's answers. The shapes come from the API's OpenAPI document (schema.ts, made
// by `uv run iplikci dev api-tipleri`, ADR-0007). Codes travel in the data; their Turkish labels come from
// /api/labels. Times are ISO 8601 strings, sizes are bytes, amounts are minor units with their currency.

import type {
  AccountDetailOut,
  AccountForecastOut,
  AccountGroup,
  AccountOut,
  AccountRefOut,
  AccountsOut,
  AlertOut,
  AlertPreviewOut,
  AlertRuleModel,
  AlertRulesOut,
  AliasOut,
  AnnotationOut,
  AppliedOut,
  ArrivalOut,
  AskedOut,
  AssetOut,
  AvailableOut,
  AwaitedOut,
  BackupOut,
  BridgeOut,
  BrokerageOut,
  BudgetLineOut,
  BulkOut,
  EarlierOut,
  CalendarItemOut,
  CalendarOut,
  CardPageOut,
  CategoryLineOut,
  CategoryMoveOut,
  CategoryOut,
  CategoryRulesOut,
  Certainty,
  ChangedRowOut,
  Channel,
  ChannelStage,
  ChannelStateOut,
  ClosedIn,
  ClosedOut,
  ClosingOut,
  CommitmentIn,
  ConnectionOut,
  CorrectionIn,
  Counted,
  CoverageOut,
  CoverOut,
  CurrencyShareOut,
  CurvePointOut,
  DashboardOut,
  DeliveryStatus,
  DepositOut,
  DetailLevel,
  DocumentDetailOut,
  DocumentOut,
  DocumentPageOut,
  DocumentRowOut,
  DocumentViewOut,
  DeclaredIncomeOut,
  DeclaredOut,
  EndedIn,
  EndedOut,
  EvdsOut,
  EventInfoOut,
  EventKind,
  EventOut,
  ExportKind,
  ExportOut,
  ExportsQueuedOut,
  ExtensionFolderOut,
  ExtensionOut,
  FeedDetailOut,
  FeedItemOut,
  FeedOut,
  FeesOut,
  FindingOut,
  FlowEdgeOut,
  FlowKind,
  FlowMonthOut,
  FlowNodeOut,
  FlowOut,
  FlowsOut,
  FolderIn,
  ForecastOut,
  ForecastPart,
  FreshnessOut,
  FxConversionOut,
  FxCurrencyIncomeOut,
  FxCurrencyOut,
  FxIncomeOut,
  FxIncomeRowOut,
  FxOut,
  FxRateOut,
  FxSensitivityOut,
  FxSpreadOut,
  FxSpreadRowOut,
  GroupOut,
  HandMoveOut,
  HabitOut,
  HabitStatus,
  HoldingOut,
  HoldingsOut,
  ImapOut,
  InHandOut,
  InsightsOut,
  InstallmentOut,
  InvoiceOut,
  InvoicesOut,
  LabelsOut,
  LinkOut,
  LoanOut,
  MailCoverageOut,
  MailSettingsIn,
  MailSettingsOut,
  MemoriesOut,
  MemoryKind,
  MemoryOut,
  MerchantLineOut,
  MerchantNecessityIn,
  MerchantNecessityOut,
  MerchantRuleIn,
  MoneyOut,
  MonthEndAccountOut,
  MonthEndDetailOut,
  MonthEndListOut,
  MonthEndOut,
  MonthEndRegularOut,
  MonthEndShareOut,
  MonthEndTotalsOut,
  MonthRowOut,
  MonthStatus,
  MonthTableOut,
  MonthTotalsOut,
  MoveKind,
  NameIn,
  Necessity,
  NetWorthOut,
  IncomeCandidateOut,
  IncomeIn,
  MovesSummaryOut,
  NotEndedIn,
  NotIncomeIn,
  NotificationOut,
  NotificationsOut,
  NotificationsReadOut,
  NotifySettingsIn,
  NotifySettingsOut,
  NowBalanceOut,
  NowCardOut,
  NowOut,
  OpenMonthOut,
  OtherSendersOut,
  OutcomeOut,
  OutsideOut,
  OverdraftOut,
  PaceOut,
  PageLinesOut,
  PaidStatus,
  PairingOut,
  PaymentOut,
  Period,
  PeriodOut,
  PlanOut,
  PrintedOut,
  QuestionKind,
  QuestionOut,
  QuestionsOut,
  QueuedOut,
  RateDaysOut,
  RateSource,
  RatesOut,
  RatesQueuedOut,
  RealTrendOut,
  RefusedMailOut,
  RemovedOut,
  ReparsedOut,
  RestoringOut,
  RoundOut,
  RowOut,
  RuleChangeOut,
  SavingPart,
  SavingPartOut,
  SayingOut,
  SearchPartOut,
  SendersIn,
  SeriesOut,
  SeriesStatus,
  ServiceEndingOut,
  ServiceStateOut,
  SettingsOut,
  SetupOut,
  SetupStep,
  SetupStepOut,
  SourceRefOut,
  SpendingForecastLineOut,
  SpendingForecastOut,
  SpendingOut,
  StatementCheckOut,
  StatementOut,
  StepOut,
  SubscriptionsOut,
  SumsOut,
  SyncDeviceOut,
  SyncOut,
  SyncPlaceOut,
  SystemOut,
  TagOut,
  TelegramCheckOut,
  TelegramPairingOut,
  TelegramTokenOut,
  TilesOut,
  TlShortOut,
  TodoAction,
  TodoKind,
  TodoOut,
  TodosOut,
  TodoSummaryOut,
  TokenOut,
  Tone,
  TotalsOut,
  TransactionDetailOut,
  TransactionsOut,
  TransferStep,
  TrendOut,
  TurnOnIn,
  UntoldOut,
  UnusualKind,
  UnusualOut,
  UpdateOut,
  UpdateQueuedOut,
  UploadOut,
  ViewKind,
  ViewModel,
  WhereOut,
  WriteRulesIn,
} from "./schema";

export type SystemStatus = SystemOut;
export type { ExportKind }; // the report, the rows as CSV and as Excel, the month-end pages (F20)
export type ExportItem = ExportOut;
export type ExportsQueued = ExportsQueuedOut;
export type DocumentItem = DocumentOut;
export type DocumentPage = DocumentPageOut;
export type Labels = LabelsOut;
export type Pairing = PairingOut;
export type ExtensionInfo = ExtensionOut; // the extension the program carries and its folder (K20)
export type ExtensionFolder = ExtensionFolderOut;
export type Bridge = BridgeOut;
export type Uploaded = UploadOut;
export type Plan = PlanOut;
export type Applied = AppliedOut;
export type LoggedEvent = EventOut;
export type Queued = QueuedOut;
export type RefusedMail = RefusedMailOut;
export type MailCoverage = MailCoverageOut;
export type Coverage = CoverageOut;
export type AccountCover = CoverOut;
export type Money = MoneyOut;
export type { Certainty }; // how sure a row or a total is, and whether it counts (architecture §8)
export type Subscriptions = SubscriptionsOut;
export type Series = SeriesOut;
export type Payment = PaymentOut; // a row a series rests on
export type Installment = InstallmentOut;
export type { SeriesStatus };
export type Calendar = CalendarOut;
export type CalendarItem = CalendarItemOut;
export type Forecast = ForecastOut;
export type AccountForecast = AccountForecastOut;
// What the forecast leaves out but the user holds: foreign currency, gold, brokerage, with its TL value today.
export type ForecastHolding = OutsideOut;
export type Invoices = InvoicesOut;
export type InvoiceItem = InvoiceOut;
export type OtherSenders = OtherSendersOut;
export type McpConnection = ConnectionOut; // Claude's connection (K23): no secret in it
export type McpToken = TokenOut; // the API token, shown when the user asks
export type McpMasking = ConnectionOut["masking"];
export type Memories = MemoriesOut; // the notes Claude keeps across conversations (K30, ADR-0023)
export type Memory = MemoryOut;
export type { MemoryKind };

// The notifications (F13, ADR-0010). The codes keep the API's names; Pairing above is the browser extension's.
export type { Channel, ChannelStage, DeliveryStatus, DetailLevel, EventKind };
export type NotificationItem = NotificationOut;
export type Notifications = NotificationsOut;
export type NotificationsMarked = NotificationsReadOut;
export type NotifySettings = NotifySettingsOut;
export type NotifyPreferences = NotifySettingsIn;
export type ChannelState = ChannelStateOut;
export type AlertRule = AlertRuleModel;
export type AlertRules = AlertRulesOut;
export type AlertEvent = EventInfoOut;
export type AlertPreview = AlertPreviewOut;
export type TelegramBot = TelegramTokenOut;
export type TelegramPairing = TelegramPairingOut;
export type TelegramCheck = TelegramCheckOut;

// Where an item leads (app/links.py): lib/links.ts turns it into an address of the interface.
export type Destination = LinkOut;
export type AccountRef = AccountRefOut;
export type Row = RowOut;
export type Pace = PaceOut;

// The feed (F05): the event log a page at a time, and what stands now.
export type FeedPage = FeedOut;
export type FeedItem = FeedItemOut;
export type FeedDetail = FeedDetailOut;
export type Now = NowOut;
export type NowBalance = NowBalanceOut;
export type NowCard = NowCardOut;

// The accounts in their groups (F07).
export type Accounts = AccountsOut;
export type AccountItem = AccountOut;

// The Hesaplar screens (F07): the accounts in their groups, an account's page with what its type adds, the name the
// user gives one, and where the money went between them.
export type AccountGroupItem = GroupOut;
export type AccountPage = AccountDetailOut;
export type CurvePoint = CurvePointOut;
export type MonthTotals = MonthTotalsOut;
export type Fees = FeesOut;
export type CardPage = CardPageOut;
export type Statement = StatementOut;
export type Overdraft = OverdraftOut;
export type Deposit = DepositOut;
export type Holding = HoldingOut;
export type Brokerage = BrokerageOut;
export type Loan = LoanOut;
export type Alias = AliasOut;
export type Closing = ClosedIn;
export type Closed = ClosedOut;
export type Flows = FlowsOut;
export type FlowNode = FlowNodeOut;
export type FlowEdge = FlowEdgeOut;
export type { AccountGroup, FlowKind, PaidStatus };

// The Transactions screen (F04): the rows a filter keeps with their totals, one row with why it is what it is, the
// corrections, the kept views; and the category rules a correction may become.
export type TransactionPage = TransactionsOut;
export type Totals = TotalsOut;
export type TransactionDetail = TransactionDetailOut;
export type Annotation = AnnotationOut;
export type Correction = CorrectionIn;
export type SavedView = ViewModel;
export type TagCount = TagOut; // a tag the user gave rows, with how many carry it
export type OpenMonth = OpenMonthOut; // a month of the listed days that has not closed, with what it waits for
export type Awaited = AwaitedOut; // an account whose documents for some of those days are not in yet
export type SearchPart = SearchPartOut; // a part of a search of many (q="market, kira") with the rows it finds
export type Asked = AskedOut; // how a search was understood, and the search for the same words as written
export type MovesSummary = MovesSummaryOut; // what the rows the filters keep come to, by day, month and category
export type Sums = SumsOut; // what came, what went and what was put aside
export type Where = WhereOut; // what went on one category
export type { Period }; // a period the filters name: its days are reckoned from the service's today
export type BulkResult = BulkOut;
export type RowBefore = EarlierOut; // a row's own category or tags before a change, which take it back
export type CategoryRules = CategoryRulesOut;
export type Category = CategoryOut;
export type MerchantRule = MerchantRuleIn;
export type RuleChange = RuleChangeOut;
export type { Necessity, TransferStep }; // how the ledger resolved a transfer: whether its category decides its kind
// The payments the user ended (`_biten`): "İptal ettim" writes one, "Yeniden bekle" takes the user's own back.
export type EndedPayment = EndedOut;
export type EndedRule = EndedIn;
export type NotEndedRule = NotEndedIn;
// The income the user says comes every month (`_düzenli_gelir`): "Her ay gelir…" writes one, "Kaldır" takes it back.
export type DeclaredIncome = DeclaredIncomeOut;
export type Declared = DeclaredOut;
export type IncomeRule = IncomeIn;
export type NotIncomeRule = NotIncomeIn;
export type IncomeCandidate = IncomeCandidateOut; // a payer whose recent income makes no running series yet
// The edits the screens preview, then write: a merchant rule, an ended payment and its undoing, a monthly income and
// its undoing, and the Rules screen's commitment category, merchant's own necessity and whole file.
export type RuleEdit =
  | MerchantRule
  | EndedRule
  | NotEndedRule
  | IncomeRule
  | NotIncomeRule
  | CommitmentIn
  | MerchantNecessityIn
  | WriteRulesIn;

// A document as the viewer shows it, and where its rows are printed (F03).
export type DocumentDetail = DocumentDetailOut;
export type DocumentView = DocumentViewOut;
export type DocumentRow = DocumentRowOut;
export type DocumentCheck = StatementCheckOut;
export type Arrival = ArrivalOut;
export type SourceRef = SourceRefOut;
export type PageLines = PageLinesOut;
export type Printed = PrintedOut;
export type Reparsed = ReparsedOut;
export type Removed = RemovedOut;
export type { ViewKind };

// The Değerlendirme screen (F10): the spending the filters keep, card by card, and the interpretation no filter
// changes, each part with its window and numbers.
export type Spending = SpendingOut;
export type SpendingTiles = TilesOut;
export type SpendingPeriod = PeriodOut;
export type MonthTable = MonthTableOut;
export type MonthRow = MonthRowOut;
export type CategoryLine = CategoryLineOut;
export type MerchantLine = MerchantLineOut;
export type FlowMonth = FlowMonthOut;
export type SpendingForecast = SpendingForecastOut;
export type ForecastLine = SpendingForecastLineOut;
export type Insights = InsightsOut;
export type Finding = FindingOut;
export type InsightStep = StepOut;
export type BudgetLine = BudgetLineOut;
export type Habit = HabitOut;
export type MoneyFlow = FlowOut;
export type Trend = TrendOut;
export type Unusual = UnusualOut;
export type { ForecastPart, HabitStatus, Tone, UnusualKind };

// The dashboard (F06): every card with its plain-view sentence (`say`) and the screen it leads to (`link`), and İplikçi
// Nedim's lines on it, the one to show first.
export type Dashboard = DashboardOut;
export type NetWorth = NetWorthOut;
// Money that came into an account which no document tells yet: the totals take it off (the net worth's, Hesaplar's).
export type Untold = UntoldOut;
export type Saying = SayingOut;

// The thread (F23): the money in hand day by day from the last main income to a little past the next one, what comes in
// and goes out on the way, and the least that is left. The questions (F24): what waits for the user, each asked until
// it is answered.
export type InHand = InHandOut;
export type HandMove = HandMoveOut;
export type TlShort = TlShortOut; // the TL accounts run short, and what of the foreign currency would cover it
export type Questions = QuestionsOut;
export type Question = QuestionOut;
export type { Counted, MoveKind, QuestionKind };

// Döviz (F12, its Phase 6 part): the net worth in TL and the other units, every asset and debt, the currencies' shares
// and the rates the documents print.
export type Holdings = HoldingsOut;
export type Asset = AssetOut; // an asset or a debt, with its value and cost where known
export type CurrencyShare = CurrencyShareOut;
export type FxRates = FxOut;
export type CurrencyRates = FxCurrencyOut;
export type FxRate = FxRateOut;
// Phase 8: where a rate comes from (a row's own document, TCMB, ECB, or Frankfurter's copy of ECB's), what the banks'
// rates cost against TCMB's, the income that comes in a foreign currency and where the stored rates stand.
export type { RateSource };
export type FxSpread = FxSpreadOut;
export type FxSpreadRow = FxSpreadRowOut;
export type FxIncome = FxIncomeOut;
export type CurrencyIncome = FxCurrencyIncomeOut;
export type IncomeRow = FxIncomeRowOut;
export type Conversion = FxConversionOut;
export type Sensitivity = FxSensitivityOut;
export type RatesState = RatesOut;
export type RateDays = RateDaysOut;
export type RatesQueued = RatesQueuedOut;
// TÜFE from EVDS with the user's own key (F12's V1+ part): where it stands, and the spending trend at one month's
// prices that it makes possible on Değerlendirme.
export type EvdsState = EvdsOut;
// The program's own updates (ADR-0022, F21): the running version, the mode, the last check and what it found.
export type UpdateState = UpdateOut;
export type UpdateRelease = AvailableOut;
export type UpdateOutcome = OutcomeOut;
export type UpdateQueued = UpdateQueuedOut;
export type UpdateMode = UpdateOut["mode"];
export type RealTrend = RealTrendOut;
export type OpenAlert = AlertOut;
export type MonthClosing = ClosingOut;
// A part of a month's saving (BES, a fund, currency, gold, deposits, investment accounts) with its rows of the month.
export type { SavingPart };
export type SavingShare = SavingPartOut;
export type Freshness = FreshnessOut;
export type TodoSummary = TodoSummaryOut;

// The month-end closing (F11): the months with their statuses, and one month in full — each account's closing and what
// it waits for, the totals, where the money went, the regular payments and the rows receipts and notices show.
export type { MonthStatus };
export type MonthEndList = MonthEndListOut;
export type MonthEnd = MonthEndOut;
export type MonthEndDetail = MonthEndDetailOut;
export type MonthEndAccount = MonthEndAccountOut;
export type MonthEndTotals = MonthEndTotalsOut;
export type MonthEndShare = MonthEndShareOut;
export type MonthEndRegular = MonthEndRegularOut;

// The Rules screen (F15): a merchant weighed apart from its category, and what a change would move — the rows, from
// which category to which.
export type MerchantNecessity = MerchantNecessityOut;
export type CategoryMove = CategoryMoveOut;
export type ChangedRow = ChangedRowOut;

// The to-do list (F19): what keeps the data from being complete and right, each item with the steps that settle it.
// A kind or a step this version does not know yet is shown by its label from /api/labels.
export type { TodoAction, TodoKind };
export type Todos = TodosOut;
export type TodoItem = TodoOut;

// The setup wizard and the Settings screen (F17): where each step stands, and the settings with no secret in them,
// the e-mail address masked as the service gives it.
export type { SetupStep };
export type Setup = SetupOut;
export type SetupStepState = SetupStepOut;
export type Settings = SettingsOut;
export type MailSettings = MailSettingsOut;
export type MailChange = MailSettingsIn;
export type ImapSetUp = ImapOut;

// The service's own life (ADR-0017): its state, the answer of a step that ends it, the backups and one being put back.
export type ServiceState = ServiceStateOut;
export type ServiceEnding = ServiceEndingOut;
export type BackupItem = BackupOut;
export type Restoring = RestoringOut;

// The sync folder (ADR-0025, F22): whether it is on and where, the computers in it, which one sends Telegram's and
// e-mail's notifications, how the last round went; the places on this computer it can go, and what turning it on in
// one would do (begin a set of data there, or join the one another computer began).
export type SyncState = SyncOut;
export type SyncDevice = SyncDeviceOut;
export type SyncPlace = SyncPlaceOut;
export type SyncFolder = FolderIn; // a folder the user typed, to inspect
export type SyncTurnOn = TurnOnIn; // the folder, and this computer's name as the others show it
export type SyncName = NameIn;
export type SyncSenders = SendersIn; // the channels this computer sends from now on
export type SyncRound = RoundOut;
