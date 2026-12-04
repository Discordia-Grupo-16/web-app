import { useMemo } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { MODERATE_MEMBERS, NONE, REPORT_TEXTS, hasPermission, useReportGroups } from '@discordia/core';
import { ReportsScreen } from '@/features/reports';
import { useRoles } from '@/features/roles';
import { useServerDetails } from '@/features/servers';
import { reportSource } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

// The moderators' screen of pending reports (Reportar mensaje o usuario). Losing MODERATE_MEMBERS
// with it open hides the list: the permission notice reloads the server.
export default function ReportsRoute() {
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const { server } = useServerDetails(serverId);
  const canModerate = server !== null && hasPermission(server?.my_permissions ?? NONE, MODERATE_MEMBERS);
  const reports = useReportGroups({ source: reportSource, serverId, enabled: canModerate });
  // For the role mentions in the reported messages.
  const { roles } = useRoles(canModerate ? serverId : undefined);
  useLiveRefresh({ resources: ['reports'], serverId, refresh: reports.reload });

  const channelNames = useMemo(
    () => new Map((server?.channels ?? []).map((channel) => [channel.id, channel.name])),
    [server?.channels],
  );

  if (server === null) {
    return (
      <View className="flex-1 items-center justify-center bg-[#36393f]">
        <ActivityIndicator color="#7289da" />
      </View>
    );
  }
  if (!canModerate) {
    return (
      <View className="flex-1 bg-[#36393f] p-4">
        <Text className="text-[#99aab5] text-sm">{REPORT_TEXTS.forbidden}</Text>
      </View>
    );
  }
  return <ReportsScreen reports={reports} channelNames={channelNames} roles={roles} />;
}
