'use client';

import { useParams } from 'next/navigation';
import { RestaurantSettingsView } from '@/components/settings/RestaurantSettingsView';

export default function SettingsPage() {
  const params = useParams();
  const propertyCode = params?.propertyCode as string | undefined;
  const p = propertyCode ? `/${propertyCode}` : '';

  return (
    <RestaurantSettingsView
      backHref={p ? `${p}/operations` : '/operations'}
      printersHref={p ? `${p}/settings/printers` : '/settings/printers'}
      title="Restaurant Settings"
    />
  );
}
