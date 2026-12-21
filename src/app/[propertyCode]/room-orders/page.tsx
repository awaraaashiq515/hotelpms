'use client';

import React, { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useSidebar } from '@/context/sidebar-context';
import { RoomOrderFullPageView } from '@/components/hotel/pos/RoomOrderFullPageView';

export const dynamic = 'force-dynamic';

export default function PropertyRoomOrdersPage() {
  const params = useParams();
  const propertyCode = params?.propertyCode as string | undefined;
  const basePath = propertyCode ? `/${propertyCode}` : '/hotel/pos';
  const { setOpen } = useSidebar();

  useEffect(() => {
    const raf = requestAnimationFrame(() => setOpen(false));
    return () => {
      cancelAnimationFrame(raf);
      setOpen(true);
    };
  }, [setOpen]);

  return (
    <RoomOrderFullPageView
      basePosPath={basePath}
      backPath={propertyCode ? `${basePath}/operations` : '/hotel'}
      tablesPath={propertyCode ? `${basePath}/operations/tables` : '/hotel/pos/tables'}
      propertyCode={propertyCode}
    />
  );
}
