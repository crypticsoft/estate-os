// Vendor emails to sort, and drafts waiting for a yes. Email text is shown as plain text only, so
// nothing inside a vendor's email can run or load anything.
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { clock, showDay } from "@/lib/dates";
import { askHousehold, useHousehold, type Draft, type Email, type InboxView } from "@/lib/household";

export default function Inbox() {
  const { data, error, isPending } = useHousehold<InboxView>("view_inbox");
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");

  const decide = async (name: string, input: unknown, done: string) => {
    setBusy(true);
    setNote("");
    setProblem("");
    try {
      await askHousehold(name, input);
      setNote(done);
    } catch (e) {
      setProblem((e as Error).message);
    }
    await client.invalidateQueries({ queryKey: ["household"] });
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-6">
      <h1 className="text-lg font-semibold">Inbox</h1>
      {data ? <p className="pb-6 text-muted-foreground">{data.mail ? `Connected to ${data.mail.address}. Only emails from your vendors' saved addresses are shown.${data.mail.checkedAt ? ` Checked ${time(data.mail.checkedAt)}.` : ""}` : "Gmail isn't connected, so nothing can be sent and no new emails come in from it."}</p> : null}
      {data?.mail?.problem ? <p role="alert" className="pb-4 text-destructive">Gmail couldn't be checked. {data.mail.problem}</p> : null}
      <div aria-live="polite">{note ? <p className="pb-4">{note}</p> : null}</div>
      {problem || error ? <p role="alert" className="pb-4 text-destructive">{problem || error?.message}</p> : null}
      {isPending && !error ? <p className="text-muted-foreground">Opening the inbox…</p> : null}
      {data ? (
        <div className="space-y-10">
          <Group title="Drafts waiting for you" empty="No drafts are waiting.">
            {data.drafts.map((d) => (
              <DraftCard key={d.id} draft={d}>
                {data.canApprove ? (
                  <>
                    {data.mail ? <Button size="sm" disabled={busy} onClick={() => void decide("decide_message", { messageId: d.id, approve: true, version: d.version }, `Sent to ${d.vendor ?? d.address}: "${d.subject}".`)}>Approve and send</Button> : null}
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("decide_message", { messageId: d.id, approve: false }, `Rejected: "${d.subject}".`)}>Reject</Button>
                  </>
                ) : <p className="text-sm">Only the manager can approve this.</p>}
              </DraftCard>
            ))}
          </Group>
          {data.unsure.length ? (
            <Group title="Sent or not? Gmail didn't say" empty="">
              {data.unsure.map((m) => (
                <article key={m.id} className="rounded-lg border border-destructive p-4">
                  <h3 className="break-words font-semibold">{m.subject}</h3>
                  <p className="break-words py-2 text-sm">To {m.vendor ?? m.address}. It won't be sent again by itself. If a copy is found in Gmail's Sent folder, it is marked as sent.</p>
                  {data.canApprove ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("redraft_message", { messageId: m.id }, `Checked the Sent folder for "${m.subject}".`)}>Check now</Button> : null}
                </article>
              ))}
            </Group>
          ) : null}
          <Group title="Vendor emails to sort" empty="No emails are waiting.">
            {data.emails.map((m) => (
              <EmailCard key={m.id} email={m}>
                <Button size="sm" disabled={busy} onClick={() => void decide("triage_message", { messageId: m.id, accept: true }, `Ticket opened: "${m.subject}".`)}>Open a ticket</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("triage_message", { messageId: m.id, accept: false }, `Dismissed: "${m.subject}".`)}>Dismiss</Button>
              </EmailCard>
            ))}
          </Group>
          {data.sent.length ? (
            <section>
              <h2 className="pb-3 font-semibold">Recently sent</h2>
              <ul className="space-y-2">{data.sent.map((m) => <li key={m.id} className="break-words">{m.subject} <span className="text-sm text-muted-foreground">to {m.vendor ? `${m.vendor} (${m.address})` : m.address}, {time(m.at)}</span></li>)}</ul>
            </section>
          ) : null}
          {data.canApprove ? <Addresses vendors={data.vendors} busy={busy} onSave={(vendorId, email, name) => decide("save_vendor_email", { vendorId, email }, `Saved: ${name} uses ${email}.`)} /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Emails are read from, and sent to, only the addresses kept here. */
function Addresses({ vendors, busy, onSave }: { vendors: InboxView["vendors"]; busy: boolean; onSave: (vendorId: string, email: string, name: string) => Promise<void> }) {
  const [vendorId, setVendorId] = useState("");
  const [email, setEmail] = useState("");
  const vendor = vendors.find((v) => v.id === vendorId);
  const field = "h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-foreground";
  return (
    <details>
      <summary className="cursor-pointer font-semibold">Vendor email addresses</summary>
      <form className="grid gap-3 pt-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (vendor) void onSave(vendor.id, email.trim(), vendor.name); }}>
        <label>Vendor
          <select className={field} value={vendorId} onChange={(e) => { setVendorId(e.target.value); setEmail(vendors.find((v) => v.id === e.target.value)?.email ?? ""); }}>
            <option value="">Choose one</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        <label>Email address<input type="email" required className={field} value={email} disabled={!vendor} onChange={(e) => setEmail(e.target.value)} /></label>
        <div><Button type="submit" size="sm" disabled={busy || !vendor || !email.trim() || email.trim() === vendor.email}>Save address</Button></div>
      </form>
    </details>
  );
}

function Group({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h2 className="pb-3 font-semibold">{title}</h2>
      {children.length ? <div className="space-y-4">{children}</div> : <p className="text-muted-foreground">{empty}</p>}
    </section>
  );
}

const time = (at: string) => `${showDay(at.slice(0, 10), { month: "short", day: "numeric" })}, ${clock(Number(at.slice(11, 13)) * 60 + Number(at.slice(14)))}`;

function EmailCard({ email, children }: { email: Email; children: ReactNode }) {
  const facts = [email.details?.proposedDate && `Date mentioned: ${email.details.proposedDate}`, email.details?.amount && `Amount mentioned: ${email.details.amount}`].filter(Boolean);
  return (
    <article className="rounded-lg border border-border p-4">
      <h3 className="break-words font-semibold">{email.subject}</h3>
      <p className="break-words text-sm text-muted-foreground">
        {email.knownSender && email.vendor ? `${email.vendor} (${email.address})` : `${email.address}, sender not confirmed`} · {time(email.at)}
      </p>
      {email.paymentWarning ? <p className="mt-3 rounded-md border border-destructive p-3 text-sm"><strong>Check before paying.</strong> This email talks about payment details. Call the vendor on a number you already have.</p> : null}
      <p className="whitespace-pre-wrap break-words py-3">{email.body}</p>
      {email.visits.length ? (
        <div className="pb-3 text-sm">
          <p className="font-medium">Visits with {email.vendor}</p>
          <ul>{email.visits.map((v) => <li key={v.id}>{v.past ? "Last: " : "Booked: "}{v.title}, {time(v.at)}</li>)}</ul>
        </div>
      ) : null}
      {facts.length ? <p className="pb-3 text-sm text-muted-foreground">Read from the email: {facts.join(" · ")}</p> : null}
      <div className="flex flex-wrap gap-2">{children}</div>
    </article>
  );
}

function DraftCard({ draft, children }: { draft: Draft; children: ReactNode }) {
  return (
    <article className="rounded-lg border border-border p-4">
      <h3 className="break-words font-semibold">{draft.subject}</h3>
      <p className="break-words text-sm text-muted-foreground">To {draft.vendor ? `${draft.vendor} (${draft.address})` : draft.address}{draft.ticket ? ` · ${draft.ticket}` : ""}</p>
      <p className="whitespace-pre-wrap break-words py-3">{draft.body}</p>
      {draft.problem ? <p role="alert" className="pb-3 text-sm text-destructive">{draft.problem}</p> : null}
      {draft.reason ? <p className="pb-3 text-sm text-muted-foreground">Why: {draft.reason}</p> : null}
      <div className="flex flex-wrap gap-2">{children}</div>
    </article>
  );
}
