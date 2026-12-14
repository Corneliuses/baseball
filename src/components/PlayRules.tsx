import type { Play } from "@/lib/plays";

/// A play's rules as a numbered list, for the plays that have them. Renders
/// nothing for a play that is a set of moves rather than a way of moving, so
/// callers can drop it beside any `PlayAnimation` unconditionally.
///
/// Plain markup, no hooks: the playbook page renders it on the server and the
/// coach's picker renders it inside a client component.
export function PlayRules({ play }: { play: Play }) {
  if (!play.rules || play.rules.length === 0) {
    return null;
  }
  return (
    <div className="mb-4">
      <p className="text-sm font-semibold text-foreground">The rules</p>
      <ol className="mt-2 space-y-2">
        {play.rules.map((rule, index) => (
          <li key={rule} className="flex gap-3 text-sm text-foreground">
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
            >
              {index + 1}
            </span>
            <span className="pt-0.5">{rule}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
