import type { MessageBlock } from "@stitch/shared";
import {
  ConfirmButtonsStub,
  FlightOptionsRowStub,
  HotelCarouselStub,
  ItineraryDeltaStub,
  PaymentPromptStub,
  RestaurantOptionsRow,
  ReceiptCardStub,
  TextBlockStub,
  ToolStatusStub,
  type MessageBlockAction,
} from "./message-block-stubs";

/**
 * Registry: `MessageBlock.type` → React stub. When you add a union member in
 * `@stitch/shared`, add a branch here and a stub component.
 */
export function MessageBlockRenderer({
  block,
  onAction,
}: {
  block: MessageBlock;
  onAction?: (action: MessageBlockAction) => void;
}) {
  switch (block.type) {
    case "text":
      return <TextBlockStub block={block} />;
    case "tool_status":
      return <ToolStatusStub block={block} />;
    case "flight_options_row":
      return <FlightOptionsRowStub block={block} onAction={onAction} />;
    case "hotel_options_carousel":
      return <HotelCarouselStub block={block} onAction={onAction} />;
    case "restaurant_options_row":
      return <RestaurantOptionsRow block={block} onAction={onAction} />;
    case "payment_prompt":
      return <PaymentPromptStub block={block} />;
    case "receipt_card":
      return <ReceiptCardStub block={block} />;
    case "confirm_buttons":
      return <ConfirmButtonsStub block={block} onAction={onAction} />;
    case "itinerary_delta":
      return <ItineraryDeltaStub block={block} />;
  }
}
