import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as create } from "@/app/api/rooms/route";
import { GET, POST as act } from "@/app/api/rooms/[code]/route";
import { resetRooms } from "@/providers/rooms/store";

describe("room routes", () => {
  beforeEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    resetRooms();
  });
  afterEach(() => resetRooms());

  it("hosts a room, lets a friend join, and stakes the free stack", async () => {
    const opened = await create(new Request("http://local/api/rooms", { method: "POST", body: JSON.stringify({ name: "Asha", matchId: "harbor-cup-final" }) }));
    expect(opened.status).toBe(200);
    const created = (await opened.json()) as { code: string; memberId: string; room: { members: { bank: number }[] } };
    expect(created.code).toMatch(/^[A-Z2-9]{4}$/);
    expect(created.room.members[0]?.bank).toBe(1000);

    const joined = await act(
      new Request("http://local/api/rooms/x", { method: "POST", body: JSON.stringify({ action: "join", name: "Dev" }) }),
      { params: Promise.resolve({ code: created.code.toLowerCase() }) },
    );
    const friend = (await joined.json()) as { memberId: string; room: { members: { id: string; bank: number }[] } };
    expect(friend.room.members).toHaveLength(2);

    const staked = await act(
      new Request("http://local/api/rooms/x", {
        method: "POST",
        body: JSON.stringify({ action: "stake", memberId: friend.memberId, marketId: "2:runs10", side: "yes", stake: 25, odds: 1.8, prompt: "This over goes for 10 or more?" }),
      }),
      { params: Promise.resolve({ code: created.code }) },
    );
    expect(staked.status).toBe(200);

    const settled = await act(
      new Request("http://local/api/rooms/x", {
        method: "POST",
        body: JSON.stringify({ action: "settle", memberId: friend.memberId, marketId: "2:runs10", outcome: "yes" }),
      }),
      { params: Promise.resolve({ code: created.code }) },
    );
    const done = (await settled.json()) as { room: { members: { id: string; bank: number }[] } };
    expect(done.room.members.find((member) => member.id === friend.memberId)?.bank).toBe(1000 - 25 + 45);

    const listed = await GET(new Request("http://local/api/rooms/x"), { params: Promise.resolve({ code: created.code }) });
    expect(listed.status).toBe(200);
    const missing = await GET(new Request("http://local/api/rooms/x"), { params: Promise.resolve({ code: "ZZZZ" }) });
    expect(missing.status).toBe(404);
  });

  it("rejects a room without a name", async () => {
    const response = await create(new Request("http://local/api/rooms", { method: "POST", body: JSON.stringify({ name: "", matchId: "harbor-cup-final" }) }));
    expect(response.status).toBe(400);
  });
});
