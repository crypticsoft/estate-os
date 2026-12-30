// Setting the home up: seven groups of questions, done in any order, in one sitting or several.
import { IconChevronLeft, IconCircle, IconCircleCheck, IconCircleHalf2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { useSave } from "@/components/form";
import { questionForm } from "@/components/setup/Groups";
import { Progress } from "@/components/setup/Progress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useHousehold, type BindersView, type SetupQuestion, type SetupView } from "@/lib/household";
import { answeredText, groupProgress, QUESTION_TEXT } from "@/lib/setup";

const MARK = { done: [IconCircleCheck, "Done"], part: [IconCircleHalf2, "Started"], new: [IconCircle, "Not started"] } as const;

export default function Setup() {
  const { data, error, isPending } = useHousehold<SetupView>("view_setup");
  const binder = useHousehold<BindersView>("view_binders").data;
  const [params] = useSearchParams();
  const group = data?.groups.find((g) => g.key === params.get("group"));
  const client = useQueryClient();
  const navigate = useNavigate();
  const { busy, problem, save } = // Wait for the fresh answer first, or the app still thinks the home is new and comes straight back.
  useSave(() => void client.invalidateQueries({ queryKey: ["household"] }).then(() => navigate("/today")));

  return (
    <div className="mx-auto max-w-2xl p-4 md:p-6">
      {group ? <Link to="/setup" className="inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><IconChevronLeft className="size-4" aria-hidden />Setup</Link> : null}
      <header className="flex flex-wrap items-start gap-3 pb-4">
        <h1 className="me-auto min-w-0 break-words text-2xl font-semibold">{group ? group.name : data ? `Set up ${data.home}` : "Set up your home"}</h1>
        {data && !group ? <Button variant="outline" size="sm" disabled={busy} onClick={() => (data.canEdit ? void save("answer_setup", { question: "later", answer: "skipped" }) : navigate("/today"))}>Finish later</Button> : null}
      </header>
      {error || problem ? <p role="alert" className="pb-4 text-destructive">{error?.message ?? problem}</p> : null}
      {isPending && !error ? <p className="text-muted-foreground">Opening setup…</p> : null}
      {data && !group ? (
        <>
          <Progress done={data.done} total={data.total} />
          <Card className="mt-4">
            <ul className="divide-y divide-border">
              {data.groups.map((g) => {
                const { summary, state, button } = groupProgress(g);
                const [Mark, said] = MARK[state];
                return (
                  <li key={g.key} className="flex items-center gap-3 px-4 py-3">
                    <Mark className="size-5 shrink-0 text-muted-foreground" role="img" aria-label={said} />
                    <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                      <p className="break-words font-medium sm:w-40 sm:shrink-0">{g.name}</p>
                      <p className="break-words text-sm text-muted-foreground">{summary}</p>
                    </div>
                    <Button asChild size="sm" variant={state === "done" ? "ghost" : "outline"}><Link to={`/setup?group=${g.key}`} aria-label={`${button} ${g.name}`}>{button}</Link></Button>
                  </li>
                );
              })}
            </ul>
          </Card>
          <p className="pt-3 text-sm text-muted-foreground">Do these in any order. Nothing here blocks the rest of the app.</p>
        </>
      ) : null}
      {data && group ? (
        <>
          <p className="pb-3 text-sm text-muted-foreground">{answeredText(data)}. Skip anything you want asked again later.</p>
          <ul key={group.key} className="space-y-3">
            {group.questions.map((q) => <Question key={q.key} q={q} canEdit={data.canEdit} binder={binder} />)}
          </ul>
          <div className="pt-4"><Button asChild variant="outline" size="sm"><Link to="/setup">Back to all groups</Link></Button></div>
        </>
      ) : null}
    </div>
  );
}

function Question({ q, canEdit, binder }: { q: SetupQuestion; canEdit: boolean; binder: BindersView | undefined }) {
  const text = QUESTION_TEXT[q.key]!;
  // Open until it is answered. Kept as it was after that, so a save doesn't close the form under you.
  const [open, setOpen] = useState(q.state === "open" || q.key === "warranty");
  return (
    <li className="rounded-xl border border-border p-4">
      <p className="break-words font-medium">{text.ask}</p>
      <p className="text-sm text-muted-foreground">{q.state === "answered" ? "Answered" : q.state === "none" ? "Don't have" : q.state === "skipped" ? "Skipped for now" : "Not answered yet"}</p>
      <div className="flex flex-wrap items-center gap-2 pt-2">
        {canEdit && !open && q.key !== "covered" ? <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{q.state === "answered" ? "Add more" : "Answer now"}</Button> : null}
      </div>
      {canEdit && open && binder ? questionForm(q.key, binder) : null}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
        <Passing q={q} canEdit={canEdit} />
      </div>
    </li>
  );
}

/** "Skip" asks again later. "Don't have" stops asking. */
export function Passing({ q, canEdit }: { q: SetupQuestion; canEdit: boolean }) {
  const client = useQueryClient();
  const { busy, problem, save } = useSave(() => void client.invalidateQueries({ queryKey: ["household"] }));
  const set = (answer: "skipped" | "none" | null) => void save("answer_setup", { question: q.key, answer }, undefined, true);
  if (!canEdit || q.state === "answered") return null;
  return (
    <>
      {q.state === "open" ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => set("skipped")}>Skip</Button> : null}
      {q.state !== "none" ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => set("none")}>Don't have</Button> : <Button size="sm" variant="ghost" disabled={busy} onClick={() => set(null)}>Ask me again</Button>}
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
    </>
  );
}
