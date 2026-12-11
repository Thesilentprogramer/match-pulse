import { connection } from "next/server";
import { cleanName, joinRoom, MEMBER_ID, ROOM_CODE, settleRoom, stakeInRoom, type Room } from "@/domain/rooms";
import { readRoom, writeRoom } from "@/providers/rooms/store";

export const maxDuration = 10;

const MARKET_ID = /^[0-9]{1,3}:(wicket|runs10|six|lastBoundary|dots3)$/;

async function load(code: string): Promise<Room | null> {
  if (!ROOM_CODE.test(code)) return null;
  return readRoom(code);
}

export async function GET(_request: Request, context: { params: Promise<{ code: string }> }): Promise<Response> {
  try {
    await connection();
  } catch {
    // The handler is also called from unit tests, outside a Next request.
  }
  const { code } = await context.params;
  const room = await load(code.toUpperCase());
  if (!room) return Response.json({ error: "No room with that code." }, { status: 404 });
  return Response.json({ room }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }): Promise<Response> {
  try {
    await connection();
  } catch {
    // The handler is also called from unit tests, outside a Next request.
  }
  const { code } = await context.params;
  const room = await load(code.toUpperCase());
  if (!room) return Response.json({ error: "No room with that code." }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Send a room action." }, { status: 400 });
  try {
    if (body.action === "join") {
      const name = cleanName(body.name);
      if (!name) return Response.json({ error: "Send a name, up to 16 letters." }, { status: 400 });
      const joined = joinRoom(room, name);
      if ("error" in joined) return Response.json({ error: joined.error }, { status: 400 });
      await writeRoom(joined.room);
      return Response.json({ memberId: joined.memberId, room: joined.room });
    }
    if (typeof body.memberId !== "string" || !MEMBER_ID.test(body.memberId)) {
      return Response.json({ error: "Join the room first." }, { status: 400 });
    }
    if (body.action === "stake") {
      const marketId = typeof body.marketId === "string" && MARKET_ID.test(body.marketId) ? body.marketId : null;
      const side = body.side === "yes" || body.side === "no" ? body.side : null;
      const stake = typeof body.stake === "number" ? body.stake : Number.NaN;
      const odds = typeof body.odds === "number" ? body.odds : Number.NaN;
      const prompt = typeof body.prompt === "string" ? body.prompt : "";
      if (!marketId || !side) return Response.json({ error: "That call is not on the card." }, { status: 400 });
      const staked = stakeInRoom(room, { memberId: body.memberId, marketId, side, stake, odds, prompt });
      if ("error" in staked) return Response.json({ error: staked.error }, { status: 400 });
      await writeRoom(staked.room);
      return Response.json({ room: staked.room });
    }
    if (body.action === "settle") {
      if (!room.members.some((member) => member.id === body.memberId)) {
        return Response.json({ error: "Join the room first." }, { status: 400 });
      }
      const marketId = typeof body.marketId === "string" && MARKET_ID.test(body.marketId) ? body.marketId : null;
      const outcome = body.outcome === "yes" || body.outcome === "no" ? body.outcome : null;
      if (!marketId || !outcome) return Response.json({ error: "That call is not ready." }, { status: 400 });
      const next = settleRoom(room, marketId, outcome);
      await writeRoom(next);
      return Response.json({ room: next });
    }
  } catch {
    return Response.json({ error: "The room board is unavailable." }, { status: 502 });
  }
  return Response.json({ error: "Send a room action." }, { status: 400 });
}
