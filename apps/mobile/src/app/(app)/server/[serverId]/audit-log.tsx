import { ActivityIndicator, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { AUDIT_LOG_TEXTS, NONE, VIEW_AUDIT_LOG, hasPermission, useAuditLog } from '@discordia/core';
import { AuditLogScreen } from '@/features/auditLog';
import { HOME_ROUTE } from '@/features/auth/returnTo';
import { useServerDetails } from '@/features/servers';
import { auditLogSource } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

// The moderation audit log of a server. Losing VIEW_AUDIT_LOG with it open hides it: the
// permission notice reloads the server, and a 403 reloads it too. A server that is gone goes home.
export default function AuditLogRoute() {
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const router = useRouter();
  const { server, reload } = useServerDetails(serverId);
  const canView = server !== null && hasPermission(server?.my_permissions ?? NONE, VIEW_AUDIT_LOG);
  const log = useAuditLog({
    source: auditLogSource,
    serverId,
    enabled: canView,
    onAccessLost: reload,
    onServerGone: () => router.replace(HOME_ROUTE as Href),
  });
  useLiveRefresh({ resources: ['auditLog'], serverId, refresh: log.refresh });

  if (server === null) {
    return (
      <View className="flex-1 items-center justify-center bg-[#36393f]">
        <ActivityIndicator color="#7289da" />
      </View>
    );
  }
  if (!canView) {
    return (
      <View className="flex-1 bg-[#36393f] p-4">
        <Text className="text-[#99aab5] text-sm">{AUDIT_LOG_TEXTS.forbidden}</Text>
      </View>
    );
  }
  return <AuditLogScreen log={log} />;
}
