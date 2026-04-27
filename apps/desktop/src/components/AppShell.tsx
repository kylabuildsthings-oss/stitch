import { useEffect, useMemo, useRef, useState } from "react";
import { STITCH_APP_NAME, STITCH_TAGLINE } from "@stitch/shared";
import {
  cloneSubscriptionFixtures,
  DEFAULT_SETTINGS,
  type PaymentRecord,
  type SubscriptionItem,
  type VoiceFaceSettings,
} from "../fixtures/subscriptions";

const STITCH_SIDEBAR_STORAGE_KEY = "stitch.subscriptions.sidebar.v1";
const DUE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const FACE_SCAN_DURATION_MS = 2000;

function readSidebarExpandedFromStorage(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(STITCH_SIDEBAR_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { expanded?: boolean };
    return parsed.expanded !== false;
  } catch {
    return true;
  }
}

function persistSidebarExpanded(expanded: boolean) {
  try {
    window.localStorage.setItem(STITCH_SIDEBAR_STORAGE_KEY, JSON.stringify({ expanded }));
  } catch {
    // ignore persistence failures
  }
}

export function AppShell() {
  const [view, setView] = useState<"upcoming" | "history" | "settings">("upcoming");
  const [leftRailExpanded, setLeftRailExpanded] = useState(readSidebarExpandedFromStorage);
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>(cloneSubscriptionFixtures);
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [settings, setSettings] = useState<VoiceFaceSettings>(DEFAULT_SETTINGS);
  const [statusText, setStatusText] = useState("Monitoring subscription renewals.");
  const [voiceListening, setVoiceListening] = useState(false);
  const [pendingApprovalId, setPendingApprovalId] = useState<string | null>(null);
  const [pingSubscriptionId, setPingSubscriptionId] = useState<string | null>(null);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [faceScanState, setFaceScanState] = useState<"idle" | "scanning" | "success">("idle");
  const [displayYear, setDisplayYear] = useState(2026);
  const [displayMonthIndex, setDisplayMonthIndex] = useState(4);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);

  const pendingApproval = useMemo(
    () => subscriptions.find((sub) => sub.id === pendingApprovalId) ?? null,
    [pendingApprovalId, subscriptions],
  );
  const pingSubscription = useMemo(
    () => subscriptions.find((sub) => sub.id === pingSubscriptionId) ?? null,
    [pingSubscriptionId, subscriptions],
  );

  useEffect(() => {
    setVoiceSupported("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  }, []);

  useEffect(() => {
    const checkDuePayments = () => {
      const now = Date.now();
      const dueSoon = subscriptions.find((sub) => {
        if (sub.status !== "pending") return false;
        const dueAt = new Date(`${sub.dueDateIso}T00:00:00`).getTime();
        return (dueAt - now) / (24 * 60 * 60 * 1000) <= 1;
      });
      if (!dueSoon) return;
      setPingSubscriptionId(dueSoon.id);
      setStatusText(`${dueSoon.name} is due soon.`);
      void showDesktopPing(dueSoon);
    };
    checkDuePayments();
    const timer = window.setInterval(checkDuePayments, DUE_CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [subscriptions]);

  useEffect(() => {
    if (!settings.voiceActivation || !pendingApproval || !voiceSupported) {
      setVoiceListening(false);
      return;
    }

    type SpeechCtor = new () => {
      continuous: boolean;
      lang: string;
      interimResults: boolean;
      onstart: (() => void) | null;
      onend: (() => void) | null;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
      start: () => void;
      stop: () => void;
    };
    const W = window as Window & {
      SpeechRecognition?: SpeechCtor;
      webkitSpeechRecognition?: SpeechCtor;
    };
    const Recognition = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Recognition) return;

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onstart = () => setVoiceListening(true);
    recognition.onend = () => setVoiceListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[event.results.length - 1]?.[0]?.transcript?.toLowerCase() ?? "";
      if (transcript.includes("approve")) {
        void startApproval(pendingApproval, "voice");
      }
    };
    recognition.start();
    return () => recognition.stop();
  }, [pendingApproval, settings.voiceActivation, voiceSupported]);

  useEffect(() => {
    if (!faceModalOpen || !pendingApproval) return;
    let mounted = true;
    const runScan = async () => {
      setFaceScanState("scanning");
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          streamRef.current = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      } catch {
        // camera access is optional in this MVP
      }
      window.setTimeout(() => {
        if (!mounted) return;
        setFaceScanState("success");
        completeApproval(pendingApproval, "manual");
      }, FACE_SCAN_DURATION_MS);
    };
    void runScan();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [faceModalOpen, pendingApproval]);

  async function showDesktopPing(subscription: SubscriptionItem) {
    if (typeof Notification === "undefined") return;
    if (Notification.permission === "granted") {
      new Notification(`${subscription.name} due soon`, {
        body: `$${subscription.amountUsd.toFixed(2)} due ${formatDate(subscription.dueDateIso)}.`,
      });
      return;
    }
    if (Notification.permission === "default") {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        new Notification(`${subscription.name} due soon`, {
          body: `$${subscription.amountUsd.toFixed(2)} due ${formatDate(subscription.dueDateIso)}.`,
        });
      }
    }
  }

  function runDueCheckNow() {
    const now = Date.now();
    const dueSoon = subscriptions.find((sub) => {
      if (sub.status !== "pending") return false;
      const dueAt = new Date(`${sub.dueDateIso}T00:00:00`).getTime();
      return (dueAt - now) / (24 * 60 * 60 * 1000) <= 1;
    });
    if (!dueSoon) {
      setStatusText("No charges due in the next 24 hours.");
      return;
    }
    setPingSubscriptionId(dueSoon.id);
    setStatusText(`Ping sent for ${dueSoon.name}.`);
  }

  async function startApproval(subscription: SubscriptionItem, source: "button" | "voice" | "auto") {
    if (subscription.status !== "pending") return;
    const threshold = settings.autoApproveUnderUsd;
    if (source !== "auto" && threshold != null && subscription.amountUsd < threshold) {
      completeApproval(subscription, "auto");
      return;
    }
    setPendingApprovalId(subscription.id);
    if (settings.faceMfa) {
      setFaceModalOpen(true);
      return;
    }
    completeApproval(subscription, source === "auto" ? "auto" : "manual");
  }

  function completeApproval(subscription: SubscriptionItem, method: "auto" | "manual") {
    setSubscriptions((prev) =>
      prev.map((item) => (item.id === subscription.id ? { ...item, status: "paid" } : item)),
    );
    setHistory((prev) => [
      {
        id: `payment-${Date.now()}`,
        subscriptionId: subscription.id,
        subscriptionName: subscription.name,
        amountUsd: subscription.amountUsd,
        approvedAtIso: new Date().toISOString(),
        method,
      },
      ...prev,
    ]);
    setPendingApprovalId(null);
    setPingSubscriptionId(null);
    setFaceModalOpen(false);
    setFaceScanState("idle");
    setStatusText(
      `${subscription.name} payment approved ${method === "auto" ? "automatically" : "with MFA"}.`,
    );
  }

  function toggleSetting<K extends keyof VoiceFaceSettings>(key: K, value: VoiceFaceSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div
      className={`flex min-h-screen min-w-0 flex-col overflow-x-hidden bg-stitch-surface lg:grid lg:h-[100dvh] lg:max-h-[100dvh] lg:min-h-0 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden lg:transition-[grid-template-columns] lg:duration-200 lg:ease-out ${
        leftRailExpanded
          ? "lg:grid-cols-[240px_minmax(0,1fr)_280px]"
          : "lg:grid-cols-[64px_minmax(0,1fr)_280px]"
      }`}
    >
      <LeftRail
        activeView={view}
        compact={!leftRailExpanded}
        onToggleCompact={() => {
          setLeftRailExpanded((prev) => {
            const next = !prev;
            persistSidebarExpanded(next);
            return next;
          });
        }}
        onCheckNow={runDueCheckNow}
        onSelectUpcoming={() => setView("upcoming")}
        onSelectHistory={() => setView("history")}
        onSelectSettings={() => setView("settings")}
      />
      <CenterPane
        view={view}
        subscriptions={subscriptions}
        history={history}
        settings={settings}
        statusText={statusText}
        voiceListening={voiceListening}
        pendingApproval={pendingApproval}
        onApprove={(subscription) => void startApproval(subscription, "button")}
        onApproveByVoice={() => {
          if (pendingApproval) {
            void startApproval(pendingApproval, "voice");
          }
        }}
        onToggleSetting={toggleSetting}
      />
      <RightRail
        subscriptions={subscriptions}
        displayYear={displayYear}
        displayMonthIndex={displayMonthIndex}
        onPrevMonth={() => {
          if (displayMonthIndex === 0) {
            setDisplayMonthIndex(11);
            setDisplayYear((prev) => prev - 1);
            return;
          }
          setDisplayMonthIndex((prev) => prev - 1);
        }}
        onNextMonth={() => {
          if (displayMonthIndex === 11) {
            setDisplayMonthIndex(0);
            setDisplayYear((prev) => prev + 1);
            return;
          }
          setDisplayMonthIndex((prev) => prev + 1);
        }}
      />
      {pingSubscription ? (
        <PaymentPingPopup
          subscription={pingSubscription}
          onApproveByVoice={() => void startApproval(pingSubscription, "voice")}
          onApprove={() => void startApproval(pingSubscription, "button")}
          onSnooze={() => {
            setPingSubscriptionId(null);
            setStatusText("Ping snoozed.");
          }}
        />
      ) : null}
      {faceModalOpen ? (
        <FaceAuthModal
          subscription={pendingApproval}
          scanState={faceScanState}
          onClose={() => {
            setFaceModalOpen(false);
            setFaceScanState("idle");
          }}
        />
      ) : null}
    </div>
  );
}

function LeftRail({
  activeView,
  compact,
  onToggleCompact,
  onCheckNow,
  onSelectUpcoming,
  onSelectHistory,
  onSelectSettings,
}: {
  activeView: "upcoming" | "history" | "settings";
  compact: boolean;
  onToggleCompact: () => void;
  onCheckNow: () => void;
  onSelectUpcoming: () => void;
  onSelectHistory: () => void;
  onSelectSettings: () => void;
}) {
  return (
    <aside
      className={`order-2 flex min-h-0 min-w-0 flex-col overscroll-y-contain border-stitch-neutral/60 border-t lg:order-none lg:h-full lg:max-h-full lg:min-w-0 lg:overflow-y-auto lg:border-t-0 lg:border-r lg:border-stitch-secondary/20 lg:bg-stitch-neutral/35 ${
        compact ? "lg:px-2 lg:pt-3 lg:pb-4" : "lg:p-4 lg:pt-5"
      } px-4 py-3`}
    >
      <div className="hidden lg:mb-2 lg:flex lg:justify-end">
        <button
          type="button"
          onClick={onToggleCompact}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/60 text-stitch-action ring-1 ring-stitch-secondary/30 transition hover:bg-white"
        >
          {compact ? <IconChevronRight /> : <IconChevronLeft />}
        </button>
      </div>
      <div className={`flex flex-col gap-1 ${compact ? "lg:items-center" : ""}`}>
        <p className={`font-display font-bold text-stitch-action ${compact ? "lg:text-sm" : "text-lg"}`}>
          {STITCH_APP_NAME}
        </p>
        <p className={`font-body text-[11px] uppercase tracking-[0.18em] text-stitch-secondary ${compact ? "lg:sr-only" : ""}`}>
          {STITCH_TAGLINE}
        </p>
      </div>
      <div className="pt-3 pb-4">
        <button
          type="button"
          onClick={onCheckNow}
          className="font-body w-full rounded-2xl bg-stitch-primary py-3 text-sm font-semibold text-white shadow-sm"
        >
          <span className={compact ? "lg:hidden" : ""}>Run due checks</span>
          <span className={compact ? "hidden lg:inline" : "hidden"}>+</span>
        </button>
      </div>
      <nav className="flex flex-col gap-1">
        <NavRow active={activeView === "upcoming"} compact={compact} icon={<IconOrbit />} label="Upcoming payments" onClick={onSelectUpcoming} />
        <NavRow active={activeView === "history"} compact={compact} icon={<IconClock />} label="History" onClick={onSelectHistory} />
        <NavRow active={activeView === "settings"} compact={compact} icon={<IconCompass />} label="Settings" onClick={onSelectSettings} />
      </nav>
    </aside>
  );
}

function NavRow({
  label,
  icon,
  active,
  compact,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  compact?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={active ? "flex items-center gap-3 rounded-2xl bg-stitch-neutral/90 py-2.5 px-2.5 font-body text-sm font-semibold text-stitch-action shadow-sm" : "flex items-center gap-3 rounded-2xl py-2.5 px-2.5 font-body text-sm font-medium text-stitch-secondary hover:bg-white/50"}
    >
      <span className="text-stitch-secondary [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      <span className={compact ? "lg:sr-only" : ""}>{label}</span>
    </button>
  );
}

function CenterPane({
  view,
  subscriptions,
  history,
  settings,
  statusText,
  voiceListening,
  pendingApproval,
  onApprove,
  onApproveByVoice,
  onToggleSetting,
}: {
  view: "upcoming" | "history" | "settings";
  subscriptions: SubscriptionItem[];
  history: PaymentRecord[];
  settings: VoiceFaceSettings;
  statusText: string;
  voiceListening: boolean;
  pendingApproval: SubscriptionItem | null;
  onApprove: (subscription: SubscriptionItem) => void;
  onApproveByVoice: () => void;
  onToggleSetting: <K extends keyof VoiceFaceSettings>(key: K, value: VoiceFaceSettings[K]) => void;
}) {
  return (
    <main className="order-1 flex min-h-0 min-w-0 w-full flex-1 flex-col lg:order-none lg:h-full">
      <header className="flex shrink-0 flex-col gap-2 border-stitch-neutral/40 border-b px-4 py-3 lg:px-5">
        <h1 className="font-display text-base font-semibold text-stitch-action">Subscription approvals dashboard</h1>
        <p className="font-body text-xs text-stitch-secondary">{statusText}</p>
      </header>
      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 lg:px-5">
        {view === "upcoming" ? <SubscriptionList subscriptions={subscriptions} onApprove={onApprove} /> : null}
        {view === "history" ? <PaymentHistory records={history} /> : null}
        {view === "settings" ? <SettingsPanel settings={settings} onToggleSetting={onToggleSetting} /> : null}
        <VoiceStatusIndicator active={settings.voiceActivation} listening={voiceListening} pendingLabel={pendingApproval?.name} onApproveByVoice={onApproveByVoice} />
      </div>
    </main>
  );
}

function SubscriptionList({ subscriptions, onApprove }: { subscriptions: SubscriptionItem[]; onApprove: (subscription: SubscriptionItem) => void }) {
  return (
    <section className="rounded-2xl bg-white/90 p-4 shadow-sm ring-1 ring-stitch-neutral/40">
      <p className="font-display text-base font-semibold text-stitch-action">Upcoming payments</p>
      <div className="mt-3 space-y-2">
        {subscriptions.map((sub) => (
          <article key={sub.id} className="flex items-center justify-between gap-3 rounded-xl bg-stitch-neutral/20 p-3">
            <div>
              <p className="font-body text-sm font-semibold text-stitch-action">{categoryIcon(sub.category)} {sub.name}</p>
              <p className="font-body text-xs text-stitch-secondary">${sub.amountUsd.toFixed(2)} due {formatDate(sub.dueDateIso)}</p>
            </div>
            {sub.status === "paid" ? <span className="rounded-full bg-stitch-primary/20 px-3 py-1 font-body text-xs font-semibold text-stitch-action">Paid</span> : <button type="button" onClick={() => onApprove(sub)} className="rounded-full bg-stitch-action px-3 py-1.5 font-body text-xs font-semibold text-white">Approve</button>}
          </article>
        ))}
      </div>
    </section>
  );
}

function PaymentHistory({ records }: { records: PaymentRecord[] }) {
  const monthlyTotal = records.reduce((sum, item) => sum + item.amountUsd, 0);
  return (
    <section className="rounded-2xl bg-white/90 p-4 shadow-sm ring-1 ring-stitch-neutral/40">
      <div className="flex items-center justify-between">
        <p className="font-display text-base font-semibold text-stitch-action">Payment history</p>
        <span className="font-body text-xs font-semibold text-stitch-secondary">Total ${monthlyTotal.toFixed(2)}</span>
      </div>
      {records.length === 0 ? <p className="mt-3 font-body text-sm text-stitch-secondary">No payments approved yet.</p> : (
        <ul className="mt-3 space-y-2">
          {records.map((record) => (
            <li key={record.id} className="rounded-xl bg-stitch-neutral/20 p-3">
              <p className="font-body text-sm font-semibold text-stitch-action">{record.subscriptionName} · ${record.amountUsd.toFixed(2)}</p>
              <p className="font-body text-xs text-stitch-secondary">{formatDateTime(record.approvedAtIso)} · {record.method}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SettingsPanel({
  settings,
  onToggleSetting,
}: {
  settings: VoiceFaceSettings;
  onToggleSetting: <K extends keyof VoiceFaceSettings>(key: K, value: VoiceFaceSettings[K]) => void;
}) {
  return (
    <section className="rounded-2xl bg-white/90 p-4 shadow-sm ring-1 ring-stitch-neutral/40">
      <p className="font-display text-base font-semibold text-stitch-action">Settings</p>
      <div className="mt-3 space-y-3">
        <ToggleRow label="Voice activation" checked={settings.voiceActivation} onToggle={(next) => onToggleSetting("voiceActivation", next)} />
        <ToggleRow label="Face MFA" checked={settings.faceMfa} onToggle={(next) => onToggleSetting("faceMfa", next)} />
        <div className="rounded-xl bg-stitch-neutral/20 p-3">
          <label className="font-body text-xs font-semibold text-stitch-secondary">
            Auto-approve under
            <select
              value={settings.autoApproveUnderUsd == null ? "off" : String(settings.autoApproveUnderUsd)}
              onChange={(event) => onToggleSetting("autoApproveUnderUsd", event.target.value === "off" ? null : Number(event.target.value))}
              className="mt-2 w-full rounded-lg border border-stitch-secondary/40 bg-white px-2 py-1.5 font-body text-sm text-stitch-action"
            >
              <option value="5">$5</option>
              <option value="10">$10</option>
              <option value="20">$20</option>
              <option value="off">Off</option>
            </select>
          </label>
        </div>
      </div>
    </section>
  );
}

function ToggleRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: (next: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-stitch-neutral/20 p-3">
      <p className="font-body text-sm font-medium text-stitch-action">{label}</p>
      <button type="button" onClick={() => onToggle(!checked)} className={checked ? "rounded-full bg-stitch-action px-3 py-1 font-body text-xs font-semibold text-white" : "rounded-full bg-white px-3 py-1 font-body text-xs font-semibold text-stitch-action ring-1 ring-stitch-secondary/45"}>
        {checked ? "ON" : "OFF"}
      </button>
    </div>
  );
}

function VoiceStatusIndicator({
  active,
  listening,
  pendingLabel,
  onApproveByVoice,
}: {
  active: boolean;
  listening: boolean;
  pendingLabel?: string;
  onApproveByVoice: () => void;
}) {
  return (
    <section className="rounded-2xl bg-white/90 p-4 shadow-sm ring-1 ring-stitch-neutral/40">
      <p className="font-display text-base font-semibold text-stitch-action">Voice status</p>
      <p className="mt-2 font-body text-sm text-stitch-secondary">{active ? (listening ? "Microphone listening for 'approve'." : "Voice is enabled.") : "Voice disabled."}</p>
      <p className="mt-1 font-body text-xs text-stitch-secondary">{pendingLabel ? `Say "approve" to confirm ${pendingLabel}.` : "No pending approval request."}</p>
      {pendingLabel ? <button type="button" onClick={onApproveByVoice} className="mt-3 rounded-full bg-stitch-primary px-3 py-1.5 font-body text-xs font-semibold text-white">Simulate "approve"</button> : null}
    </section>
  );
}

function PaymentPingPopup({
  subscription,
  onApproveByVoice,
  onApprove,
  onSnooze,
}: {
  subscription: SubscriptionItem;
  onApproveByVoice: () => void;
  onApprove: () => void;
  onSnooze: () => void;
}) {
  return (
    <div className="fixed right-4 bottom-4 z-40 w-[min(92vw,26rem)] rounded-2xl border border-stitch-secondary/30 bg-white p-4 shadow-xl">
      <p className="font-display text-sm font-semibold text-stitch-action">New ping: {subscription.name} due soon</p>
      <p className="mt-1 font-body text-xs text-stitch-secondary">${subscription.amountUsd.toFixed(2)} due {formatDate(subscription.dueDateIso)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onApproveByVoice} className="rounded-full bg-stitch-tertiary px-3 py-1.5 font-body text-xs font-semibold text-stitch-action">Approve by voice</button>
        <button type="button" onClick={onApprove} className="rounded-full bg-stitch-action px-3 py-1.5 font-body text-xs font-semibold text-white">Approve</button>
        <button type="button" onClick={onSnooze} className="rounded-full bg-white px-3 py-1.5 font-body text-xs font-semibold text-stitch-action ring-1 ring-stitch-secondary/45">Snooze</button>
      </div>
    </div>
  );
}

function FaceAuthModal({
  subscription,
  scanState,
  onClose,
}: {
  subscription: SubscriptionItem | null;
  scanState: "idle" | "scanning" | "success";
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stitch-action/35 p-4">
      <div className="w-[min(95vw,26rem)] rounded-2xl bg-white p-5 shadow-xl">
        <p className="font-display text-base font-semibold text-stitch-action">Face verification</p>
        <p className="mt-1 font-body text-sm text-stitch-secondary">{subscription ? `Confirming ${subscription.name} payment` : "Confirming payment"}</p>
        <div className="mt-4 rounded-xl bg-stitch-neutral/30 p-6 text-center">
          <p className="font-body text-sm text-stitch-action">{scanState === "success" ? "Face verified. Payment approved." : "Scanning face..."}</p>
          <p className="mt-1 font-body text-xs text-stitch-secondary">Simulated 2-second scan for demo.</p>
        </div>
        {scanState === "success" ? <button type="button" onClick={onClose} className="mt-4 w-full rounded-xl bg-stitch-action px-3 py-2 font-body text-sm font-semibold text-white">Done</button> : <p className="mt-4 text-center font-body text-xs text-stitch-secondary">Please hold still...</p>}
      </div>
    </div>
  );
}

function RightRail({
  subscriptions,
  displayYear,
  displayMonthIndex,
  onPrevMonth,
  onNextMonth,
}: {
  subscriptions: SubscriptionItem[];
  displayYear: number;
  displayMonthIndex: number;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}) {
  const month = getMonthLabel(displayYear, displayMonthIndex);
  const calendarCells = buildCalendarGrid(displayYear, displayMonthIndex);
  const dueDates = new Set(subscriptions.map((item) => item.dueDateIso));
  return (
    <aside className="order-3 flex min-h-0 min-w-0 w-full flex-col overflow-x-hidden border-stitch-neutral/60 border-t lg:h-full lg:max-h-full lg:border-t-0 lg:border-l lg:border-stitch-secondary/20 lg:bg-stitch-neutral/30 lg:p-4 lg:pt-5">
      <p className="font-display px-4 pt-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-stitch-action lg:px-0 lg:pt-0">Calendar</p>
      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 lg:px-0">
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stitch-neutral/40">
          <div className="mt-1 flex items-center justify-between gap-2">
            <button type="button" onClick={onPrevMonth} className="h-7 w-7 rounded-full bg-stitch-neutral/30 text-sm font-semibold text-stitch-action">{"<"}</button>
            <p className="font-display text-sm font-semibold text-stitch-action">{month.label}</p>
            <button type="button" onClick={onNextMonth} className="h-7 w-7 rounded-full bg-stitch-neutral/30 text-sm font-semibold text-stitch-action">{">"}</button>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {["M", "T", "W", "T", "F", "S", "S"].map((day) => (
              <span key={day} className="text-center font-body text-[10px] font-semibold text-stitch-secondary/90">{day}</span>
            ))}
            {calendarCells.map((cell, index) => (
              <span key={`${cell.iso ?? "empty"}-${index}`} className={cell.iso == null ? "h-7" : `flex h-7 items-center justify-center rounded-md text-xs font-body ${dueDates.has(cell.iso) ? "bg-stitch-primary/85 font-semibold text-white" : "bg-stitch-neutral/30 text-stitch-action"}`}>
                {cell.day ?? ""}
              </span>
            ))}
          </div>
          <p className="mt-2 font-body text-xs text-stitch-secondary">Highlighted dates have payments due.</p>
        </div>
      </div>
    </aside>
  );
}

function getMonthLabel(year: number, monthIndex: number) {
  const source = new Date(year, monthIndex, 1);
  return { year, monthIndex, label: source.toLocaleString(undefined, { month: "long", year: "numeric" }) };
}

function buildCalendarGrid(year: number, monthIndex: number) {
  const first = new Date(year, monthIndex, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<{ day?: number; iso?: string }> = [];
  for (let i = 0; i < lead; i += 1) cells.push({});
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push({ day, iso });
  }
  return cells;
}

function formatDate(iso: string) {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function categoryIcon(category: SubscriptionItem["category"]) {
  switch (category) {
    case "streaming":
      return "📺";
    case "music":
      return "🎵";
    case "fitness":
      return "🏋️";
    case "shopping":
      return "📦";
    default:
      return "💳";
  }
}

function IconOrbit() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="12" cy="12" r="3" strokeWidth="1.75" />
      <path d="M12 5a7 7 0 0 1 6.5 4.4M5.5 14.6A7 7 0 0 1 12 19M5.5 9.4A7 7 0 0 1 12 5" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function IconClock() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="12" cy="12" r="9" strokeWidth="1.75" />
      <path d="M12 8v4l2.5 1.5" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function IconCompass() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="12" cy="12" r="9" strokeWidth="1.75" />
      <path d="m10.5 10.5 5.2-2.7-2.7 5.2-2.5 2.5z" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevronLeft() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <path d="M14 6l-6 6 6 6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevronRight() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <path d="M10 6l6 6-6 6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
