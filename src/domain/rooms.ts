import { STAKE_CHOICES, STARTING_BANK } from "@/domain/predictions";

export const ROOM_CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
export const MEMBER_ID = /^[a-z0-9]{8}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_MEMBERS = 12;

export interface RoomMember {
  id: string;
  name: string;
  bank: number;
  host: boolean;
}

export interface RoomCall {
  memberId: string;
  marketId: string;
  side: "yes" | "no";
  stake: number;
  odds: number;
  prompt: string;
}

export interface Room {
  code: string;
  matchId: string;
  createdAt: number;
  members: RoomMember[];
  calls: RoomCall[];
  settled: string[];
}

export function roomCode(random: () => number = Math.random): string {
  return Array.from({ length: 4 }, () => CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)] ?? "A").join("");
}

export function memberId(random: () => number = Math.random): string {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[Math.floor(random() * 36)] ?? "a")
    .join("")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "a")
    .padEnd(8, "a")
    .slice(0, 8);
}

export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  if (name.length < 1 || name.length > 16) return null;
  if (!/^[\p{L}\p{N} .'-]+$/u.test(name)) return null;
  return name;
}

export function createRoom(input: { code: string; matchId: string; name: string; now?: number }): Room {
  const id = memberId();
  return {
    code: input.code,
    matchId: input.matchId,
    createdAt: input.now ?? Date.now(),
    members: [{ id, name: input.name, bank: STARTING_BANK, host: true }],
    calls: [],
    settled: [],
  };
}

export function roomExpired(room: Room, now = Date.now()): boolean {
  return now - room.createdAt > DAY_MS;
}

export function joinRoom(room: Room, name: string): { room: Room; memberId: string } | { error: string } {
  if (room.members.length >= MAX_MEMBERS) return { error: "This room is full." };
  const id = memberId();
  return {
    memberId: id,
    room: { ...room, members: [...room.members, { id, name, bank: STARTING_BANK, host: false }] },
  };
}

export function stakeInRoom(
  room: Room,
  input: { memberId: string; marketId: string; side: "yes" | "no"; stake: number; odds: number; prompt: string },
): { room: Room } | { error: string } {
  if (room.settled.includes(input.marketId)) return { error: "That call has already settled." };
  const member = room.members.find((item) => item.id === input.memberId);
  if (!member) return { error: "Join the room first." };
  if (!STAKE_CHOICES.includes(input.stake as (typeof STAKE_CHOICES)[number])) return { error: "Stake must be 25, 50, or 100 Pulse Points." };
  if (!(input.odds >= 1.25 && input.odds <= 12.5)) return { error: "That price is off the card." };
  if (room.calls.some((call) => call.memberId === input.memberId && call.marketId === input.marketId)) {
    return { error: "You've already called this one." };
  }
  if (input.stake > member.bank) return { error: "Not enough Pulse Points." };
  return {
    room: {
      ...room,
      members: room.members.map((item) => (item.id === member.id ? { ...item, bank: item.bank - input.stake } : item)),
      calls: [
        ...room.calls,
        {
          memberId: input.memberId,
          marketId: input.marketId,
          side: input.side,
          stake: input.stake,
          odds: input.odds,
          prompt: input.prompt.slice(0, 80),
        },
      ],
    },
  };
}

export function settleRoom(room: Room, marketId: string, outcome: "yes" | "no"): Room {
  if (room.settled.includes(marketId)) return room;
  const calls = room.calls.filter((call) => call.marketId === marketId);
  const paid = new Map<string, number>();
  for (const call of calls) {
    if (call.side !== outcome) continue;
    paid.set(call.memberId, (paid.get(call.memberId) ?? 0) + Math.round(call.stake * call.odds));
  }
  return {
    ...room,
    settled: [...room.settled, marketId],
    members: room.members.map((member) => ({ ...member, bank: member.bank + (paid.get(member.id) ?? 0) })),
  };
}
