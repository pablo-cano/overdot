import { Check } from 'lucide-react';
export function AtlasSteps({
  labels,
  current,
  completed = false,
}: {
  labels: string[];
  current: number;
  completed?: boolean;
}) {
  return (
    <ol
      className={
        'grid gap-2 text-sm font-medium [overflow-wrap:anywhere] ' +
        (labels.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3')
      }
    >
      {labels.map((label, i) => {
        const done = i < current || completed;
        return (
          <li
            key={i}
            aria-current={i === current ? 'step' : undefined}
            className="grid min-w-0 content-start gap-1.5"
          >
            <span
              aria-hidden="true"
              className={
                'h-1 rounded-full ' + (done ? 'bg-emerald-500' : i === current ? 'bg-foreground' : 'bg-muted')
              }
            />
            <span className="flex items-start gap-1.5">
              {done ? (
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              ) : (
                <span aria-hidden="true" className="tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
              )}
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
