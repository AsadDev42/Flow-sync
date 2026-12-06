import type { ReactNode } from "react";

export type StartHereArt = "project" | "team" | "access" | "tasks" | "review" | "chat" | "files" | "calendar" | "tools";

const art: Record<StartHereArt, ReactNode> = {
  project: <>
    <path d="M12 13v-2a2 2 0 0 1 2-2h8l3 3h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2Z" className="fill-primary/15 stroke-primary/60" />
    <rect x="9" y="15" width="33" height="18" rx="4" className="fill-card stroke-primary/70" />
    <path d="M15 21h8m-8 5h13" className="stroke-primary/70" />
    <circle cx="35" cy="23.5" r="2.75" className="fill-primary/75" stroke="none" />
  </>,
  team: <>
    <circle cx="33" cy="15" r="4" className="fill-primary/25 stroke-primary/70" />
    <path d="M28 28v-3a5 5 0 0 1 5-5h1a5 5 0 0 1 5 5v3Z" className="fill-primary/15 stroke-primary/65" />
    <circle cx="19.5" cy="13.5" r="5" className="fill-card stroke-primary/80" />
    <path d="M10 29v-3a7.5 7.5 0 0 1 7.5-7.5h4a7.5 7.5 0 0 1 7.5 7.5v3a1 1 0 0 1-1 1H11a1 1 0 0 1-1-1Z" className="fill-card stroke-primary/80" />
    <path d="M15.5 26h8" className="stroke-primary/45" />
  </>,
  access: <>
    <rect x="10" y="10" width="22" height="21" rx="4" className="fill-card stroke-primary/45" />
    <path d="M15 17h11m-11 5h7m-7 5h4" className="stroke-primary/60" />
    <path d="m33 14 9 3v6c0 4-3.2 7.2-9 10-5.8-2.8-9-6-9-10v-6Z" className="fill-card stroke-primary/85" />
    <path d="m29.5 23 2.4 2.4 4.7-5" className="stroke-primary" />
  </>,
  tasks: <>
    <rect x="13" y="8" width="26" height="24" rx="4" className="fill-card stroke-primary/75" />
    <path d="m18 15 2 2 3-3m-5 9 2 2 3-3m4-6h7m-7 8h7" className="stroke-primary/80" />
    <path d="M8 14v12m0 2v1" className="stroke-primary/35" />
  </>,
  review: <>
    <rect x="11" y="9" width="24" height="23" rx="4" className="fill-card stroke-primary/65" />
    <path d="M16 15h13m-13 5h8m-8 5h5" className="stroke-primary/65" />
    <circle cx="33" cy="25" r="7.5" className="fill-card stroke-primary/85" />
    <path d="m30.5 25 1.8 1.8 3.5-3.6" className="stroke-primary" />
  </>,
  chat: <>
    <path d="M21 21h18a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-3v3l-4-3H21a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Z" className="fill-primary/15 stroke-primary/60" />
    <path d="M12 10h18a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H18l-5 4v-4h-1a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4Z" className="fill-card stroke-primary/80" />
    <path d="M14 16h13m-13 3h7" className="stroke-primary/65" />
  </>,
  files: <>
    <rect x="11" y="10" width="23" height="21" rx="4" className="fill-primary/15 stroke-primary/60" />
    <rect x="17" y="7" width="22" height="26" rx="4" className="fill-card stroke-primary/80" />
    <path d="M22 15h12m-12 5h12m-12 5h8" className="stroke-primary/70" />
  </>,
  calendar: <>
    <rect x="10" y="11" width="31" height="22" rx="4" className="fill-card stroke-primary/80" />
    <path d="M10 18h31m-23-9v5m15-5v5" className="stroke-primary/80" />
    <rect x="22" y="22" width="7" height="7" rx="2" className="fill-primary/30" stroke="none" />
    <path d="M15 25.5h3m15 0h3" className="stroke-primary/55" />
  </>,
  tools: <>
    <path d="M17 16h17m-17 11h17m-9-11v11" className="stroke-primary/65" />
    <rect x="9" y="11" width="11" height="10" rx="3" className="fill-card stroke-primary/80" />
    <rect x="31" y="11" width="11" height="10" rx="3" className="fill-card stroke-primary/80" />
    <rect x="19" y="23" width="13" height="10" rx="3" className="fill-card stroke-primary/80" />
    <circle cx="25.5" cy="28" r="1.5" className="fill-primary/80" stroke="none" />
  </>,
};

export function StartHereIllustration({ kind }: { kind: StartHereArt }) {
  return (
    <svg viewBox="0 0 50 40" width="50" height="40" aria-hidden="true" focusable="false"
      data-start-guide-art={kind}
      className="pointer-events-none h-9 w-11 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:-translate-y-0.5 motion-safe:group-active:scale-95"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <rect x="2" y="2" width="46" height="36" rx="10" className="fill-primary/[0.09] group-hover:fill-primary/15 group-focus-visible:fill-primary/15" />
      {art[kind]}
    </svg>
  );
}
