import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export { Input } from './input';
export { Textarea } from './textarea';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label data-slot="label" className={cn('block text-sm font-semibold', className)} {...props} />;
}
