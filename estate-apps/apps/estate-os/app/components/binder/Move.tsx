// Filing something under another category. A vehicle stays one: its mileage and VIN only make sense there.
import { useQueryClient } from "@tanstack/react-query";

import { useSave } from "@/components/form";
import { Button } from "@/components/ui/button";
import { AMBER } from "@/components/binder/Row";

export function useMove() {
  const client = useQueryClient();
  return useSave(() => void client.invalidateQueries({ queryKey: ["household"] }));
}

export function MoveRoof({ id, name }: { id: string; name: string }) {
  const { busy, problem, save } = useMove();
  return (
    <>
      <Button size="sm" variant="outline" className={AMBER} disabled={busy} aria-label={`Move ${name} to House & Yard`} onClick={() => void save("move_record", { assetId: id, type: "area", template: "roof" })}>Move to House & Yard</Button>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
    </>
  );
}
