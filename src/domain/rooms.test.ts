import { describe, expect, it } from "vitest";
import { STARTING_BANK } from "@/domain/predictions";
import { createRoom, joinRoom, settleRoom, stakeInRoom } from "@/domain/rooms";

describe("friend rooms", () => {
  it("starts everyone on the free stack and pays a winning call once", () => {
    const opened = createRoom({ code: "HARB", matchId: "harbor-cup-final", name: "Asha", now: 1_000 });
    const host = opened.members[0]!;
    expect(host.bank).toBe(STARTING_BANK);
    expect(host.host).toBe(true);
    const joined = joinRoom(opened, "Dev");
    expect("room" in joined).toBe(true);
    if (!("room" in joined)) return;
    const friend = joined.room.members[1]!;
    const staked = stakeInRoom(joined.room, {
      memberId: friend.id,
      marketId: "2:wicket",
      side: "yes",
      stake: 50,
      odds: 2,
      prompt: "Wicket this over?",
    });
    expect("room" in staked).toBe(true);
    if (!("room" in staked)) return;
    expect(staked.room.members[1]?.bank).toBe(STARTING_BANK - 50);
    const again = stakeInRoom(staked.room, {
      memberId: friend.id,
      marketId: "2:wicket",
      side: "no",
      stake: 25,
      odds: 2,
      prompt: "Wicket this over?",
    });
    expect(again).toEqual({ error: "You've already called this one." });
    const paid = settleRoom(staked.room, "2:wicket", "yes");
    expect(paid.members[1]?.bank).toBe(STARTING_BANK - 50 + 100);
    expect(settleRoom(paid, "2:wicket", "no").members[1]?.bank).toBe(paid.members[1]?.bank);
  });

  it("refuses a stake the stack cannot cover", () => {
    const opened = createRoom({ code: "HARB", matchId: "harbor-cup-final", name: "Asha" });
    const broke = { ...opened, members: [{ ...opened.members[0]!, bank: 20 }] };
    expect(stakeInRoom(broke, { memberId: broke.members[0]!.id, marketId: "1:six", side: "yes", stake: 25, odds: 2, prompt: "A six?" })).toEqual({
      error: "Not enough Pulse Points.",
    });
  });
});
