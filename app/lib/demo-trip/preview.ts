import type { Trip } from "../../model";
import type { DemoTemplateRecord } from "./model";

export const DEMO_TRIP_ID = "dalat";
export const DEMO_TRIP_PATH = "/demo-trip/dalat";

// The display uses relative dates, not a persisted trip ID or user identity.
// The server remains the sole writer of copies and remaps member IDs itself.
export function previewTrip(record: DemoTemplateRecord, start: string): Trip {
  const dateFor = (day: number) =>
    new Date(Date.parse(start + "T00:00:00Z") + (day - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
  const template = record.template;
  const owner = template.members[0].id;
  return {
    id: "demo-preview-dalat",
    name: template.name,
    place: template.place,
    start,
    end: dateFor(4),
    owner,
    budget: template.budget,
    version: record.version,
    members: template.members,
    events: template.events.map(({ day, ...event }) => ({
      ...event,
      date: dateFor(day),
    })),
    expenses: template.expenses.map(({ day, ...expense }) => ({
      ...expense,
      date: dateFor(day),
      author: expense.payer,
    })),
    payments: template.payments,
  };
}
