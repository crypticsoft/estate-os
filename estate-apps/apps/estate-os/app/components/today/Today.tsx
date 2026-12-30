// The daily check-in: the calendar, the mail and the binder at a glance. Each part opens its own page.
import { IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { useSave } from "@/components/form";
import { Progress } from "@/components/setup/Progress";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateBlock } from "@/components/ui/date-block";
import { StatTile } from "@/components/ui/stat-tile";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { date, due, money } from "@/lib/binder";
import { addDays, clock, showDay, showTime } from "@/lib/dates";
import { useHousehold, type SetupView, type TodayView } from "@/lib/household";
import { summary, tiles } from "@/lib/today";
import { cn } from "@/lib/utils";

const CARE = 6;

export default function Today() {
  const { data, error, isPending } = useHousehold<TodayView>("view_today");
  return (
    <div className="@container mx-auto max-w-6xl p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3 pb-4">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-2xl font-semibold tracking-tight">{data ? showDay(data.today, { weekday: "long", month: "long", day: "numeric" }) : "Today"}</h1>
          {data ? <p className="pt-1 text-sm text-muted-foreground">{data.home} · {summary(data)}</p> : null}
        </div>
        {data ? <Button asChild variant="outline"><Link to="/calendar?book=new"><IconPlus aria-hidden />Book a visit</Link></Button> : null}
      </header>
      {error ? <p role="alert" className="pb-4 text-destructive">{error.message}</p> : null}
      {isPending && !error ? <p className="text-muted-foreground">Opening today…</p> : null}
      <SetupCard />
      {data ? (
        <>
          <dl className="grid grid-cols-2 gap-3 pb-6 @min-[40rem]:grid-cols-4">
            {tiles(data).map((tile) => <StatTile key={tile.label} {...tile} />)}
          </dl>
          <div className="grid items-start gap-6 @min-[40rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="grid min-w-0 gap-6">
              <Jobs day={data} />
              <CompanyServices day={data} />
              <Binder day={data} />
            </div>
            <div className="grid min-w-0 gap-6">
              <Visits day={data} />
              <Messages day={data} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Shown until every question is answered or skipped, or the manager puts it away. */
function SetupCard() {
  const { data } = useHousehold<SetupView>("view_setup");
  const client = useQueryClient();
  const { busy, problem, save } = useSave(() => void client.invalidateQueries({ queryKey: ["household"] }));
  if (!data?.canEdit || !data.card || !data.groups.some((g) => g.questions.some((q) => q.state === "open"))) return null;
  return (
    <Card className="mb-6 border border-border p-4 shadow-none">
      <section aria-label="Finish setting up">
        <div className="flex flex-wrap items-center gap-3 pb-3">
          <h2 className="me-auto font-semibold">Finish setting up {data.home}</h2>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save("answer_setup", { question: "card", answer: "none" })}>Hide</Button>
          <Button asChild size="sm"><Link to="/setup">Continue setup</Link></Button>
        </div>
        <Progress done={data.done} total={data.total} />
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      </section>
    </Card>
  );
}

/** What companies do regularly and is late or due within a month. Marking one moves it on by one interval. */
function CompanyServices({ day: { services, today, canEdit } }: { day: TodayView }) {
  const client = useQueryClient();
  const { busy, problem, save } = useSave(() => void client.invalidateQueries({ queryKey: ["household"] }));
  if (!services?.length) return null;
  return (
    <Panel title="Company services" to="/binder" open="Open binder">
      <p className="px-4 pt-3 text-xs text-muted-foreground">Late or due in the next 30 days. Estate OS doesn't pay anything.</p>
      {problem ? <p role="alert" className="px-4 pt-2 text-sm text-destructive">{problem}</p> : null}
      <Rows empty="">
        {services.map((s) => {
          const late = s.nextDue < today;
          return (
            <Row key={s.id} title={s.description} late={late} tag={late ? <Tag>overdue</Tag> : null}
              action={canEdit ? <Button size="sm" variant="secondary" disabled={busy} aria-label={`Mark ${s.description} done`} onClick={() => void save("mark_service_done", { serviceId: s.id, dueOn: s.nextDue }, undefined, true)}>Mark done</Button> : null}
            >
              {[s.vendor, `${late ? "was due" : "due"} ${dayName(s.nextDue, today)}`, s.feeCents !== null && money(s.feeCents)].filter(Boolean).join(" · ")}
            </Row>
          );
        })}
      </Rows>
    </Panel>
  );
}

const dayName = (day: string, today: string) => (day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : showDay(day, { weekday: "short", month: "short", day: "numeric" }));

function Jobs({ day: { jobs, today } }: { day: TodayView }) {
  const more = jobs.total - jobs.list.length;
  return (
    <Panel title="Needs attention" badge={jobs.overdue ? <Tag tone="alert">{jobs.overdue} overdue</Tag> : null} to="/calendar" open="Open calendar">
      <p className="px-4 pt-3 text-xs text-muted-foreground">Jobs overdue, due in the next 7 days, or waiting with no date. Routine care is under Binder care.</p>
      <Rows empty="No jobs are overdue, due soon or waiting.">
        {jobs.list.map((j) => {
          const late = j.dueOn !== null && j.dueOn < today;
          const priority = j.priority === "urgent" || j.priority === "high" ? j.priority : null;
          return (
            <Row key={j.id} title={j.title} late={late}
              tag={priority ? <Tag tone="alert">{priority}</Tag> : late ? <Tag>overdue</Tag> : null}
              action={<Button asChild variant="secondary" size="sm"><Link to={`/calendar?book=${encodeURIComponent(j.id)}`} aria-label={`Book a visit for ${j.title}`}>Book</Link></Button>}
            >
              {j.dueOn ? `${late ? "Overdue, was due" : "Due"} ${dayName(j.dueOn, today)}` : "No date yet"}
            </Row>
          );
        })}
      </Rows>
      {more > 0 ? <Note>{more} more due by {date(addDays(today, 7))}</Note> : null}
    </Panel>
  );
}

function Binder({ day }: { day: TodayView }) {
  const more = day.care.length - CARE;
  const late = day.care.some((c) => c.status === "overdue");
  const ended = day.ending.some((e) => e.ended);
  // Until a tab is picked, open the one with something late in it.
  const [picked, setPicked] = useState<string>();
  const tab = picked ?? (ended || (day.ending.length && !late) ? "ending" : "care");
  return (
    <Card className="min-w-0 border border-border shadow-none">
      <h2 className="sr-only">Binder</h2>
      <Tabs value={tab} onValueChange={setPicked}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-2">
          <TabsList aria-label="Binder lists" className="h-auto max-w-full flex-wrap justify-start">
            <TabsTrigger value="ending">Ending soon <Count alert={ended}>{day.ending.length}</Count></TabsTrigger>
            <TabsTrigger value="care">Binder care, 30 days <Count alert={late}>{day.care.length}</Count></TabsTrigger>
          </TabsList>
          <More to="/binder">Open binder</More>
        </div>
        <TabsContent value="ending" className="mt-0">
          <Rows empty="Nothing is ending soon.">
            {day.ending.map((e) => (
              <Row key={e.id} title={e.title} late={e.ended}
                action={e.assetId ? <Button asChild variant="secondary" size="sm"><Link to={`/binder/${encodeURIComponent(e.assetId)}`} aria-label={`View ${e.title}`}>View</Link></Button> : null}
              >
                {e.ended ? "Ended" : "Ends"} {date(e.expiresOn, e.expiresOnPrecision)}{e.item && !e.title.includes(e.item) ? ` · ${e.item}` : ""}
              </Row>
            ))}
          </Rows>
        </TabsContent>
        <TabsContent value="care" className="mt-0">
          <Rows empty="No care is due in the next 30 days.">
            {day.care.slice(0, CARE).map((c) => (
              <Row key={c.id} title={c.title} to={`/binder/${encodeURIComponent(c.assetId)}`} late={c.status === "overdue"}>
                {c.item} · {c.status === "overdue" ? "overdue, was due" : "due"} {due(c)}{c.visitAt ? ` · visit booked ${showTime(c.visitAt)}` : ""}{c.forWarranty ? " · a warranty depends on this" : ""}
              </Row>
            ))}
          </Rows>
          {more > 0 ? <Note>{more} more in the binder</Note> : null}
        </TabsContent>
      </Tabs>
    </Card>
  );
}

function Visits({ day }: { day: TodayView }) {
  return (
    <Panel title="Calendar, next 7 days" to="/calendar" open="Open calendar">
      {day.visits.length ? (
        <ul className="space-y-2 p-3">
          {day.visits.map((v) => {
            const start = v.pieces[0]!, end = v.pieces[v.pieces.length - 1]!;
            return (
              <li key={v.id} className="flex gap-3 rounded-md border border-border bg-background p-3">
                <DateBlock day={start.date} today={start.date === day.today} />
                <div className="min-w-0 break-words">
                  <p className="font-medium">{v.title}</p>
                  <p className="text-sm text-muted-foreground">
                    <span className="sr-only">{dayName(start.date, day.today)}, </span>
                    {clock(start.from)} to {start.date === end.date ? "" : `${dayName(end.date, day.today)}, `}{clock(end.to)}{v.done ? " · done" : v.over ? " · time has passed" : ""}
                  </p>
                  <p className="text-sm text-muted-foreground">{v.vendor ?? "No vendor yet"}</p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <Empty>No visits in the next 7 days.</Empty>}
    </Panel>
  );
}

/** Subjects are the sender's own words, so they are shown as text beside who really sent them. */
function Messages({ day: { mail, waiting } }: { day: TodayView }) {
  const drafts: ReactNode[] = [];
  if (waiting.drafts) drafts.push(<Message key="drafts" title={`${waiting.drafts} ${waiting.drafts === 1 ? "draft" : "drafts"} waiting for your approval`} tag={<Tag>draft</Tag>} open="Review in inbox">Nothing is sent until you approve it.</Message>);
  if (waiting.unsure) drafts.push(<Message key="unsure" alert title={`${waiting.unsure} ${waiting.unsure === 1 ? "email" : "emails"} may not have been sent`} tag={<Tag tone="alert">check</Tag>} open="Check in inbox">Gmail didn't say whether it went.</Message>);
  const emails = mail.latest.map((m) => (
    <Message key={m.id} title={m.subject} alert={m.paymentWarning} strong={m.waiting} open={m.waiting ? "Sort in inbox" : undefined}
      tag={m.paymentWarning ? <Tag tone="alert">alert</Tag> : m.vendor ? <Tag>vendor</Tag> : null}
    >
      {m.vendor ?? `${m.address}, sender not confirmed`} · {showTime(m.at)}{m.waiting ? " · to sort" : ""}{m.paymentWarning ? " · talks about payment details, check before paying" : ""}
    </Message>
  ));
  const noMail = mail.connected ? "No vendor emails yet." : "Gmail isn't connected, so no new mail comes in.";
  return (
    <Panel title="Messages and drafts" to="/inbox" open="Open inbox">
      {mail.problem ? <p className="px-4 pt-3 text-sm text-destructive">Gmail couldn't be checked. {mail.problem}</p> : null}
      <Tabs defaultValue="all">
        <TabsList aria-label="Which messages" className="mx-3 mt-3 h-auto max-w-[calc(100%-1.5rem)] flex-wrap justify-start">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="drafts">Drafts <Count>{waiting.drafts}</Count></TabsTrigger>
          <TabsTrigger value="mail">Vendor mail <Count>{emails.length}</Count></TabsTrigger>
        </TabsList>
        <TabsContent value="all" className="mt-0">
          {drafts.length || emails.length ? <ul className="space-y-2 p-3">{emails}{drafts}</ul> : null}
          {emails.length ? null : <Empty>{noMail}</Empty>}
        </TabsContent>
        <TabsContent value="drafts" className="mt-0">
          {drafts.length ? <ul className="space-y-2 p-3">{drafts}</ul> : <Empty>No drafts are waiting.</Empty>}
        </TabsContent>
        <TabsContent value="mail" className="mt-0">
          {emails.length ? <ul className="space-y-2 p-3">{emails}</ul> : <Empty>{noMail}</Empty>}
        </TabsContent>
      </Tabs>
    </Panel>
  );
}

function Message({ title, tag, alert, strong, open, children }: { title: string; tag: ReactNode; alert?: boolean; strong?: boolean; open?: string | undefined; children: ReactNode }) {
  return (
    <li className={cn("rounded-md border border-border bg-background p-3", alert && "border-s-4 border-s-destructive")}>
      <div className="flex items-start justify-between gap-2">
        <p className={cn("min-w-0 break-words", strong ? "font-semibold" : "font-medium")}>{title}</p>
        {tag}
      </div>
      <p className={cn("break-words pt-1 text-sm", alert ? "text-destructive" : "text-muted-foreground")}>{children}</p>
      {open ? <Button asChild variant="secondary" size="sm" className="mt-2"><Link to="/inbox" aria-label={`${open}: ${title}`}>{open}</Link></Button> : null}
    </li>
  );
}

function Panel({ title, badge, to, open, children }: { title: string; badge?: ReactNode; to: string; open: string; children: ReactNode }) {
  return (
    <Card className="min-w-0 border border-border shadow-none">
      <section aria-label={title}>
        <div className="flex flex-wrap items-center gap-x-3 border-b border-border px-4 py-2">
          <h2 className="font-semibold">{title}</h2>
          {badge}
          <span className="ms-auto"><More to={to}>{open}</More></span>
        </div>
        {children}
      </section>
    </Card>
  );
}

const More = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to} className="inline-flex min-h-9 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">{children}</Link>;
const Empty = ({ children }: { children: ReactNode }) => <p className="p-4 text-sm text-muted-foreground">{children}</p>;
const Note = ({ children }: { children: ReactNode }) => <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">{children}</p>;
const Count = ({ alert, children }: { alert?: boolean; children: number }) => <span className={cn("ms-1.5 text-xs", alert ? "text-destructive" : "text-muted-foreground")}>({children})</span>;

const Tag = ({ tone, children }: { tone?: "alert"; children: ReactNode }) => (
  <Badge variant="outline" className={cn("shrink-0 whitespace-nowrap rounded-md px-1.5 uppercase", tone === "alert" ? "border-destructive/40 bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}>{children}</Badge>
);

function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  return children.length ? <ul className="divide-y divide-border">{children}</ul> : <Empty>{empty}</Empty>;
}

function Row({ title, to, late, tag, action, children }: { title: string; to?: string; late?: boolean; tag?: ReactNode; action?: ReactNode; children: ReactNode }) {
  const inside = (
    <>
      <span className="flex flex-wrap items-center gap-x-2">
        <span className="min-w-0 break-words font-medium">{title}</span>
        {tag}
      </span>
      <span className={cn("block break-words text-sm", late ? "text-destructive" : "text-muted-foreground")}>{children}</span>
    </>
  );
  return (
    <li className="flex items-center gap-3 px-4">
      {to ? <Link to={to} className="-mx-4 min-w-0 flex-1 px-4 py-3 hover:bg-accent">{inside}</Link> : <div className="min-w-0 flex-1 py-3">{inside}</div>}
      {action}
    </li>
  );
}
