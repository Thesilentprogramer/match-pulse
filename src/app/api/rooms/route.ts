import { connection } from "next/server";
import { cleanName, createRoom, roomCode } from "@/domain/rooms";
import { readRoom, writeRoom } from "@/providers/rooms/store";

export const maxDuration = 10;

const MATCH_ID = /^[A-Za-z0-9:_-]{1,64}$/;
const hits = new Map<string, { n: number; at: number }>();

function allow(request: Request): boolean {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const row = hits.get(ip);
  if (!row || now - row.at > 60_000) {
    hits.set(ip, { n: 1, at: now });
    return true;
  }
  row.n += 1;
  return row.n <= 40;
}

export async function POST(request: Request): Promise<Response> {
  try {
    await connection();
  } catch {
    // The handler is also called from unit tests, outside a Next request.
  }
  if (!allow(request)) return Response.json({ error: "Slow down a moment." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { name?: unknown; matchId?: unknown } | null;
  const name = cleanName(body?.name);
  const matchId = typeof body?.matchId === "string" && MATCH_ID.test(body.matchId) ? body.matchId : null;
  if (!name || !matchId) return Response.json({ error: "Send your name and the match." }, { status: 400 });
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = roomCode();
      if (await readRoom(code)) continue;
      const room = createRoom({ code, matchId, name });
      await writeRoom(room);
      return Response.json({ code, memberId: room.members[0]?.id, room });
    }
  } catch {
    return Response.json({ error: "The room board is unavailable." }, { status: 502 });
  }
  return Response.json({ error: "Couldn't open a room. Try again." }, { status: 502 });
}
