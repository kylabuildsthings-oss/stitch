import type { Message } from "@stitch/shared";

/** Static thread to exercise every `MessageBlock` variant in the renderer. */
export const demoMessages: Message[] = [
  {
    id: "msg-user-1",
    sessionId: "sess-demo",
    role: "user",
    createdAt: "2024-05-01T10:42:00.000Z",
    content: [{ type: "text", text: "Book me a flight to Chicago for May 10–13" }],
  },
  {
    id: "msg-assistant-1",
    sessionId: "sess-demo",
    role: "assistant",
    createdAt: "2024-05-01T10:42:18.000Z",
    content: [
      { type: "tool_status", text: "Searching flights…", phase: "pending" },
      {
        type: "flight_options_row",
        flights: [
          {
            airline: "United",
            departTime: "9:30 AM",
            durationLabel: "2h 15m",
            priceUsd: 245,
            cabin: "Economy",
          },
          {
            airline: "American",
            departTime: "11:05 AM",
            durationLabel: "2h 20m",
            priceUsd: 298,
            cabin: "Economy",
          },
          {
            airline: "Delta",
            departTime: "1:15 PM",
            durationLabel: "2h 10m",
            priceUsd: 312,
            cabin: "Economy",
          },
        ],
      },
      {
        type: "hotel_options_carousel",
        hotels: [
          { name: "Hyatt Regency O'Hare", pricePerNightUsd: 189, rating: 4.2, distanceMiles: 0.5 },
          { name: "Aloft Rosemont", pricePerNightUsd: 156, rating: 4.4, distanceMiles: 1.1 },
        ],
      },
      {
        type: "payment_prompt",
        merchant: "United Airlines",
        amountCents: 24500,
        currency: "USD",
        cardLast4: "4242",
      },
      {
        type: "receipt_card",
        provider: "United Airlines",
        confirmationCode: "UA1842",
        routeLabel: "SFO → ORD",
        departedAtLabel: "May 10, 2024 · 8:15 AM",
        totalCents: 24500,
        currency: "USD",
        status: "paid",
      },
      {
        type: "confirm_buttons",
        prompt: "Add this flight to your Google Calendar?",
        options: [
          { id: "yes", label: "Yes", variant: "primary" },
          { id: "later", label: "Remind me later", variant: "secondary" },
        ],
      },
      {
        type: "itinerary_delta",
        summary: "Flight UA1842 added to your Chicago trip (May 10–13).",
        affectedDateIso: ["2024-05-10", "2024-05-11", "2024-05-12", "2024-05-13"],
      },
    ],
  },
];
