'use client';

import React, { useEffect, useState } from 'react';
import { RestaurantSettingsView } from '@/components/settings/RestaurantSettingsView';

export const dynamic = 'force-dynamic';

export default function HotelRestaurantSettingsPage() {
  const [restaurantCode, setRestaurantCode] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetch('/api/setup/properties') // was /api/properties, which does not exist
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data)) {
          const rst = data.data.find((p: any) => p.type === 'RESTAURANT');
          if (rst?.code) setRestaurantCode(rst.code);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <RestaurantSettingsView
      backHref="/hotel/pos"
      printersHref="/hotel/settings/printers"
      title="Restaurant Settings"
      propertyCodeOverride={restaurantCode}
      hiddenTabs={['subscription', 'printers', 'whatsapp']}
    />
  );
}
