'use client';

import { Dialog } from 'radix-ui';
import { SheetPopupHost } from './sheet';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createContext, type ReactNode, useContext, useRef, useState } from 'react';
import { Button } from './button';

const Dismiss = createContext<() => void>(() => {});
export const useDismissAction = () => useContext(Dismiss);

export function ActionDialog({
  label,
  children,
  open,
  onOpenChange,
  primary,
  wide,
  busy,
  trigger,
  external,
  compact,
}: {
  label: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
  compact?: boolean;
  external?: boolean;
  primary?: boolean;
  wide?: boolean;
  busy?: boolean;
  trigger?: ReactNode;
}) {
  const t = useTranslations('Common');
  const origin = useRef<HTMLElement | null>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  function toggle(value: boolean) {
    if (busy) return;
    setVisible(value);
    onOpenChange?.(value);
  }
  return (
    <Dialog.Root open={open ?? visible} onOpenChange={toggle}>
      {!external && (
        <Dialog.Trigger asChild>
          <Button
            type="button"
            className="w-fit max-w-full whitespace-normal"
            title={label}
            size={compact ? 'icon' : 'sm'}
            variant={compact ? 'ghost' : primary ? 'default' : 'outline'}
            aria-label={label}
          >
            {trigger ?? label}
          </Button>
        </Dialog.Trigger>
      )}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs" />
        <Dialog.Content
          onOpenAutoFocus={() => {
            if (external && document.activeElement instanceof HTMLElement) origin.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            if (external && origin.current?.isConnected) {
              event.preventDefault();
              origin.current.focus();
            }
          }}
          aria-describedby={undefined}
          className={`fixed inset-0 z-45 m-auto grid h-fit max-h-[92dvh] grid-cols-[minmax(0,1fr)] w-[calc(100%-1.5rem)] grid-rows-[auto_minmax(0,1fr)] rounded-2xl border bg-card text-card-foreground shadow-xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
        >
          <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
            <Dialog.Title className="min-w-0 text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
              {label}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={t('close')}>
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-w-0 overflow-y-auto overscroll-contain scroll-py-6 p-3 sm:p-5">
            <SheetPopupHost.Provider value={host}>
              <Dismiss.Provider value={() => toggle(false)}>{children}</Dismiss.Provider>
            </SheetPopupHost.Provider>
          </div>
          <div ref={setHost} className="contents" />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
