import { Actor } from "apify";

export type BillableEventName =
  | "job-search-query"
  | "company-roles-lookup"
  | "market-summary";

/**
 * Safely charges an Apify PAY_PER_EVENT event.
 * Falls back cleanly to a no-op when running locally outside Apify Cloud
 * or when PAY_PER_EVENT is not enabled for the current run.
 */
export async function safeCharge(
  eventName: BillableEventName,
  count = 1
): Promise<{ charged: boolean; eventName: BillableEventName }> {
  try {
    if (!Actor.isAtHome()) {
      return { charged: false, eventName };
    }
    const result = await Actor.charge({ eventName, count });
    return {
      charged: !result.eventChargeLimitReached,
      eventName,
    };
  } catch (err) {
    // Non-fatal in local/dev or pay-per-usage runs
    const msg = err instanceof Error ? err.message : String(err);
    if (!/not enabled|pay-per-event|local/i.test(msg)) {
      console.warn(`[billing] Actor.charge(${eventName}) skipped: ${msg}`);
    }
    return { charged: false, eventName };
  }
}
