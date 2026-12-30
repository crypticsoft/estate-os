import { IconArrowBarToLeft, IconBook2, IconCalendar, IconHome, IconInbox, IconLayoutSidebarLeftCollapse, IconSettings, IconSun, IconUsers } from "@tabler/icons-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";

import ChiefOfStaff from "@/components/chief/ChiefOfStaff";
import { useHousehold, type InboxView, type SetupView } from "@/lib/household";
import { cn } from "@/lib/utils";

const PAGES = [
  { to: "/today", name: "Today", Icon: IconSun },
  { to: "/home", name: "Chief of Staff", short: "Chief", Icon: IconUsers },
  { to: "/calendar", name: "Calendar", Icon: IconCalendar },
  { to: "/inbox", name: "Inbox", Icon: IconInbox },
  { to: "/binder", name: "Binder", Icon: IconBook2 },
];

/** Whether a side is folded away, remembered in this browser. */
function useFolded(side: "menu" | "chief") {
  const [folded, setFolded] = useState(false);
  const key = `estate-os:folded-${side}`;
  // Read after the first draw, so the server's page and the browser's first one match.
  useEffect(() => { try { setFolded(localStorage.getItem(key) === "yes"); } catch { /* storage is off */ } }, [key]);
  const fold = (next: boolean) => {
    setFolded(next);
    try { localStorage.setItem(key, next ? "yes" : "no"); } catch { /* lasts until the page is closed */ }
  };
  return [folded, fold] as const;
}

/**
 * One Chief of Staff for the whole app: it fills the first page and sits beside the others. It is never
 * taken down when you change page, so a reply or an approval in progress isn't lost.
 */
export function Layout({ children }: { children: ReactNode }) {
  const path = useLocation().pathname, talking = path === "/home";
  // A new home opens on setup, until something is in it or it is left for later.
  const fresh = useHousehold<SetupView>("view_setup").data;
  const navigate = useNavigate();
  const toSetup = Boolean(fresh?.fresh && fresh.canEdit) && (path === "/today" || path === "/home");
  useEffect(() => { if (toSetup) navigate("/setup", { replace: true }); }, [toSetup, navigate]);
  const [chiefFolded, foldChief] = useFolded("chief");
  const [approvals, setApprovals] = useState(0);
  // On its own page the Chief of Staff is the page, so there is nothing to fold.
  const folded = chiefFolded && !talking;
  return (
    <div className="flex h-dvh flex-col-reverse bg-background text-foreground md:flex-row">
      <Navigation />
      {talking ? null : <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>}
      <section aria-label="Chief of Staff" className={cn("relative min-h-0", talking ? "min-w-0 flex-1" : "hidden shrink-0 border-s border-border lg:block", !talking && (folded ? "w-14" : "w-88"))}>
        {talking ? null : folded ? (
          <div className="flex flex-col items-center gap-2 py-4">
            <button type="button" className={cn(FOLD, "relative")} aria-label={approvals ? "Show Chief of Staff, approval needed" : "Show Chief of Staff"} title="Show Chief of Staff" onClick={() => foldChief(false)}>
              <IconArrowBarToLeft className="size-4" aria-hidden />
              {approvals ? <span className="absolute -end-1 -top-1 size-2.5 rounded-full bg-destructive" /> : null}
            </button>
            <IconUsers className="size-4 text-muted-foreground" aria-hidden />
          </div>
        ) : (
          // The grip on the panel's edge. The button in the header does the same for keyboards.
          <button type="button" tabIndex={-1} aria-hidden title="Hide Chief of Staff" onClick={() => foldChief(true)} className="group absolute -start-1.5 top-1/2 z-10 flex h-16 w-3 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card">
            <span className="h-9 w-1 rounded-full bg-muted-foreground/40 group-hover:bg-muted-foreground" />
          </button>
        )}
        {/* Kept while folded, so a reply or an approval in progress isn't lost. */}
        <div className={folded ? "hidden" : "h-full"}>
          <ChiefOfStaff folded={folded} onFold={talking ? undefined : () => foldChief(true)} onApprovals={setApprovals} />
        </div>
      </section>
    </div>
  );
}

const FOLD = "flex size-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-sidebar-accent hover:text-foreground";

/** The mark: a house drawn in one orange line. */
function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="size-7 shrink-0 text-orange-600 dark:text-orange-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19Z" />
      <path d="M9 20.5v-6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6" />
    </svg>
  );
}

function Navigation() {
  const { data } = useHousehold<InboxView>("view_inbox");
  const waiting = (data?.emails.length ?? 0) + (data?.drafts.length ?? 0);
  // Only the side menu folds. On a phone the pages are a bar along the bottom.
  const [folded, fold] = useFolded("menu");
  return (
    <nav aria-label="Pages" className={cn("flex shrink-0 border-t border-sidebar-border bg-sidebar text-sidebar-foreground md:flex-col md:gap-1 md:border-e md:border-t-0", folded ? "md:w-16 md:px-2 md:py-3" : "md:w-56 md:p-3")}>
      <div className={cn("hidden h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border md:flex", folded ? "-mx-2 -mt-3 mb-2 justify-center" : "-mx-3 -mt-3 mb-2 px-3")}>
        {folded ? (
          <button type="button" className="rounded-md p-1" aria-label="Show menu" title="Show menu" onClick={() => fold(false)}><Logo /></button>
        ) : (
          <>
            <Logo />
            <p className="me-auto truncate text-lg font-semibold tracking-tight text-foreground">Estate OS</p>
            <button type="button" className={FOLD} aria-label="Hide menu" title="Hide menu" onClick={() => fold(true)}><IconLayoutSidebarLeftCollapse className="size-4" aria-hidden /></button>
          </>
        )}
      </div>
      {folded ? null : (
        <p className="mb-1 hidden h-9 items-center gap-2.5 rounded-md border border-sidebar-border px-3 text-sm font-medium text-foreground md:flex">
          <IconHome className="size-4 shrink-0" aria-hidden /><span className="truncate">{data?.home ?? "\u00a0"}</span>
        </p>
      )}
      {PAGES.map(({ to, name, short, Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to !== "/binder"}
          title={folded ? name : undefined}
          className={({ isActive }) => cn("relative flex min-h-12 flex-1 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 text-xs hover:bg-sidebar-accent md:min-h-9 md:flex-none md:flex-row md:text-sm", folded ? "md:justify-center md:px-0" : "md:justify-start md:gap-3 md:px-3", isActive && "bg-sidebar-accent font-medium text-foreground")}
        >
          <Icon className="size-5 shrink-0 md:size-4" aria-hidden />
          {short ? <><span className="md:hidden" aria-hidden>{short}</span><span className={cn("sr-only", !folded && "md:not-sr-only")}>{name}</span></> : <span className={cn(folded && "md:sr-only")}>{name}</span>}
          {to === "/inbox" && waiting ? <span className={cn("rounded-full bg-primary px-2 text-xs text-primary-foreground", folded ? "md:absolute md:-end-0.5 md:-top-0.5 md:px-1.5 md:text-[10px]" : "md:ms-auto")} aria-label={`${waiting} waiting`}>{waiting}</span> : null}
        </NavLink>
      ))}
      <NavLink to="/setup" title={folded ? "Setup" : undefined} className={({ isActive }) => cn("mt-auto hidden min-h-11 border-t border-sidebar-border pt-2 items-center gap-3 rounded-md text-sm hover:bg-sidebar-accent md:flex", folded ? "justify-center" : "px-3", isActive && "bg-sidebar-accent font-medium text-foreground")}>
        <IconSettings className="size-4 shrink-0" aria-hidden /><span className={cn(folded && "sr-only")}>Setup</span>
      </NavLink>
    </nav>
  );
}
