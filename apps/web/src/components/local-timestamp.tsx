'use client';

import { useFormatter } from 'next-intl';
import { useSyncExternalStore } from 'react';

const subscribeToDeviceTimeZone = () => () => undefined;
const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => 'UTC';

export function LocalTimestamp({ value, configuredTimeZone }: { value: string; configuredTimeZone?: string }) {
  const format = useFormatter();
  const localTimeZone = useSyncExternalStore(subscribeToDeviceTimeZone, deviceTimeZone, serverTimeZone);
  return <time dateTime={value}>{format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short', timeZone: configuredTimeZone ?? localTimeZone })}</time>;
}
