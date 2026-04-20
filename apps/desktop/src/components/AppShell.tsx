import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { Message, MessageBlock, TripContext } from "@stitch/shared";
import {
  mapCalendarAddResultToBlocks,
  mapExpenseTrackerSelectionToBlocks,
  mapItineraryUpdateToBlocks,
  mapPaymentPendingResultToBlocks,
  mapPaymentSuccessResultToBlocks,
  mapRestaurantReservationPendingToBlocks,
  mapRestaurantReservationSuccessToBlocks,
  STITCH_APP_NAME,
  STITCH_TAGLINE,
} from "@stitch/shared";
import {
  loadChicagoMay2024Demo,
  loadChicagoToolReplayDemo,
  type ScriptedDemo,
} from "../fixtures/chicagoMay2024";
import { EmptyBookingChat } from "./EmptyBookingChat";
import { ItineraryModal } from "./ItineraryModal";
import { SavedTrips } from "./SavedTrips";
import { TripSwitcher } from "./TripSwitcher";
import { useSession } from "../hooks/useSession";
import { useTrips } from "../hooks/useTrips";
import { MessageBlockRenderer } from "../renderer/MessageBlockRenderer";
import type { MessageBlockAction } from "../renderer/message-block-stubs";

const STITCH_SIDEBAR_STORAGE_KEY = "stitch.sidebar.v1";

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
    /* ignore quota / private mode */
  }
}

/**
 * Responsive shell:
 * - >= lg (1024px): CSS grid — left rail | chat | context (fixed side column widths, fluid center).
 * - < lg: single column with flex `order` — chat first, then left nav, then context — so the main task stays above the fold while all three regions remain reachable by scrolling (no hidden drawers).
 */
export function AppShell() {
  const {
    demo,
    setDemo,
    displayMessages,
    setDisplayMessages,
    saveStatus,
    setSaveStatus,
    stubAgentEnabled,
    setStubAgentEnabled,
    leftNavView,
    setLeftNavView,
    itineraryOpen,
    setItineraryOpen,
    savedTripsOpen,
    setSavedTripsOpen,
    canLoadDemo,
  } = useSession();
  const {
    persistenceAvailable,
    saveCurrentSession,
    reloadSavedSession,
    trips,
    activeTripId,
    activeTrip,
    createTrip,
    switchTrip,
    renameTrip,
    deleteTrip,
    upsertTripFromSession,
  } = useTrips();

  const [leftRailExpanded, setLeftRailExpanded] = useState(readSidebarExpandedFromStorage);
  const [headerBookingsVisible, setHeaderBookingsVisible] = useState(false);
  const [composerDraft, setComposerDraft] = useState("");

  function handleToggleLeftRail() {
    setLeftRailExpanded((prev) => {
      const next = !prev;
      persistSidebarExpanded(next);
      return next;
    });
  }

  useEffect(() => {
    if (!demo) return;
    upsertTripFromSession(demo, displayMessages);
  }, [demo, displayMessages, upsertTripFromSession]);

  useEffect(() => {
    if (!demo || stubAgentEnabled) return;
    setDemo((prev) => {
      if (!prev) return prev;
      if (messageListSignature(prev.messages) === messageListSignature(displayMessages)) {
        return prev;
      }
      return { ...prev, messages: displayMessages };
    });
  }, [demo, displayMessages, stubAgentEnabled, setDemo]);

  useEffect(() => {
    if (displayMessages.length > 0) {
      setComposerDraft("");
    }
  }, [displayMessages.length]);

  useEffect(() => {
    if (!demo) {
      setComposerDraft("");
    }
  }, [demo]);

  function handleLoadDemo() {
    const loaded = stubAgentEnabled
      ? loadChicagoToolReplayDemo()
      : loadChicagoMay2024Demo();
    setDemo(loaded);
    setLeftNavView("current");
    setComposerDraft("");
    if (!stubAgentEnabled) {
      setDisplayMessages(loaded.messages);
    }
    upsertTripFromSession(loaded, loaded.messages, { setActive: true });
  }

  function handleSwitchTrip(tripId: string) {
    const selected = switchTrip(tripId);
    if (!selected) return;
    setDemo({
      session: selected.session,
      messages: selected.messages,
    });
    setDisplayMessages(selected.messages);
    setLeftNavView("current");
    setComposerDraft("");
    setSaveStatus(`Loaded booking "${selected.name}".`);
  }

  function handleCreateTrip() {
    const created = createTrip();
    setDemo({
      session: created.session,
      messages: created.messages,
    });
    setDisplayMessages(created.messages);
    setLeftNavView("current");
    setComposerDraft("");
    setSaveStatus(`Created booking "${created.name}".`);
  }

  function handleNewChat() {
    if (!demo) {
      setSaveStatus("Load or create a booking first.");
      return;
    }
    const cleared: ScriptedDemo = {
      session: {
        ...demo.session,
        tripContext: {
          ...demo.session.tripContext,
          tags: [],
        },
      },
      messages: [],
    };
    setDemo(cleared);
    setDisplayMessages([]);
    upsertTripFromSession(cleared, [], { setActive: true });
    setLeftNavView("current");
    setComposerDraft("");
    setSaveStatus(`Started a new chat for "${demo.session.title}".`);
  }

  function handleRenameTrip(tripId: string, name: string) {
    renameTrip(tripId, name);
    if (activeTripId === tripId && demo) {
      setDemo({
        ...demo,
        session: {
          ...demo.session,
          title: name,
        },
      });
    }
    setSaveStatus(`Renamed booking to "${name}".`);
  }

  function handleDeleteTrip(tripId: string) {
    deleteTrip(tripId);
    const fallback =
      trips.find((trip) => trip.id !== tripId) ?? null;
    if (fallback) {
      setDemo({
        session: fallback.session,
        messages: fallback.messages,
      });
      setDisplayMessages(fallback.messages);
      setComposerDraft("");
      setSaveStatus(`Deleted booking. Switched to "${fallback.name}".`);
    } else {
      setDemo(null);
      setDisplayMessages([]);
      setComposerDraft("");
      setSaveStatus("Deleted booking.");
    }
  }

  function handleLoadTripFromPanel(tripId: string) {
    handleSwitchTrip(tripId);
    setSavedTripsOpen(false);
  }

  async function handleSaveDemoSession() {
    try {
      const status = await saveCurrentSession(demo, displayMessages);
      if (status) {
        setSaveStatus(status);
      }
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : "Unable to save session.");
    }
  }

  async function handleReloadSavedSession() {
    try {
      const currentSessionId = demo?.session.id;
      const { loaded, status } = await reloadSavedSession(currentSessionId);
      if (loaded) {
        setDemo(loaded);
        setDisplayMessages(loaded.messages);
        setComposerDraft("");
        upsertTripFromSession(loaded, loaded.messages, { setActive: true });
      }
      if (status) {
        setSaveStatus(status);
      }
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : "Unable to reload saved session.");
    }
  }

  function handleComposerSend(text: string) {
    const trimmed = text.trim();
    if (!demo || leftNavView !== "current") return;
    if (displayMessages.length > 0) return;
    if (!trimmed) return;

    const now = new Date().toISOString();
    const sessionId = demo.session.id;

    setDisplayMessages((prev) => [
      ...prev,
      {
        id: `msg-composer-user-${now}`,
        sessionId,
        role: "user",
        createdAt: now,
        content: [{ type: "text", text: trimmed }],
      },
      {
        id: `msg-composer-assistant-${now}`,
        sessionId,
        role: "assistant",
        createdAt: now,
        content: mockComposerAssistantReplyBlocks(),
      },
    ]);
    setComposerDraft("");
  }

  function appendInteractiveActionMessages(action: MessageBlockAction) {
    if (!demo) return;
    if (action.type === "book_flight") {
      void runMockPaymentFlow({
        demoSessionId: demo.session.id,
        userText: `Book ${action.payload.airline} at ${action.payload.departTime}.`,
        provider: `${action.payload.airline} flight`,
        totalCents: Math.round(action.payload.priceUsd * 100),
        routeLabel: "SFO -> ORD",
        departedAtLabel: `May 10, 2026 · ${action.payload.departTime}`,
        confirmationCode: `UA1842-${mockCode(5)}`,
      });
      return;
    }

    if (action.type === "book_hotel") {
      const total = Math.round(action.payload.pricePerNightUsd * 3 * 100);
      void runMockPaymentFlow({
        demoSessionId: demo.session.id,
        userText: `Book ${action.payload.name}.`,
        provider: action.payload.name,
        totalCents: total,
        routeLabel: "Chicago, IL",
        departedAtLabel: "May 10-13, 2026",
        confirmationCode: `HOTEL-${mockCode(4)}`,
        itinerarySummary: `${action.payload.name} added to your itinerary for May 10-13.`,
        itineraryDates: ["2026-05-10", "2026-05-13"],
      });
      updateTripContextTags([`Hotel: ${action.payload.name}`]);
      return;
    }

    if (action.type === "reserve_restaurant") {
      void runMockPaymentFlow({
        demoSessionId: demo.session.id,
        userText: `Reserve ${action.payload.name}.`,
        provider: action.payload.name,
        totalCents: 0,
        routeLabel: `${action.payload.cuisine} · party of ${action.payload.partySize ?? 2}`,
        departedAtLabel: action.payload.reservationTimeLabel ?? "May 10, 2026 · 7:30 PM",
        confirmationCode: `RSV-${mockCode(4)}`,
        itinerarySummary: `${action.payload.name} reservation added to your itinerary.`,
        itineraryDates: ["2026-05-10"],
        receiptFlow: "restaurant_reservation",
      });
      updateTripContextTags([`Dinner: ${action.payload.name}`]);
      return;
    }

    handleOptionSelection(action, demo.session.id, demo.session.tripContext.destinationLabel);
  }

  async function runMockPaymentFlow(input: {
    demoSessionId: string;
    userText: string;
    provider: string;
    totalCents: number;
    routeLabel: string;
    departedAtLabel: string;
    confirmationCode: string;
    itinerarySummary?: string;
    itineraryDates?: string[];
    receiptFlow?: "payment" | "restaurant_reservation";
  }) {
    // Mapper-first boundary: AppShell orchestrates timing/state; shared mappers build all assistant blocks.
    const receiptFlow = input.receiptFlow ?? "payment";
    const requestedAt = new Date().toISOString();
    const pendingBlocks =
      receiptFlow === "restaurant_reservation"
        ? mapRestaurantReservationPendingToBlocks({
            provider: input.provider,
            summaryLine: input.routeLabel,
            slotLabel: input.departedAtLabel,
          })
        : mapPaymentPendingResultToBlocks({
            provider: input.provider,
            totalCents: input.totalCents,
            currency: "USD",
          });

    setDisplayMessages((prev) => [
      ...prev,
      {
        id: `msg-action-user-${requestedAt}`,
        sessionId: input.demoSessionId,
        role: "user",
        createdAt: requestedAt,
        content: [{ type: "text", text: input.userText }],
      },
      {
        id: `msg-action-pending-${requestedAt}`,
        sessionId: input.demoSessionId,
        role: "assistant",
        createdAt: requestedAt,
        content: pendingBlocks,
      },
    ]);

    await waitMs(1200 + Math.floor(Math.random() * 800));

    const paymentBlocks =
      receiptFlow === "restaurant_reservation"
        ? mapRestaurantReservationSuccessToBlocks({
            provider: input.provider,
            confirmationCode: input.confirmationCode,
            routeLabel: input.routeLabel,
            reservationSlotLabel: input.departedAtLabel,
            totalCents: 0,
            currency: "USD",
          })
        : mapPaymentSuccessResultToBlocks({
            tool: "payment_success",
            provider: input.provider,
            confirmationCode: input.confirmationCode,
            routeLabel: input.routeLabel,
            departedAtLabel: input.departedAtLabel,
            totalCents: input.totalCents,
            currency: "USD",
            cardLast4: "4242",
          });

    const confirmedAt = new Date().toISOString();
    const itineraryBlocks = input.itinerarySummary
      ? mapItineraryUpdateToBlocks({
          summary: input.itinerarySummary,
          affectedDateIso: input.itineraryDates,
        })
      : [];

    setDisplayMessages((prev) => [
      ...prev,
      {
        id: `msg-action-confirmed-${confirmedAt}`,
        sessionId: input.demoSessionId,
        role: "assistant",
        createdAt: confirmedAt,
        content: [...paymentBlocks, ...itineraryBlocks],
      },
    ]);
  }

  function handleOptionSelection(
    action: Extract<MessageBlockAction, { type: "select_option" }>,
    sessionId: string,
    destinationLabel: string,
  ) {
    const now = new Date().toISOString();
    const isCalendarPrompt = /calendar/i.test(action.prompt);
    const assistantContent = isCalendarPrompt && action.payload.id === "yes"
      ? mapCalendarAddResultToBlocks({
          tool: "calendar_add",
          success: true,
          title: `Trip to ${destinationLabel}`,
          startIso: "2026-05-10",
          endIso: "2026-05-13",
        })
      : isCalendarPrompt && action.payload.id === "later"
        ? [{ type: "text", text: "No problem, I will remind you to sync your calendar later." } as MessageBlock]
        : mapExpenseTrackerSelectionToBlocks({ selectionId: action.payload.id });

    setDisplayMessages((prev) => [
      ...prev,
      {
        id: `msg-option-user-${now}`,
        sessionId,
        role: "user",
        createdAt: now,
        content: [{ type: "text", text: action.payload.label }],
      },
      {
        id: `msg-option-assistant-${now}`,
        sessionId,
        role: "assistant",
        createdAt: now,
        content: assistantContent,
      },
    ]);
  }

  function updateTripContextTags(newTags: string[]) {
    setDemo((prev: ScriptedDemo | null) => {
      if (!prev) return prev;
      const deduped = Array.from(new Set([...prev.session.tripContext.tags, ...newTags]));
      return {
        ...prev,
        session: {
          ...prev.session,
          tripContext: {
            ...prev.session.tripContext,
            tags: deduped,
          },
        },
      };
    });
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
        activeView={leftNavView}
        compact={!leftRailExpanded}
        onToggleCompact={handleToggleLeftRail}
        onNewChat={handleNewChat}
        onSelectCurrentSession={() => setLeftNavView("current")}
        onSelectHistory={() => setLeftNavView("history")}
        onSavedTrips={() => setSavedTripsOpen(true)}
      />
      <CenterPane
        demo={demo}
        messages={displayMessages}
        trips={trips.map((trip) => ({
          id: trip.id,
          name: trip.name,
          dateRangeLabel: `${trip.dateRange.start} to ${trip.dateRange.end}`,
        }))}
        activeTripId={activeTripId}
        onSwitchTrip={handleSwitchTrip}
        onCreateTrip={handleCreateTrip}
        onRenameTrip={handleRenameTrip}
        onDeleteTrip={handleDeleteTrip}
        leftNavView={leftNavView}
        onMessageAction={appendInteractiveActionMessages}
        onOpenCurrentSession={() => setLeftNavView("current")}
        onComingSoon={(label) => setSaveStatus(`${label}: Coming soon`)}
        canLoadDemo={canLoadDemo}
        onLoadDemo={handleLoadDemo}
        persistenceAvailable={persistenceAvailable}
        onSaveDemoSession={handleSaveDemoSession}
        onReloadSavedSession={handleReloadSavedSession}
        saveStatus={saveStatus}
        stubAgentEnabled={stubAgentEnabled}
        onToggleStubAgent={() => setStubAgentEnabled((value) => !value)}
        headerBookingsVisible={headerBookingsVisible}
        onDismissHeaderBookings={() => setHeaderBookingsVisible(false)}
        onShowHeaderBookings={() => setHeaderBookingsVisible(true)}
        composerDraft={composerDraft}
        setComposerDraft={setComposerDraft}
        onComposerSend={handleComposerSend}
      />
      <RightRail
        tripContext={activeTrip?.session.tripContext ?? demo?.session.tripContext}
        onOpenItinerary={() => setItineraryOpen(true)}
      />
      {itineraryOpen ? (
        <ItineraryModal
          tripContext={activeTrip?.session.tripContext ?? demo?.session.tripContext}
          messages={displayMessages}
          onClose={() => setItineraryOpen(false)}
        />
      ) : null}
      <SavedTrips
        open={savedTripsOpen}
        trips={trips.map((trip) => ({
          id: trip.id,
          name: trip.name,
          dateRangeLabel: `${trip.dateRange.start} to ${trip.dateRange.end}`,
        }))}
        activeTripId={activeTripId}
        onClose={() => setSavedTripsOpen(false)}
        onCreateTrip={() => {
          handleCreateTrip();
          setSavedTripsOpen(false);
        }}
        onLoadTrip={handleLoadTripFromPanel}
        onRenameTrip={(tripId) => {
          const current = trips.find((trip) => trip.id === tripId);
          const next = window.prompt("Rename booking", current?.name ?? "")?.trim();
          if (next) {
            handleRenameTrip(tripId, next);
          }
        }}
        onDeleteTrip={handleDeleteTrip}
      />
    </div>
  );
}

function LeftRail({
  activeView,
  compact,
  onToggleCompact,
  onNewChat,
  onSelectCurrentSession,
  onSelectHistory,
  onSavedTrips,
}: {
  activeView: "current" | "history";
  compact: boolean;
  onToggleCompact: () => void;
  onNewChat: () => void;
  onSelectCurrentSession: () => void;
  onSelectHistory: () => void;
  onSavedTrips: () => void;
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
          title={compact ? "Expand sidebar" : "Collapse sidebar"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/60 text-stitch-action ring-1 ring-stitch-secondary/30 transition hover:bg-white"
        >
          {compact ? <IconChevronRight /> : <IconChevronLeft />}
        </button>
      </div>

      <div
        className={`flex flex-col gap-1 lg:min-w-0 ${compact ? "lg:items-center" : ""} px-0 py-0 lg:px-0 lg:py-0`}
      >
        <p
          className={`font-display font-bold text-stitch-action ${compact ? "lg:text-center lg:text-sm" : "text-lg"}`}
        >
          {STITCH_APP_NAME}
        </p>
        <p
          className={`font-body text-[11px] font-medium uppercase tracking-[0.18em] text-stitch-secondary ${
            compact ? "lg:sr-only" : ""
          }`}
        >
          {STITCH_TAGLINE}
        </p>
      </div>

      <div className={`px-0 pb-3 lg:pb-4 ${compact ? "lg:px-0" : "lg:px-0"} pt-3 lg:pt-0`}>
        <button
          type="button"
          onClick={onNewChat}
          title="+ New chat"
          aria-label="+ New chat"
          className={`font-body w-full rounded-2xl bg-stitch-primary py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 ${
            compact ? "lg:px-0 lg:py-2.5" : ""
          }`}
        >
          <span className={compact ? "lg:hidden" : ""}>+ New chat</span>
          <span className={compact ? "hidden lg:inline" : "hidden"} aria-hidden>
            +
          </span>
        </button>
      </div>

      <nav className={`flex flex-col gap-1 pb-4 lg:min-w-0 ${compact ? "lg:px-0" : ""} px-0`}>
        <NavRow
          active={activeView === "current"}
          compact={compact}
          icon={<IconOrbit />}
          label="Current session"
          title="Current session"
          onClick={onSelectCurrentSession}
        />
        <NavRow
          active={activeView === "history"}
          compact={compact}
          icon={<IconClock />}
          label="History"
          title="History"
          onClick={onSelectHistory}
        />
        <NavRow
          compact={compact}
          icon={<IconCompass />}
          label="Saved Bookings"
          title="Saved Bookings"
          onClick={onSavedTrips}
        />
      </nav>

      <div className="mt-auto border-stitch-neutral/50 border-t px-0 py-3 lg:px-0 lg:py-4">
        <div
          className={`flex items-center gap-3 rounded-2xl bg-white/80 p-2.5 shadow-sm ring-1 ring-stitch-neutral/35 ${
            compact ? "lg:justify-center lg:p-2" : ""
          }`}
        >
          <div
            className="h-10 w-10 shrink-0 rounded-full bg-stitch-tertiary/80 ring-2 ring-white"
            aria-hidden
          />
          <div className={`min-w-0 ${compact ? "lg:sr-only" : ""}`}>
            <p className="truncate font-body text-sm font-semibold text-stitch-action">Alex Rivera</p>
          </div>
        </div>
        <p
          className={`font-body mt-2 text-center text-[11px] text-stitch-secondary lg:text-left ${
            compact ? "lg:sr-only" : ""
          }`}
        >
          Stitch status: ready
        </p>
      </div>
    </aside>
  );
}

function NavRow({
  label,
  icon,
  active,
  compact,
  onClick,
  title,
}: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  compact?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const tip = title ?? label;
  return (
    <button
      type="button"
      onClick={onClick}
      title={tip}
      className={
        active
          ? `flex items-center gap-3 rounded-2xl bg-stitch-neutral/90 py-2.5 pr-3 pl-2.5 text-left font-body text-sm font-semibold text-stitch-action shadow-sm ${
              compact ? "lg:justify-center lg:gap-0 lg:px-2 lg:py-2" : ""
            }`
          : `flex items-center gap-3 rounded-2xl py-2.5 pr-3 pl-2.5 text-left font-body text-sm font-medium text-stitch-secondary transition hover:bg-white/50 ${
              compact ? "lg:justify-center lg:gap-0 lg:px-2 lg:py-2" : ""
            }`
      }
    >
      <span className="text-stitch-secondary [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      <span className={compact ? "lg:sr-only" : ""}>{label}</span>
    </button>
  );
}

function CenterPane({
  demo,
  messages,
  trips,
  activeTripId,
  onSwitchTrip,
  onCreateTrip,
  onRenameTrip,
  onDeleteTrip,
  leftNavView,
  canLoadDemo,
  onMessageAction,
  onOpenCurrentSession,
  onComingSoon,
  onLoadDemo,
  persistenceAvailable,
  onSaveDemoSession,
  onReloadSavedSession,
  saveStatus,
  stubAgentEnabled,
  onToggleStubAgent,
  headerBookingsVisible,
  onDismissHeaderBookings,
  onShowHeaderBookings,
  composerDraft,
  setComposerDraft,
  onComposerSend,
}: {
  demo: ScriptedDemo | null;
  messages: Message[];
  trips: Array<{ id: string; name: string; dateRangeLabel: string }>;
  activeTripId: string | null;
  onSwitchTrip: (tripId: string) => void;
  onCreateTrip: () => void;
  onRenameTrip: (tripId: string, name: string) => void;
  onDeleteTrip: (tripId: string) => void;
  leftNavView: "current" | "history";
  onMessageAction: (action: MessageBlockAction) => void;
  onOpenCurrentSession: () => void;
  onComingSoon: (label: string) => void;
  canLoadDemo: boolean;
  onLoadDemo: () => void;
  persistenceAvailable: boolean;
  onSaveDemoSession: () => Promise<void>;
  onReloadSavedSession: () => Promise<void>;
  saveStatus: string;
  stubAgentEnabled: boolean;
  onToggleStubAgent: () => void;
  headerBookingsVisible: boolean;
  onDismissHeaderBookings: () => void;
  onShowHeaderBookings: () => void;
  composerDraft: string;
  setComposerDraft: Dispatch<SetStateAction<string>>;
  onComposerSend: (text: string) => void;
}) {
  const composerEditable = Boolean(
    demo && leftNavView === "current" && messages.length === 0,
  );

  return (
    <main className="order-1 flex min-h-0 min-w-0 w-full flex-1 flex-col lg:order-none lg:h-full lg:max-h-full lg:min-h-0">
      <header className="flex shrink-0 flex-col gap-3 border-stitch-neutral/40 border-b px-4 py-3 lg:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="font-display truncate text-base font-semibold text-stitch-action">
            Stitch booking: {demo?.session.tripContext.destinationLabel ?? "No demo loaded"}
          </h1>
          <span className="shrink-0 rounded-full bg-stitch-tertiary/50 px-2.5 py-0.5 font-body text-xs font-semibold uppercase tracking-wide text-stitch-action">
            {demo ? "Planning" : "Demo ready"}
          </span>
        </div>
        {canLoadDemo ? (
          <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-stretch sm:gap-0">
            {trips.length > 0 ? (
              <>
                <section
                  aria-label="Trip switcher"
                  className="flex min-w-0 w-full flex-col gap-2 sm:w-auto sm:max-w-md sm:shrink-0"
                >
                  <div className="flex flex-wrap items-start gap-2">
                    {headerBookingsVisible ? (
                      <TripSwitcher
                        trips={trips}
                        activeTripId={activeTripId}
                        onSwitchTrip={onSwitchTrip}
                        onCreateTrip={onCreateTrip}
                        onRenameTrip={onRenameTrip}
                        onDeleteTrip={onDeleteTrip}
                        onDismiss={onDismissHeaderBookings}
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={onShowHeaderBookings}
                          aria-label="Show trip switcher — switch or manage trips in the header"
                          title="Show trip switcher"
                          className="rounded-full bg-white px-3 py-1.5 font-body text-xs font-semibold text-stitch-action ring-1 ring-stitch-secondary/50 transition hover:bg-stitch-neutral/35"
                        >
                          Trips
                        </button>
                        <button
                          type="button"
                          onClick={onCreateTrip}
                          aria-label="Create a new booking"
                          title="Create a new booking"
                          className="rounded-full bg-stitch-primary px-3 py-1.5 font-body text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
                        >
                          + New booking
                        </button>
                      </>
                    )}
                  </div>
                </section>
                <div
                  className="hidden w-px shrink-0 self-stretch bg-stitch-secondary/35 sm:mx-3 sm:block"
                  aria-hidden
                />
              </>
            ) : null}
            <section
              className={`flex min-w-0 w-full flex-1 flex-col gap-2 ${
                trips.length > 0
                  ? "border-stitch-secondary/25 border-t pt-3 sm:border-t-0 sm:pt-0"
                  : ""
              }`}
            >
              <p className="font-body text-[10px] font-semibold tracking-[0.16em] text-stitch-secondary uppercase">
                Demo
              </p>
              {!persistenceAvailable ? (
                <p className="font-body text-[11px] leading-snug text-stitch-secondary sm:text-right">
                  Session <strong className="font-semibold text-stitch-action">Save</strong> /{" "}
                  <strong className="font-semibold text-stitch-action">Reload</strong> use the Stitch
                  desktop app (Tauri). They are unavailable in this browser build — trips in this tab
                  are unchanged.
                </p>
              ) : null}
              <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={onToggleStubAgent}
                  aria-pressed={stubAgentEnabled}
                  title={
                    stubAgentEnabled
                      ? "Replay is on: Load demo runs scripted tool steps in chat (mock data only, not a live model)."
                      : "Replay is off: Load demo drops in the static fixture transcript instead of stepping through tools."
                  }
                  aria-label={
                    stubAgentEnabled
                      ? "Demo tool replay on — toggle to use static transcript"
                      : "Demo tool replay off — toggle to replay scripted tool steps"
                  }
                  className={
                    stubAgentEnabled
                      ? "rounded-full bg-stitch-action px-3 py-1.5 font-body text-xs font-semibold text-white transition hover:opacity-90"
                      : "rounded-full bg-white px-3 py-1.5 font-body text-xs font-semibold text-stitch-action ring-1 ring-stitch-secondary/50 transition hover:bg-stitch-neutral/35"
                  }
                >
                  Replay · {stubAgentEnabled ? "on" : "off"}
                </button>
                <button
                  type="button"
                  onClick={onLoadDemo}
                  title="Load the Chicago May demo fixture into the current booking."
                  className="rounded-full bg-stitch-action px-3 py-1.5 font-body text-xs font-semibold text-white transition hover:opacity-90"
                >
                  Load demo
                </button>
                {persistenceAvailable ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void onSaveDemoSession()}
                      disabled={!demo}
                      title={
                        demo
                          ? "Save this session and messages to the app via Tauri (not browser storage)."
                          : "Load a demo first."
                      }
                      className="rounded-full bg-stitch-primary px-3 py-1.5 font-body text-xs font-semibold text-white transition enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Save session
                    </button>
                    <button
                      type="button"
                      onClick={() => void onReloadSavedSession()}
                      title="Load the most recently saved session from the app (Tauri)."
                      className="rounded-full bg-white px-3 py-1.5 font-body text-xs font-semibold text-stitch-action ring-1 ring-stitch-secondary/50 transition hover:bg-stitch-neutral/35"
                    >
                      Reload saved
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled
                      title="Unavailable: requires the Stitch desktop app (Tauri save_session)."
                      aria-disabled="true"
                      className="rounded-full bg-stitch-primary px-3 py-1.5 font-body text-xs font-semibold text-white opacity-45 cursor-not-allowed"
                    >
                      Save session
                    </button>
                    <button
                      type="button"
                      disabled
                      title="Unavailable: requires the Stitch desktop app (Tauri load_session)."
                      aria-disabled="true"
                      className="rounded-full bg-white px-3 py-1.5 font-body text-xs font-semibold text-stitch-action ring-1 ring-stitch-secondary/40 opacity-45 cursor-not-allowed"
                    >
                      Reload saved
                    </button>
                  </>
                )}
              </div>
            </section>
          </div>
        ) : null}
      </header>
      {saveStatus ? (
        <p className="border-stitch-neutral/40 border-b px-4 py-2 font-body text-xs text-stitch-secondary lg:px-5">
          {saveStatus}
        </p>
      ) : null}

      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-4 py-4 lg:px-5">
        {leftNavView === "history" ? (
          <HistoryPanel
            messages={messages}
            onOpenCurrentSession={onOpenCurrentSession}
          />
        ) : demo ? (
          messages.length === 0 ? (
            <EmptyBookingChat onChipSelect={setComposerDraft} />
          ) : (
            <DemoThread messages={messages} onAction={onMessageAction} />
          )
        ) : (
          <EmptyDemoState canLoadDemo={canLoadDemo} onLoadDemo={onLoadDemo} />
        )}
      </div>

      <div className="shrink-0 border-stitch-neutral/40 border-t bg-white/50 px-4 py-3 lg:px-5">
        <div className="flex min-w-0 items-center gap-2 rounded-full bg-white py-1.5 pr-1.5 pl-4 shadow-md ring-1 ring-stitch-neutral/50">
          <input
            type="text"
            readOnly={!composerEditable}
            value={composerDraft}
            onChange={(event) => {
              if (composerEditable) {
                setComposerDraft(event.target.value);
              }
            }}
            onKeyDown={(event) => {
              if (!composerEditable || event.key !== "Enter") return;
              event.preventDefault();
              onComposerSend(composerDraft);
            }}
            placeholder={
              composerEditable ? "Tell Stitch what to book…" : "Tell Stitch what you need…"
            }
            className="font-body min-w-0 flex-1 border-0 bg-transparent text-sm text-stitch-action outline-none placeholder:text-stitch-secondary/70 read-only:cursor-default"
          />
          <button
            type="button"
            onClick={() => {
              if (composerEditable) {
                onComposerSend(composerDraft);
              } else {
                onComingSoon("Send message");
              }
            }}
            title={composerEditable ? "Send" : "Coming soon"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stitch-action text-white"
            aria-label="Send"
          >
            <IconArrowUp />
          </button>
        </div>
        <div className="mt-2 flex justify-center gap-4">
          <button
            type="button"
            onClick={() => onComingSoon("Attach")}
            title="Coming soon"
            className="font-body text-xs font-medium text-stitch-secondary underline-offset-2 transition hover:text-stitch-action hover:underline"
          >
            Attach
          </button>
          <button
            type="button"
            onClick={() => onComingSoon("Voice")}
            title="Coming soon"
            className="font-body text-xs font-medium text-stitch-secondary underline-offset-2 transition hover:text-stitch-action hover:underline"
          >
            Voice
          </button>
        </div>
      </div>
    </main>
  );
}

function HistoryPanel({
  messages,
  onOpenCurrentSession,
}: {
  messages: Message[];
  onOpenCurrentSession: () => void;
}) {
  const entries = messages.slice(-8).map((message) => ({
    id: message.id,
    role: message.role,
    time: formatShortTime(message.createdAt),
    preview: summarizeMessage(message),
  }));
  return (
    <div className="rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-stitch-neutral/40">
      <div className="mb-3 flex items-center justify-between">
        <p className="font-display text-base font-semibold text-stitch-action">Session history</p>
        <button
          type="button"
          onClick={onOpenCurrentSession}
          className="rounded-full bg-stitch-action px-3 py-1 font-body text-xs font-semibold text-white"
        >
          Open current session
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="font-body text-sm text-stitch-secondary">No history yet. Load a demo session first.</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-stitch-neutral/45">
              <p className="font-body text-[11px] font-semibold uppercase tracking-wide text-stitch-secondary">
                {entry.role} · {entry.time}
              </p>
              <p className="mt-1 font-body text-sm text-stitch-action">{entry.preview}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptyDemoState({
  canLoadDemo,
  onLoadDemo,
}: {
  canLoadDemo: boolean;
  onLoadDemo: () => void;
}) {
  return (
    <div className="rounded-2xl bg-white/70 p-6 text-center shadow-sm ring-1 ring-stitch-neutral/40">
      <p className="font-display text-lg font-semibold text-stitch-action">
        Stitch demo is ready
      </p>
      <p className="mt-2 font-body text-sm text-stitch-secondary">
        Load the Chicago May 10-13, 2026 fixture to preview scripted chat blocks.
      </p>
      {canLoadDemo ? (
        <button
          type="button"
          onClick={onLoadDemo}
          className="mt-4 rounded-full bg-stitch-primary px-4 py-2 font-body text-sm font-semibold text-white"
        >
          Load demo session
        </button>
      ) : (
        <p className="mt-3 font-body text-xs text-stitch-secondary">
          Demo loading is enabled in development only.
        </p>
      )}
    </div>
  );
}

function DemoThread({
  messages,
  onAction,
}: {
  messages: Message[];
  onAction: (action: MessageBlockAction) => void;
}) {
  return (
    <div className="space-y-6">
      <p className="font-body text-center text-xs font-medium uppercase tracking-wider text-stitch-secondary">
        May 01, 2026
      </p>
      {messages.map((m) => (
        <DemoMessageRow key={m.id} message={m} onAction={onAction} />
      ))}
    </div>
  );
}

function DemoMessageRow({
  message,
  onAction,
}: {
  message: Message;
  onAction: (action: MessageBlockAction) => void;
}) {
  const time = formatShortTime(message.createdAt);
  if (message.role === "system") {
    return (
      <div className="flex justify-center">
        <div className="max-w-lg rounded-2xl bg-stitch-neutral/50 px-4 py-2 text-center">
          {message.content.map((block, i) => (
            <MessageBlockRenderer key={i} block={block} onAction={onAction} />
          ))}
          <p className="font-body mt-1 text-[10px] text-stitch-secondary/80">{time}</p>
        </div>
      </div>
    );
  }
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[min(100%,85%)] space-y-1">
          <div className="rounded-2xl rounded-br-md bg-stitch-primary/90 px-4 py-3 shadow-sm">
            {message.content.map((block, i) => (
              <UserBlock key={i} block={block} onAction={onAction} />
            ))}
          </div>
          <p className="pr-1 text-right font-body text-[11px] text-stitch-secondary/80">{time}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[min(100%,40rem)] space-y-1">
        <div className="space-y-2 rounded-2xl rounded-bl-md bg-white/90 p-2 shadow-sm ring-1 ring-stitch-neutral/40">
          {message.content.map((block, i) => (
            <MessageBlockRenderer key={i} block={block} onAction={onAction} />
          ))}
        </div>
        <p className="pl-1 font-body text-[11px] text-stitch-secondary/80">{time}</p>
      </div>
    </div>
  );
}

function UserBlock({
  block,
  onAction,
}: {
  block: MessageBlock;
  onAction: (action: MessageBlockAction) => void;
}) {
  if (block.type === "text") {
    return <p className="font-body text-sm text-white">{block.text}</p>;
  }
  return <MessageBlockRenderer block={block} onAction={onAction} />;
}

function formatShortTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function waitMs(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function mockCode(length: number) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let value = "";
  for (let i = 0; i < length; i += 1) {
    value += chars[Math.floor(Math.random() * chars.length)];
  }
  return value;
}

function mockComposerAssistantReplyBlocks(): MessageBlock[] {
  return [
    { type: "tool_status", text: "Mock assistant", phase: "success" },
    {
      type: "text",
      text: "Got it — this is a scripted reply (no model connected yet).",
    },
  ];
}

function messageListSignature(messages: Message[]): string {
  return `${messages.length}:${messages.map((m) => m.id).join(",")}`;
}

function summarizeMessage(message: Message) {
  const first = message.content[0];
  if (!first) return "No content";
  if (first.type === "text") return first.text;
  if (first.type === "tool_status") return first.text;
  if (first.type === "itinerary_delta") return first.summary;
  if (first.type === "receipt_card") return `Receipt: ${first.provider} ${first.confirmationCode}`;
  if (first.type === "confirm_buttons") return first.prompt;
  return first.type.replace(/_/g, " ");
}

function RightRail({
  tripContext,
  onOpenItinerary,
}: {
  tripContext?: TripContext;
  onOpenItinerary: () => void;
}) {
  const initialMonth = useMemo(
    () => getDisplayedMonth(tripContext?.dateRange.start),
    [tripContext?.dateRange.start],
  );
  const [displayYear, setDisplayYear] = useState(initialMonth.year);
  const [displayMonthIndex, setDisplayMonthIndex] = useState(initialMonth.monthIndex);
  const [contextTab, setContextTab] = useState<"calendar" | "itinerary">("calendar");

  useEffect(() => {
    setDisplayYear(initialMonth.year);
    setDisplayMonthIndex(initialMonth.monthIndex);
  }, [initialMonth.year, initialMonth.monthIndex]);

  const tabActive =
    "font-body -mb-px border-stitch-action border-b-2 pb-2 text-sm font-semibold text-stitch-action";
  const tabInactive =
    "font-body -mb-px border-b-2 border-transparent pb-2 text-sm font-medium text-stitch-secondary transition hover:text-stitch-action";

  function openItineraryFromRail() {
    setContextTab("itinerary");
    onOpenItinerary();
  }

  const month = getMonthLabel(displayYear, displayMonthIndex);
  const calendarCells = buildCalendarGrid(displayYear, displayMonthIndex);
  const destination = tripContext?.destinationLabel ?? "No destination loaded";
  const highlightActive = Boolean(
    tripContext &&
      tripContext.dateRange.start.startsWith(
        `${displayYear}-${String(displayMonthIndex + 1).padStart(2, "0")}`,
      ),
  );

  function goToPreviousMonth() {
    if (displayMonthIndex === 0) {
      setDisplayMonthIndex(11);
      setDisplayYear((prev) => prev - 1);
      return;
    }
    setDisplayMonthIndex((prev) => prev - 1);
  }

  function goToNextMonth() {
    if (displayMonthIndex === 11) {
      setDisplayMonthIndex(0);
      setDisplayYear((prev) => prev + 1);
      return;
    }
    setDisplayMonthIndex((prev) => prev + 1);
  }

  return (
    <aside className="order-3 flex min-h-0 min-w-0 w-full flex-col overflow-x-hidden overscroll-y-contain border-stitch-neutral/60 border-t lg:h-full lg:max-h-full lg:border-t-0 lg:border-l lg:border-stitch-secondary/20 lg:bg-stitch-neutral/30 lg:p-4 lg:pt-5">
      <p className="font-display px-4 pt-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-stitch-action lg:px-0 lg:pt-0">
        Booking context
      </p>

      <div
        className="mt-3 flex gap-4 border-stitch-neutral/50 border-b px-4 lg:px-0"
        role="tablist"
        aria-label="Booking context views"
      >
        <button
          type="button"
          role="tab"
          aria-selected={contextTab === "calendar"}
          onClick={() => setContextTab("calendar")}
          className={contextTab === "calendar" ? tabActive : tabInactive}
        >
          Calendar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={contextTab === "itinerary"}
          onClick={openItineraryFromRail}
          className={contextTab === "itinerary" ? tabActive : tabInactive}
        >
          Itinerary
        </button>
      </div>

      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-4 py-4 lg:px-0">
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stitch-neutral/40">
          <p className="font-body text-[11px] font-semibold uppercase tracking-[0.16em] text-stitch-secondary">
            Calendar
          </p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goToPreviousMonth}
              className="h-7 w-7 rounded-full bg-stitch-neutral/30 font-body text-sm font-semibold text-stitch-action transition hover:bg-stitch-neutral/45"
              aria-label="Previous month"
            >
              {"<"}
            </button>
            <p className="font-display text-sm font-semibold text-stitch-action">
              {month.label}
            </p>
            <button
              type="button"
              onClick={goToNextMonth}
              className="h-7 w-7 rounded-full bg-stitch-neutral/30 font-body text-sm font-semibold text-stitch-action transition hover:bg-stitch-neutral/45"
              aria-label="Next month"
            >
              {">"}
            </button>
          </div>
          <div className="mt-2">
            <label className="font-body text-[11px] font-medium text-stitch-secondary">
              Year
              <select
                value={displayYear}
                onChange={(event) => setDisplayYear(Number(event.target.value))}
                className="ml-2 rounded-md border border-stitch-secondary/35 bg-white px-2 py-1 font-body text-xs text-stitch-action"
              >
                {[2025, 2026, 2027, 2028].map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {["M", "T", "W", "T", "F", "S", "S"].map((day) => (
              <span
                key={day}
                className="text-center font-body text-[10px] font-semibold text-stitch-secondary/90"
              >
                {day}
              </span>
            ))}
            {calendarCells.map((cell, index) => (
              <span
                key={`${cell.iso ?? "empty"}-${index}`}
                className={
                  cell.iso == null
                    ? "h-7"
                    : `flex h-7 items-center justify-center rounded-md text-xs font-body ${
                        highlightActive &&
                        isIsoWithinRange(cell.iso, tripContext?.dateRange.start, tripContext?.dateRange.end)
                          ? "bg-stitch-primary/85 font-semibold text-white"
                          : "bg-stitch-neutral/30 text-stitch-action"
                      }`
                }
              >
                {cell.day ?? ""}
              </span>
            ))}
          </div>
          <p className="mt-2 font-body text-xs text-stitch-secondary">
            {tripContext
              ? highlightActive
                ? `Dates highlighted: ${tripContext.dateRange.start} to ${tripContext.dateRange.end}`
                : "No booking dates in this month."
              : "Load demo to highlight booking dates."}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stitch-neutral/40">
          <p className="font-body text-[11px] font-semibold uppercase tracking-[0.16em] text-stitch-secondary">
            Booking snapshot
          </p>
          <p className="mt-1 font-display text-sm font-semibold text-stitch-action">
            {destination}
          </p>
          <p className="font-body mt-2 text-xs text-stitch-secondary">
            {tripContext
              ? "Booking context updates as you book hotels and restaurants."
              : "Destination and itinerary context appears after loading the demo."}
          </p>
          {tripContext?.tags.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {tripContext.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-stitch-neutral/35 px-2.5 py-1 font-body text-[11px] font-semibold text-stitch-action"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4 lg:px-0 lg:pb-0">
        <button
          type="button"
          onClick={openItineraryFromRail}
          className="font-body w-full rounded-2xl bg-stitch-tertiary py-3 text-sm font-semibold text-stitch-action shadow-sm ring-1 ring-stitch-secondary/30 transition hover:opacity-95"
        >
          Open full itinerary
        </button>
      </div>
    </aside>
  );
}

function getDisplayedMonth(startIso?: string) {
  const source = startIso ? new Date(`${startIso}T00:00:00`) : new Date();
  if (Number.isNaN(source.getTime())) {
    const fallback = new Date();
    return {
      year: fallback.getFullYear(),
      monthIndex: fallback.getMonth(),
      label: fallback.toLocaleString(undefined, { month: "long", year: "numeric" }),
    };
  }
  const year = source.getFullYear();
  const monthIndex = source.getMonth();
  const label = source.toLocaleString(undefined, { month: "long", year: "numeric" });
  return { year, monthIndex, label };
}

function getMonthLabel(year: number, monthIndex: number) {
  const source = new Date(year, monthIndex, 1);
  return {
    year,
    monthIndex,
    label: source.toLocaleString(undefined, { month: "long", year: "numeric" }),
  };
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

function isIsoWithinRange(iso: string, start?: string, end?: string) {
  if (!start || !end) return false;
  return iso >= start && iso <= end;
}

function IconOrbit() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="12" cy="12" r="3" strokeWidth="1.75" />
      <path
        d="M12 5a7 7 0 0 1 6.5 4.4M5.5 14.6A7 7 0 0 1 12 19M5.5 9.4A7 7 0 0 1 12 5"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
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
      <path
        d="m10.5 10.5 5.2-2.7-2.7 5.2-2.5 2.5z"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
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

function IconArrowUp() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <path d="M12 19V5M12 5l-6 6M12 5l6 6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
