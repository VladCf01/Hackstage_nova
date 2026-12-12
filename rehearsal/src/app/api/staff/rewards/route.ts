export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { addConcertTickets } from "@/lib/rewards";

/** Body { dropId, venue, eventDate, faceLei, stock }: concert tickets for a tour drop. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  return { reward: await addConcertTickets(db, { dropId: b.dropId, venue: b.venue, eventDate: b.eventDate, faceLei: b.faceLei, stock: b.stock }) };
});
