import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg data-slot="brand-mark" aria-hidden="true" focusable="false" viewBox="46 50 164 164" fill="none" className={cn('shrink-0 overflow-visible', className ?? 'size-8')}>
      <circle cx="128" cy="132" r="72" stroke="var(--theme-muted)" opacity=".24" strokeWidth="1.2" />
      <circle cx="128" cy="132" r="49" fill="var(--theme-primary)" />
      <g fill="var(--theme-primary-foreground)">
        <ellipse cx="116" cy="132" rx="7.4" ry="14" />
        <ellipse cx="140" cy="132" rx="7.4" ry="14" />
      </g>
      <circle cx="162.24" cy="68.69" r="8" fill="var(--theme-primary)" />
    </svg>
  );
}
