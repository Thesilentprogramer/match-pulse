"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { outcomeForMarket } from "@/domain/predictions";
import type { Room } from "@/domain/rooms";
import { useMatchStore } from "@/state/match-store";
import { Button } from "@/components/ui/button";

const SAVED = "mp-room";

interface OpenCall {
  id: string;
  prompt: string;
  yesOdds: number;
  noOdds: number;
}

export function PulseRoom({ matchId, stake, openCall }: { matchId: string; stake: number; openCall: OpenCall | null }) {
  const meta = useMatchStore((state) => state.meta);
  const deliveries = useMatchStore((state) => state.deliveries);
  const [name, setName] = useState("You");
  const [codeInput, setCodeInput] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [self, setSelf] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const posted = useRef(new Set<string>());

  async function refresh(code: string) {
    const response = await fetch(`/api/rooms/${code}`, { cache: "no-store" });
    if (response.status === 404) {
      setRoom(null);
      window.localStorage.removeItem(SAVED);
      return;
    }
    if (!response.ok) return;
    const body = (await response.json()) as { room: Room };
    setRoom(body.room);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const fromUrl = new URLSearchParams(window.location.search).get("room") ?? "";
      if (fromUrl) setCodeInput(fromUrl.toUpperCase());
      const saved = window.localStorage.getItem(SAVED);
      if (!saved) return;
      try {
        const parsed = JSON.parse(saved) as { code?: string; memberId?: string };
        if (!parsed.code || !parsed.memberId) return;
        setSelf(parsed.memberId);
        void refresh(parsed.code);
      } catch {
        window.localStorage.removeItem(SAVED);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!room) return;
    const code = room.code;
    const timer = window.setInterval(() => void refresh(code), 2000);
    return () => window.clearInterval(timer);
  }, [room]);

  useEffect(() => {
    if (!room || !self || !meta) return;
    for (const call of room.calls) {
      if (room.settled.includes(call.marketId) || posted.current.has(call.marketId)) continue;
      const outcome = outcomeForMarket(call.marketId, deliveries, meta);
      if (!outcome) continue;
      posted.current.add(call.marketId);
      void fetch(`/api/rooms/${room.code}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "settle", memberId: self, marketId: call.marketId, outcome }),
      })
        .then(async (response) => {
          const body = (await response.json().catch(() => null)) as { room?: Room } | null;
          if (!response.ok || !body?.room) {
            posted.current.delete(call.marketId);
            return;
          }
          setRoom(body.room);
        })
        .catch(() => posted.current.delete(call.marketId));
    }
  }, [room, self, meta, deliveries]);

  function remember(code: string, memberId: string) {
    window.localStorage.setItem(SAVED, JSON.stringify({ code, memberId }));
    setSelf(memberId);
  }

  async function send(code: string, payload: Record<string, unknown>): Promise<boolean> {
    const response = await fetch(`/api/rooms/${code}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; room?: Room; memberId?: string } | null;
    if (!response.ok || !body?.room) {
      if (body?.error) toast(body.error);
      return false;
    }
    setRoom(body.room);
    if (body.memberId) remember(body.room.code, body.memberId);
    return true;
  }

  async function host() {
    setBusy(true);
    const response = await fetch("/api/rooms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, matchId }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; code?: string; memberId?: string; room?: Room } | null;
    setBusy(false);
    if (!response.ok || !body?.room || !body.code || !body.memberId) {
      toast(body?.error ?? "Couldn't open a room.");
      return;
    }
    setRoom(body.room);
    remember(body.code, body.memberId);
  }

  async function join() {
    setBusy(true);
    const ok = await send(codeInput.trim().toUpperCase(), { action: "join", name });
    setBusy(false);
    if (!ok) return;
  }

  function leave() {
    window.localStorage.removeItem(SAVED);
    setRoom(null);
    setSelf(null);
  }

  async function call(side: "yes" | "no") {
    if (!room || !self || !openCall) return;
    setBusy(true);
    await send(room.code, {
      action: "stake",
      memberId: self,
      marketId: openCall.id,
      side,
      stake,
      odds: side === "yes" ? openCall.yesOdds : openCall.noOdds,
      prompt: openCall.prompt,
    });
    setBusy(false);
  }

  const mine = room?.members.find((member) => member.id === self) ?? null;
  const already = Boolean(room && openCall && room.calls.some((call) => call.memberId === self && call.marketId === openCall.id));

  return (
    <section aria-label="Friend room" className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-3">
      <p className="mp-kicker text-[var(--mp-gold)]">Friend room</p>
      <p className="mt-1 text-xs leading-relaxed text-white/55">
        Host a room, share the code, and stake the free Pulse Points stack with friends. Nothing here can be cashed out.
      </p>
      {room && mine ? (
        <div className="mt-3 grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-lg tracking-[0.2em]">{room.code}</p>
            <Button type="button" size="sm" variant="secondary" onClick={leave}>
              Leave
            </Button>
          </div>
          <p className="text-xs text-white/50">Share {room.code}. Friends join from Calls.</p>
          <ul className="grid gap-1.5">
            {room.members.map((member) => {
              const latest = [...room.calls].reverse().find((call) => call.memberId === member.id);
              return (
                <li key={member.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {member.name}
                    {member.host ? <span className="ml-2 text-xs text-white/40">host</span> : null}
                    {latest ? <span className="mt-0.5 block text-xs text-white/45">{latest.side === "yes" ? "Yes" : "No"} · {latest.prompt}</span> : null}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--mp-gold)]">{member.bank}</span>
                </li>
              );
            })}
          </ul>
          {openCall ? (
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" size="sm" disabled={busy || already} onClick={() => void call("yes")}>
                Yes · {stake}
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={busy || already} onClick={() => void call("no")}>
                No · {stake}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-white/50">The next call opens on the next over.</p>
          )}
        </div>
      ) : (
        <div className="mt-3 grid gap-2">
          <label className="grid gap-1 text-xs text-white/60">
            Your name
            <input
              value={name}
              maxLength={16}
              onChange={(event) => setName(event.target.value)}
              className="h-9 rounded-xl border border-white/15 bg-black/30 px-3 text-sm text-white"
            />
          </label>
          <Button type="button" size="sm" disabled={busy} onClick={() => void host()}>
            Host a room
          </Button>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="room-code">
              Room code
            </label>
            <input
              id="room-code"
              value={codeInput}
              maxLength={4}
              placeholder="Code"
              onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
              className="h-9 w-24 rounded-xl border border-white/15 bg-black/30 px-3 font-mono text-sm tracking-widest text-white"
            />
            <Button type="button" size="sm" variant="secondary" disabled={busy || codeInput.trim().length !== 4} onClick={() => void join()}>
              Join
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
