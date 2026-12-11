import { roomExpired, type Room } from "@/domain/rooms";

const memory = new Map<string, Room>();

export function resetRooms(): void {
  memory.clear();
}

function token(): string | undefined {
  const value = process.env.BLOB_READ_WRITE_TOKEN;
  return value && value.length > 0 ? value : undefined;
}

function storeId(secret: string): string {
  return secret.split("_")[3] ?? "";
}

/**
 * ponytail: one JSON blob per room, last write wins if two friends stake in the same instant.
 * Upgrade path is an If-Match on the blob etag.
 */
async function blobRead(secret: string, code: string): Promise<Room | null> {
  const id = storeId(secret);
  if (!id) return null;
  const response = await fetch(`https://${id}.private.blob.vercel-storage.com/rooms/${code}.json?cache=0`, {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Room store failed.");
  const room = (await response.json()) as Room;
  return roomExpired(room) ? null : room;
}

async function blobWrite(secret: string, room: Room): Promise<void> {
  const pathname = `rooms/${room.code}.json`;
  const response = await fetch(`https://vercel.com/api/blob/?pathname=${encodeURIComponent(pathname)}`, {
    method: "PUT",
    body: JSON.stringify(room),
    headers: {
      authorization: `Bearer ${secret}`,
      "x-api-version": "13",
      "x-vercel-blob-store-id": storeId(secret),
      "x-content-type": "application/json",
      "x-add-random-suffix": "0",
      "x-allow-overwrite": "1",
      "x-vercel-blob-access": "private",
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Room store failed.");
}

export async function readRoom(code: string): Promise<Room | null> {
  const secret = token();
  if (secret) return blobRead(secret, code);
  const room = memory.get(code) ?? null;
  if (room && roomExpired(room)) {
    memory.delete(code);
    return null;
  }
  return room;
}

export async function writeRoom(room: Room): Promise<void> {
  const secret = token();
  if (secret) {
    await blobWrite(secret, room);
    return;
  }
  memory.set(room.code, room);
}
