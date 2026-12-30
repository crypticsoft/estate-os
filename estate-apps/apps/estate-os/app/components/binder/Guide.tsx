// Goes through the appliances one at a time. An answer, spoken or typed, fills that row of the form.
// Nothing is saved from here: the person checks the form and presses Save.
import { useState } from "react";

import { field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { appPath } from "@agent-native/core/client/api-path";
import { useDictation } from "@/lib/dictation";
import { readAnswer, type Heard } from "@/lib/heard";

export function Guide({ rows, onHeard, onClose }: { rows: { key: number; name: string }[]; onHeard: (key: number, heard: Heard) => void; onClose: () => void }) {
  // The list is fixed when it starts, so saving or ticking doesn't move the questions about.
  const [list] = useState(rows);
  const [at, setAt] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const voice = useDictation(setText);
  const row = list[at];

  const go = (to: number) => {
    voice.cancel();
    setAt(to);
    setText("");
    setResult("");
  };
  const fill = async () => {
    if (!row || !text.trim()) return;
    voice.cancel();
    setBusy(true);
    setResult("");
    let model: Record<string, unknown> | undefined;
    try {
      const answer = await fetch(appPath("/api/voice/appliance"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appliance: row.name, said: text.trim() }) });
      if (answer.ok) model = (await answer.json()) as Record<string, unknown>;
    } catch {
      // Read without the model, below.
    }
    const heard = readAnswer(text, model);
    onHeard(row.key, heard);
    const got = heard.have ? [heard.make || "no brand", heard.years ? `${heard.years} years old` : "no age", heard.note].filter(Boolean).join(", ") : "not ticked";
    setResult(`${row.name}: ${got}.${model ? "" : " The local model didn't answer, so type the brand below."}`);
    setBusy(false);
  };

  return (
    <section aria-label="One at a time" className="space-y-2 rounded-lg bg-muted p-3">
      {row ? (
        <>
          <p className="text-sm text-muted-foreground">{at + 1} of {list.length}</p>
          <p className="font-medium">{row.name}: do you have one? What brand, and about how old?</p>
          {voice.state === "needs-setup" ? (
            <div className="text-sm">
              <p>Your browser can turn speech into text with its own online service. In Chrome, that sends what the microphone hears to Google.{voice.canDownload ? " Or download its speech files once, and your voice stays on this device." : ""}</p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" size="sm" variant="outline" onClick={voice.useOnline}>Use online</Button>
                {voice.canDownload ? <Button type="button" size="sm" variant="outline" onClick={voice.download}>Download</Button> : null}
              </div>
            </div>
          ) : null}
          <input
            className={field}
            aria-label={`Your answer about the ${row.name}`}
            placeholder="Such as: Bosch, about three"
            maxLength={500}
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void fill(); } }}
          />
          <div className="flex flex-wrap gap-2">
            {voice.state === "ready" ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => voice.start("")}>Speak</Button> : null}
            {voice.state === "listening" ? <Button type="button" size="sm" variant="outline" onClick={voice.stop}>Stop listening</Button> : null}
            <Button type="button" size="sm" disabled={busy || !text.trim()} onClick={() => void fill()}>{busy ? "Reading…" : "Fill it in"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy || at === 0} onClick={() => go(at - 1)}>Back</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => go(at + 1)}>{result ? "Next" : "Skip"}</Button>
          </div>
          <p role="status" className="text-sm">{voice.state === "listening" ? `Listening.${voice.online ? " Your browser's online service is hearing this." : ""}` : voice.problem || result}</p>
        </>
      ) : <p role="status">That's all of them. Check the list below, then press Save. Nothing is saved yet.</p>}
      <Button type="button" size="sm" variant="ghost" onClick={() => { voice.cancel(); onClose(); }}>{row ? "Stop going through them" : "Close"}</Button>
    </section>
  );
}
