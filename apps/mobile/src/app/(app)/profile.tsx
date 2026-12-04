import { useState } from 'react';
import { ProfileScreen } from '@/features/profile';
import { PlatformStatusModal } from '@/features/incidents/PlatformStatusModal';

export default function ProfileRoute() {
  const [platformStatusOpen, setPlatformStatusOpen] = useState(false);

  return (
    <>
      <ProfileScreen onOpenPlatformStatus={() => setPlatformStatusOpen(true)} />
      <PlatformStatusModal visible={platformStatusOpen} onClose={() => setPlatformStatusOpen(false)} />
    </>
  );
}
