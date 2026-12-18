'use client';

import { useTranslations } from 'next-intl';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from './combobox';
import { cn } from '@/lib/utils';

export type ChoiceItem = { value: string; label: string; disabled?: boolean };
type ChoiceProps = { id: string; name?: string; items: readonly ChoiceItem[]; disabled?: boolean; describedBy?: string; className?: string };

export function Choice({ id, name, items, disabled, describedBy, className, value, defaultValue, onChange }: ChoiceProps & {
  value?: string; defaultValue?: string; onChange?: (value: string) => void;
}) {
  return (
    <Select name={name} value={value} defaultValue={defaultValue} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} aria-describedby={describedBy} className={cn('w-full min-w-0 bg-card', className)}><SelectValue /></SelectTrigger>
      <SelectContent position="popper">
        {items.map((item) => <SelectItem key={item.value} value={item.value} disabled={item.disabled}>{item.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function SearchChoice({ id, name, items, disabled, describedBy, className, value, onChange }: ChoiceProps & { value: string; onChange: (value: string) => void }) {
  const t = useTranslations('Common');
  return (
    <Combobox items={items} value={items.find((item) => item.value === value) ?? null} name={name}
      itemToStringLabel={(item) => item.label} itemToStringValue={(item) => item.value} disabled={disabled}
      onValueChange={(item) => onChange(item?.value ?? '')}>
      <ComboboxInput id={id} aria-describedby={describedBy} disabled={disabled} className={cn('min-w-0 bg-card', className)} placeholder={t('searchOptions')} />
      <ComboboxContent>
        <ComboboxEmpty>{t('noOptions')}</ComboboxEmpty>
        <ComboboxList>{(item: ChoiceItem) => <ComboboxItem key={item.value} value={item} disabled={item.disabled}>{item.label}</ComboboxItem>}</ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
