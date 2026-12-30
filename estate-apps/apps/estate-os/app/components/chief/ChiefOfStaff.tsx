// The house manager's conversation with the Chief of Staff, whose agents run in the estate-agents project.
// The browser remembers which conversations there were; the words stay with the agents.
import { appPath } from "@agent-native/core/client/api-path";
import { IconArrowBarToRight, IconHeadphones, IconHistory, IconMicrophone, IconPlayerStopFilled, IconPlus } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { activeTurn, openInteractions } from "eve/events";
import { useEveAgent } from "eve/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router";

import { Button } from "@/components/ui/button";
import { conversations, forget, lastOpen, remember, setOpen, type Saved } from "@/lib/conversations";
import { useDictation } from "@/lib/dictation";
import { speakable, useHandsFree } from "@/lib/hands-free";
import { askHousehold, useHousehold, type InboxView } from "@/lib/household";
import { cn } from "@/lib/utils";

const TITLE = "Receipt from the household records";
const RECEIPT = `**${TITLE}**`;
const WORKING = "Working on it…";

const ONLINE = " Your browser's online speech service is on.";
const HANDS_FREE = {
  off: "",
  listening: "Listening. Pause to send, or say \u201cstop listening\u201d.",
  working: WORKING,
  speaking: "Reading the reply aloud. The microphone is off.",
  approval: "Waiting for you to approve or decline on the screen. The microphone is off.",
};

const baseUrl = () => `${window.location.origin}${appPath("/api")}`;

/**
 * Asked before opening a conversation, because eve's client waits forever in two cases: the agents
 * aren't running, or they restarted and no longer have the conversation.
 */
async function check(id: string | undefined): Promise<"ready" | "lost" | "offline"> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15_000);
  const path = id ? `session/${encodeURIComponent(id)}/stream?startIndex=0` : "health";
  try {
    const answer = await fetch(`${baseUrl()}/eve/v1/${path}`, { signal: stop.signal });
    if (answer.ok) return "ready";
    return id && answer.status === 404 ? "lost" : "offline";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}

/** How the panel beside other pages folds it away. Absent on its own page. */
type Panel = { folded: boolean; onFold?: (() => void) | undefined; onApprovals: (count: number) => void };

export default function ChiefOfStaff(panel: Panel) {
  const home = useHousehold<InboxView>("view_inbox");
  const homeId = home.data?.homeId;
  // Nothing to show until it is known whose home this is and which conversation was open.
  const [start, setStart] = useState<{ id?: string | undefined; key: number; lost?: boolean }>();
  const [offline, setOffline] = useState(false);
  const [listing, setListing] = useState(false);
  const latest = useRef(0);

  const open = async (id: string | undefined) => {
    if (!homeId) return;
    const key = ++latest.current;
    setListing(false);
    setOffline(false);
    setStart(undefined);
    const state = await check(id);
    if (key !== latest.current) return;
    if (state === "offline") return setOffline(true);
    const lost = state === "lost";
    if (lost && id) forget(homeId, id);
    setOpen(homeId, lost ? undefined : id);
    setStart({ id: lost ? undefined : id, key, lost });
  };
  useEffect(() => {
    if (homeId) void open(lastOpen(homeId));
  }, [homeId]);

  if (offline || (home.isError && !homeId))
    return (
      <div className="flex flex-col items-start gap-3 p-4">
        <h1 className="text-lg font-semibold">Chief of Staff</h1>
        <p>{offline ? "The Chief of Staff isn't running, so it can't be reached right now." : "The household records can't be reached right now."} Nothing was sent.</p>
        <Button variant="outline" size="sm" onClick={() => (offline && homeId ? void open(lastOpen(homeId)) : void home.refetch())}>Try again</Button>
      </div>
    );
  if (!start || !homeId) return <p className="p-4 text-muted-foreground">Opening your conversation…</p>;
  return (
    <>
      {listing ? <Earlier list={conversations(homeId)} openNow={lastOpen(homeId)} onOpen={(id) => void open(id)} onClose={() => setListing(false)} /> : null}
      {/* Kept while the list shows, so a reply in progress isn't lost. */}
      <div className={listing ? "hidden" : "h-full"}>
        <Conversation key={start.key} homeId={homeId} sessionId={start.id} lost={start.lost ?? false} panel={panel} onNew={() => void open(undefined)} onEarlier={() => setListing(true)} />
      </div>
    </>
  );
}

function Earlier({ list, openNow, onOpen, onClose }: { list: Saved[]; openNow?: string | undefined; onOpen: (id: string) => void; onClose: () => void }) {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-4 py-6">
      <header className="flex items-center gap-2 pb-4">
        <h1 className="me-auto text-lg font-semibold">Earlier conversations</h1>
        <Button variant="outline" size="sm" autoFocus onClick={onClose}>Back</Button>
      </header>
      {list.length ? (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {list.map(({ id, title, at }) => (
            <li key={id}>
              <button type="button" className="flex min-h-12 w-full flex-col justify-center rounded-md px-3 py-2 text-start hover:bg-muted" onClick={() => (id === openNow ? onClose() : onOpen(id))}>
                <span className="line-clamp-2">{title}</span>
                <span className="text-sm text-muted-foreground">{new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{id === openNow ? ", open now" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="flex-1 text-muted-foreground">No earlier conversations yet.</p>}
      <p className="border-t border-border pt-4 text-sm text-muted-foreground">Conversations from this browser, for 30 days after you last used them.</p>
    </div>
  );
}

function Conversation({ homeId, sessionId, lost, panel, onNew, onEarlier }: { homeId: string; sessionId?: string | undefined; lost: boolean; panel: Panel; onNew: () => void; onEarlier: () => void }) {
  const agent = useEveAgent({
    baseUrl: baseUrl(),
    ...(sessionId ? { initialSession: { sessionId, streamIndex: 0 }, resume: true } : {}),
    onSessionChange: (session) => {
      if (session?.sessionId) setOpen(homeId, session.sessionId);
    },
  });
  // Listed once a message has been sent, and moved to the top each time another is.
  const sent = useRef<string>(undefined);
  const openId = agent.session?.sessionId;
  useEffect(() => {
    if (!openId || !sent.current) return;
    remember(homeId, { id: openId, title: sent.current, at: Date.now() });
    sent.current = undefined;
  });
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const voice = useDictation(setText);
  const [offer, setOffer] = useState(false);
  const resuming = agent.status === "resuming";
  const waiting = openInteractions(agent.view).filter((x) => x.request.kind !== "sign-in" && x.answer === undefined);

  // Text the model wrote carries a run id. The household's own receipt doesn't, so the agent can't fake one.
  const receipts = new Set(
    agent.events.flatMap((e) => (e.type === "content.completed" && e.data.kind === "text" && !e.data.runId && String(e.data.value).startsWith(RECEIPT) ? [String(e.data.value)] : [])),
  );

  // Something was saved, so the Calendar and Inbox pages look again.
  const client = useQueryClient();
  useEffect(() => void client.invalidateQueries({ queryKey: ["household"] }), [client, receipts.size]);

  // A stopped reply never gets to its own receipt, so the app asks the records what was saved before the stop.
  const stopped = new Set(agent.events.flatMap((e) => (e.type === "turn.settled" && e.data.outcome === "cancelled" ? [e.data.turnId] : [])));
  const working = !resuming && !waiting.length && (agent.status === "busy" || Boolean(activeTurn(agent.view)));
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    if (!working) setStopping(false);
  }, [working]);
  // The records are told as well: a helper in the middle of a step can carry on for a few seconds after
  // the agents accept the stop, and from here on the records refuse anything it tries to save.
  const running = activeTurn(agent.view)?.turnId;
  useEffect(() => {
    if (!stopping || !openId || !running) return;
    askHousehold("stop_reply", { turn: `${openId}:${running}` }).catch(() => setProblem("The records couldn't be told to stop, so something may still be saved. Check the receipt."));
  }, [stopping, openId, running]);
  const stop = () => {
    setStopping(true);
    setProblem("");
    agent.cancel().catch((error: Error) => {
      setStopping(false);
      setProblem(`It couldn't be stopped. ${error.message}`);
    });
  };

  const attempt = (work: Promise<unknown>) => {
    setProblem("");
    work.catch((error: Error) => setProblem(error.message));
  };
  const send = (words: string) => {
    sent.current = words;
    attempt(agent.send(words));
    setText("");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // A new message would withdraw a request that is still waiting for a yes or no.
    if (!text.trim() || resuming || waiting.length || working) return;
    // Words still being recognized must not land in the next message.
    voice.cancel();
    handsFree.sent();
    send(text.trim());
  };

  const blocked = resuming || waiting.length > 0;
  useEffect(() => {
    if (blocked) voice.cancel();
  }, [blocked]);

  const failure = problem || agent.error?.message;
  // Everything already on the screen when hands-free starts counts as read.
  const read = useRef(new Set<string>());
  const replies = () =>
    agent.messages.flatMap((m) => (m.role === "user" ? [] : m.parts.flatMap((part, i) => (part.type === "text" && part.text.trim() && part.text !== WORKING ? [{ key: `${m.id}-${i}`, text: part.text }] : []))));
  const handsFree = useHandsFree({
    voice,
    setText,
    send,
    settled: !resuming && (waiting.length > 0 || agent.status === "idle" || Boolean(failure)),
    approving: waiting.length > 0,
    unread: () => {
      const items = [
        ...replies(),
        // Approving stays a button press: a misheard word, or someone else's voice, must not count as a yes.
        ...waiting.map((w) => ({ key: w.interactionId, text: `This needs your approval. ${w.request.prompt} Press a button on the screen to answer.` })),
        ...(failure ? [{ key: `failed-${agent.messages.length}`, text: "Something went wrong. The details are on the screen." }] : []),
      ].filter(({ key }) => !read.current.has(key));
      items.forEach(({ key }) => read.current.add(key));
      return items.map(({ text }) => speakable(text)).join(" ");
    },
  });
  const talking = handsFree.phase !== "off";
  const toggle = () => {
    if (talking) return handsFree.off();
    if (voice.state === "needs-setup") return setOffer(true);
    voice.cancel();
    setText("");
    replies().forEach(({ key }) => read.current.add(key));
    void handsFree.start();
  };
  // Never keep listening after the message box is out of sight, as when a phone changes page.
  const { pathname } = useLocation();
  useEffect(() => {
    if (input.current?.offsetParent) return;
    voice.cancel();
    handsFree.off();
  }, [pathname, panel.folded]);
  // A folded panel still says that something is waiting for a yes or no.
  useEffect(() => panel.onApprovals(waiting.length), [waiting.length]);
  const listening = voice.state === "listening";
  const talk = () => {
    if (listening) voice.stop();
    else if (voice.state === "ready") voice.start(text);
    else setOffer(true);
  };

  return (
    <div className={cn("mx-auto flex h-full w-full max-w-3xl flex-col py-6", panel.onFold ? "px-3" : "px-4")}>
      <header className={cn("flex items-center pb-4", panel.onFold ? "gap-1" : "gap-2")}>
        <h1 className={cn("me-auto min-w-0 truncate font-semibold", panel.onFold ? "text-sm" : "text-lg")}>Chief of Staff</h1>
        {voice.state === "hidden" ? null : (
          <Button variant={talking ? "default" : "outline"} size="sm" className={panel.onFold ? "px-2" : undefined} aria-pressed={talking} disabled={resuming || voice.state === "downloading"} onClick={toggle}>
            <IconHeadphones className="size-4" aria-hidden /> Hands-free
          </Button>
        )}
        <Button variant="outline" size="sm" className={cn("p-0", panel.onFold ? "w-8" : "w-9")} aria-label="New conversation" title="New conversation" onClick={onNew}><IconPlus className="size-4" aria-hidden /></Button>
        <Button variant="outline" size="sm" className={cn("p-0", panel.onFold ? "w-8" : "w-9")} aria-label="Earlier conversations" title="Earlier conversations" onClick={onEarlier}><IconHistory className="size-4" aria-hidden /></Button>
        {panel.onFold ? <Button variant="ghost" size="sm" className="w-8 p-0" aria-label="Hide Chief of Staff" title="Hide Chief of Staff" onClick={panel.onFold}><IconArrowBarToRight className="size-4" aria-hidden /></Button> : null}
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto pb-4" aria-live="polite">
        {lost && agent.messages.length === 0 ? <p>Your last conversation is no longer available. Anything it saved is still in the household records.</p> : null}
        {agent.messages.length === 0 && !resuming ? <p className="text-muted-foreground">Ask about the house, or say what you need done.</p> : null}
        {agent.messages.map((message, at) => {
          const turnId = message.metadata?.turnId;
          const last = turnId && stopped.has(turnId) && !agent.messages.slice(at + 1).some((m) => m.metadata?.turnId === turnId);
          return [...message.parts.map((part, i) => {
            if (part.type !== "text" || !part.text.trim() || part.text === WORKING) return null;
            const key = `${message.id}-${i}`;
            if (message.role === "user") return <p key={key} className="ms-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-secondary px-4 py-2">{part.text}</p>;
            if (receipts.has(part.text)) return <Receipt key={key} lines={part.text.split("\n").slice(1).map((line) => line.replace(/^- /, ""))} />;
            return <p key={key} className="whitespace-pre-wrap">{part.text.replace(/\*\*/g, "")}</p>;
          }), last && openId ? <Stopped key={`stopped-${turnId}`} turn={`${openId}:${turnId}`} /> : null];
        })}

        {waiting.map(({ interactionId, request }) => (
          <section key={interactionId} aria-label="Needs your approval" className="rounded-lg border border-border p-4">
            <h2 className="text-sm font-semibold">Needs your approval</h2>
            <p className="whitespace-pre-wrap py-3">{request.prompt}</p>
            <div className="flex gap-2">
              {request.options?.map((option) => (
                <Button key={option.id} variant={option.id === "approve" ? "default" : "outline"} disabled={resuming} onClick={() => attempt(agent.respond([{ interactionId, optionId: option.id }]))}>
                  {option.label}
                </Button>
              ))}
            </div>
          </section>
        ))}

        {resuming ? <p className="text-muted-foreground">Opening your conversation…</p> : working ? <p role="status" className="text-muted-foreground">{stopping ? "Stopping…" : WORKING}</p> : null}
        {failure ? <p role="alert" className="text-destructive">Something went wrong: {failure}</p> : null}
      </div>

      {(offer && voice.state === "needs-setup") || voice.state === "downloading" ? (
        <section aria-label="Set up voice" className="mb-4 rounded-lg border border-border p-4 text-sm">
          {voice.state === "downloading" ? <p>Downloading speech files…</p> : (
            <>
              <p>Your browser can turn speech into text with its own online service. In Chrome, that sends what the microphone hears to Google.</p>
              {voice.canDownload ? <p className="pt-2">Or download its speech files once, and your voice is turned into text on this device.</p> : null}
              <div className="flex flex-wrap gap-2 pt-3">
                <Button size="sm" onClick={voice.useOnline}>Use online</Button>
                {voice.canDownload ? <Button size="sm" variant="outline" onClick={voice.download}>Download</Button> : null}
                <Button size="sm" variant="outline" onClick={() => setOffer(false)}>Not now</Button>
              </div>
            </>
          )}
        </section>
      ) : null}
      {talking ? (
        <section aria-label="Hands-free" className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-sm">
          <p role="status" className="me-auto">{HANDS_FREE[handsFree.phase]}{handsFree.phase === "listening" && voice.online ? ONLINE : ""}</p>
          {handsFree.phase === "speaking" ? <Button size="sm" variant="outline" onClick={handsFree.skip}>Skip</Button> : null}
          <Button size="sm" variant="outline" onClick={() => handsFree.off()}>Turn off</Button>
        </section>
      ) : (
        <p role="status" className={listening || voice.problem || handsFree.note ? "pb-2 text-sm text-muted-foreground" : "sr-only"}>{listening ? `Listening. Your message isn't sent until you press Send.${voice.online ? ONLINE : ""}` : voice.problem || handsFree.note}</p>
      )}
      <form onSubmit={submit} className="flex gap-2 border-t border-border pt-4">
        <input
          ref={input}
          aria-label="Message"
          value={text}
          onChange={(e) => {
            // Typing takes over, so dictation can't overwrite a correction.
            handsFree.off();
            voice.cancel();
            setText(e.target.value);
          }}
          disabled={blocked}
          placeholder={waiting.length ? "Approve or decline first" : "Message the Chief of Staff"}
          className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3"
        />
        {voice.state === "hidden" || talking ? null : (
          <Button type="button" variant={listening ? "default" : "outline"} className="size-10 shrink-0 p-0" aria-label={listening ? "Stop dictation" : "Dictate a message"} aria-pressed={listening} disabled={blocked || voice.state === "downloading"} onClick={talk}>
            {listening ? <IconPlayerStopFilled className="size-4" aria-hidden /> : <IconMicrophone className="size-4" aria-hidden />}
          </Button>
        )}
        {working ? (
          <Button type="button" variant="outline" className="h-10" disabled={stopping} onClick={stop}>Stop</Button>
        ) : (
          <Button type="submit" className="h-10" disabled={blocked || !text.trim()}>Send</Button>
        )}
      </form>
    </div>
  );
}

function Stopped({ turn }: { turn: string }) {
  // Asked again once, because a record can be landing at the very moment of the stop.
  const { data, isError } = useQuery({ queryKey: ["household", "view_receipt", turn], queryFn: () => askHousehold<string[]>("view_receipt", { turn }), refetchInterval: (query) => (query.state.dataUpdateCount < 2 ? 2000 : false) });
  return (
    <>
      <p>You stopped this reply.</p>
      {data ? <Receipt lines={data.length ? data : ["Nothing was saved or changed."]} /> : isError ? <Receipt lines={["Could not be read. Check the records before relying on this reply."]} /> : null}
    </>
  );
}

function Receipt({ lines }: { lines: string[] }) {
  return (
    <section aria-label={TITLE} className="rounded-lg bg-muted p-4 text-sm">
      <h2 className="font-semibold">{TITLE}</h2>
      <ul className="pt-2">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </section>
  );
}
