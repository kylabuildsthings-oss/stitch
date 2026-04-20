import type { ReactNode } from "react";
import type { MessageBlock as MB } from "@stitch/shared";

type TextBlock = Extract<MB, { type: "text" }>;
type ToolStatusBlock = Extract<MB, { type: "tool_status" }>;
type FlightRowBlock = Extract<MB, { type: "flight_options_row" }>;
type HotelCarouselBlock = Extract<MB, { type: "hotel_options_carousel" }>;
type RestaurantRowBlock = Extract<MB, { type: "restaurant_options_row" }>;
type PaymentPromptBlock = Extract<MB, { type: "payment_prompt" }>;
type ReceiptBlock = Extract<MB, { type: "receipt_card" }>;
type ConfirmBlock = Extract<MB, { type: "confirm_buttons" }>;
type ItineraryDeltaBlock = Extract<MB, { type: "itinerary_delta" }>;

export type MessageBlockAction =
  | {
      type: "book_flight";
      payload: FlightRowBlock["flights"][number];
    }
  | {
      type: "book_hotel";
      payload: HotelCarouselBlock["hotels"][number];
    }
  | {
      type: "reserve_restaurant";
      payload: RestaurantRowBlock["restaurants"][number];
    }
  | {
      type: "select_option";
      payload: ConfirmBlock["options"][number];
      prompt: string;
    };

function StubFrame({
  title,
  children,
}: {
  title: MB["type"];
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-stitch-secondary/40 bg-white/90 p-3 shadow-sm ring-1 ring-stitch-neutral/30">
      <p className="font-body text-[10px] font-semibold tracking-wider text-stitch-secondary uppercase">
        {title}
      </p>
      {children}
    </div>
  );
}

export function TextBlockStub({ block }: { block: TextBlock }) {
  return (
    <StubFrame title="text">
      <p className="font-body mt-1 text-sm text-stitch-text">{block.text}</p>
    </StubFrame>
  );
}

export function ToolStatusStub({ block }: { block: ToolStatusBlock }) {
  return (
    <StubFrame title="tool_status">
      <div className="mt-1 flex items-center gap-2">
        <p className="font-body text-sm text-stitch-secondary">{block.text}</p>
        {block.phase === "pending" ? (
          <div className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-stitch-primary" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-stitch-primary [animation-delay:120ms]" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-stitch-primary [animation-delay:240ms]" />
          </div>
        ) : null}
      </div>
      {block.phase ? (
        <p className="font-body mt-1 text-xs text-stitch-secondary/80">phase: {block.phase}</p>
      ) : null}
    </StubFrame>
  );
}

export function FlightOptionsRowStub({
  block,
  onAction,
}: {
  block: FlightRowBlock;
  onAction?: (action: MessageBlockAction) => void;
}) {
  return (
    <StubFrame title="flight_options_row">
      <ul className="font-body mt-2 space-y-2 text-xs text-stitch-text">
        {block.flights.map((f) => (
          <li
            key={`${f.airline}-${f.departTime}`}
            className="flex items-center justify-between gap-3 rounded-xl bg-stitch-neutral/20 p-2"
          >
            <span>
              {f.airline} · {f.departTime} · {f.durationLabel} · ${f.priceUsd}
              {f.cabin ? ` · ${f.cabin}` : ""}
            </span>
            <button
              type="button"
              onClick={() => onAction?.({ type: "book_flight", payload: f })}
              className="rounded-full bg-stitch-action px-3 py-1 font-body text-xs font-semibold text-white"
            >
              Book
            </button>
          </li>
        ))}
      </ul>
    </StubFrame>
  );
}

export function HotelCarouselStub({
  block,
  onAction,
}: {
  block: HotelCarouselBlock;
  onAction?: (action: MessageBlockAction) => void;
}) {
  return (
    <StubFrame title="hotel_options_carousel">
      <ul className="font-body mt-2 space-y-2 text-xs text-stitch-text">
        {block.hotels.map((h) => (
          <li
            key={h.name}
            className="flex items-center justify-between gap-3 rounded-xl bg-stitch-neutral/20 p-2"
          >
            <span>
              {h.name} · ${h.pricePerNightUsd}/nt
              {h.rating != null ? ` · ${h.rating}★` : ""}
              {h.distanceMiles != null ? ` · ${h.distanceMiles}mi` : ""}
            </span>
            <button
              type="button"
              onClick={() => onAction?.({ type: "book_hotel", payload: h })}
              className="rounded-full bg-stitch-action px-3 py-1 font-body text-xs font-semibold text-white"
            >
              Book
            </button>
          </li>
        ))}
      </ul>
    </StubFrame>
  );
}

export function RestaurantOptionsRow({
  block,
  onAction,
}: {
  block: RestaurantRowBlock;
  onAction?: (action: MessageBlockAction) => void;
}) {
  return (
    <StubFrame title="restaurant_options_row">
      <ul className="font-body mt-2 space-y-2 text-xs text-stitch-text">
        {block.restaurants.map((restaurant) => (
          <li
            key={restaurant.name}
            className="flex items-center justify-between gap-3 rounded-xl bg-stitch-neutral/20 p-2"
          >
            <span>
              {restaurant.name} · {restaurant.cuisine} · {restaurant.priceRange}
              {restaurant.rating != null ? ` · ${restaurant.rating}★` : ""}
              {restaurant.reservationTimeLabel
                ? ` · ${restaurant.reservationTimeLabel}`
                : ""}
            </span>
            <button
              type="button"
              onClick={() =>
                onAction?.({
                  type: "reserve_restaurant",
                  payload: restaurant,
                })
              }
              className="rounded-full bg-stitch-action px-3 py-1 font-body text-xs font-semibold text-white"
            >
              Reserve
            </button>
          </li>
        ))}
      </ul>
    </StubFrame>
  );
}

export function PaymentPromptStub({ block }: { block: PaymentPromptBlock }) {
  const amount = (block.amountCents / 100).toFixed(2);
  return (
    <StubFrame title="payment_prompt">
      <p className="font-body mt-1 text-sm text-stitch-text">
        {block.merchant} — {block.currency} {amount}
        {block.cardLast4 ? ` · card …${block.cardLast4}` : ""}
      </p>
    </StubFrame>
  );
}

function receiptStatusPresentation(status: ReceiptBlock["status"]) {
  const effective = status ?? "paid";
  switch (effective) {
    case "confirmed":
      return {
        label: "Confirmed",
        chipClass:
          "bg-stitch-tertiary/25 text-stitch-action ring-1 ring-stitch-tertiary/40",
      };
    case "pending":
      return {
        label: "Pending",
        chipClass: "bg-stitch-neutral/40 text-stitch-secondary",
      };
    case "failed":
      return {
        label: "Failed",
        chipClass: "bg-red-50 text-red-800 ring-1 ring-red-200",
      };
    default:
      return {
        label: "Paid",
        chipClass: "bg-stitch-primary/15 text-stitch-action",
      };
  }
}

export function ReceiptCardStub({ block }: { block: ReceiptBlock }) {
  const total = (block.totalCents / 100).toFixed(2);
  const status = receiptStatusPresentation(block.status);
  const showCardRow = block.status !== "confirmed" && block.status !== "pending";
  const isNoCharge = block.totalCents === 0;

  return (
    <div className="rounded-2xl border border-stitch-primary/55 bg-white p-4 shadow-md ring-1 ring-stitch-tertiary/40">
      <div className="flex items-center justify-between">
        <p className="font-display text-xs font-semibold tracking-[0.18em] text-stitch-primary uppercase">
          Stitch receipt
        </p>
        <span
          className={`rounded-full px-2 py-0.5 font-body text-[10px] font-semibold uppercase tracking-wide ${status.chipClass}`}
        >
          {status.label}
        </span>
      </div>
      <p className="mt-2 font-body text-sm font-semibold text-stitch-action">
        {block.provider}
      </p>
      <p className="mt-1 font-body text-xs font-semibold text-stitch-secondary">
        Confirmation {block.confirmationCode}
      </p>
      <p className="mt-2 font-body text-sm text-stitch-text">{block.routeLabel}</p>
      <p className="mt-1 font-body text-xs text-stitch-secondary">{block.departedAtLabel}</p>
      <div className="mt-3 grid grid-cols-[auto_1fr] gap-y-1 border-stitch-neutral/70 border-t pt-2 text-xs">
        <p className="font-body text-stitch-secondary">Total</p>
        <p className="font-body justify-self-end text-sm font-semibold text-stitch-action">
          {isNoCharge ? "No charge at booking" : `${block.currency} ${total}`}
        </p>
        {showCardRow ? (
          <>
            <p className="font-body text-stitch-secondary">Card</p>
            <p className="font-body justify-self-end text-stitch-text">•••• 4242</p>
          </>
        ) : null}
      </div>
      <p className="mt-2 font-body text-xs text-stitch-secondary">Receipt sent to your email</p>
    </div>
  );
}

export function ConfirmButtonsStub({
  block,
  onAction,
}: {
  block: ConfirmBlock;
  onAction?: (action: MessageBlockAction) => void;
}) {
  return (
    <StubFrame title="confirm_buttons">
      <p className="font-body mt-1 text-sm text-stitch-text">{block.prompt}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {block.options.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() =>
              onAction?.({
                type: "select_option",
                payload: o,
                prompt: block.prompt,
              })
            }
            className={
              o.variant === "primary"
                ? "rounded-full bg-stitch-action px-3 py-1 font-body text-xs font-semibold text-white transition hover:opacity-90"
                : "rounded-full bg-white px-3 py-1 font-body text-xs font-medium text-stitch-action ring-1 ring-stitch-secondary/50 transition hover:bg-stitch-neutral/20"
            }
          >
            {o.label}
          </button>
        ))}
      </div>
    </StubFrame>
  );
}

export function ItineraryDeltaStub({ block }: { block: ItineraryDeltaBlock }) {
  return (
    <StubFrame title="itinerary_delta">
      <p className="font-body mt-1 text-sm text-stitch-text">{block.summary}</p>
      {block.affectedDateIso?.length ? (
        <p className="font-body mt-1 text-xs text-stitch-secondary">
          dates: {block.affectedDateIso.join(", ")}
        </p>
      ) : null}
    </StubFrame>
  );
}
