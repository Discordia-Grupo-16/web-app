import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import type { Role } from '@discordia/api';
import {
  REPORT_TEXTS,
  authorView,
  reportListFailureText,
  useAuth,
  useMentionNames,
  usePublicProfiles,
  type ReportGroups,
} from '@discordia/core';
import { ReportGroupCard } from './ReportGroupCard';

interface Props {
  reports: ReportGroups;
  /** The server's channels, to name the channel of each message. */
  channelNames: ReadonlyMap<string, string>;
  /** The server's roles, to name the role mentions in the reported messages. */
  roles?: readonly Pick<Role, 'id' | 'name'>[];
}

/** The moderators' screen of pending reports. The data is core's `useReportGroups`, owned by the route. */
export function ReportsScreen({ reports, channelNames, roles }: Props) {
  const { user } = useAuth();
  const { groups, loading, failure, hasMore, loadingMore, loadMore, reload, review, reviewing, reviewFailure } = reports;

  const userIds = useMemo(
    () => [
      ...new Set(
        groups.flatMap((group) =>
          group.type === 'user'
            ? [group.userId, ...group.reports.map((r) => r.reporterId)]
            : [
                ...(group.authorId ? [group.authorId] : []),
                ...group.versions.flatMap((v) => v.reports.map((r) => r.reporterId)),
                ...group.notFound.map((r) => r.reporterId),
                ...group.uncaptured.map((r) => r.reporterId),
              ],
        ),
      ),
    ],
    [groups],
  );
  const profiles = usePublicProfiles(userIds);
  const contents = useMemo(
    () => groups.flatMap((group) => (group.type === 'message' ? group.versions.map((version) => version.content) : [])),
    [groups],
  );
  const mentionNames = useMentionNames(contents, roles, user);
  const nameOf = (userId: string) => authorView(userId, user, profiles.get(userId)).name;

  if (failure === 'forbidden') {
    return (
      <View className="flex-1 bg-[#36393f] p-4">
        <Text className="text-[#99aab5] text-sm">{REPORT_TEXTS.forbidden}</Text>
      </View>
    );
  }

  return (
    <FlatList
      className="flex-1 bg-[#36393f]"
      contentContainerStyle={{ padding: 12, gap: 12 }}
      data={groups}
      keyExtractor={(group) => group.key}
      onEndReached={() => {
        if (hasMore && !loadingMore) loadMore();
      }}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        failure ? (
          <View className="flex-row items-center" style={{ gap: 12 }}>
            <Text accessibilityRole="alert" className="text-[#ed4245] text-sm flex-1">
              {reportListFailureText(failure)}
            </Text>
            <TouchableOpacity onPress={reload} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text className="text-white font-semibold underline">{REPORT_TEXTS.retry}</Text>
            </TouchableOpacity>
          </View>
        ) : null
      }
      ListEmptyComponent={
        failure ? null : loading ? (
          <ActivityIndicator color="#7289da" accessibilityLabel={REPORT_TEXTS.loading} />
        ) : (
          <Text className="text-[#99aab5] text-sm">{REPORT_TEXTS.empty}</Text>
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color="#7289da" /> : null}
      renderItem={({ item }) => (
        <ReportGroupCard
          group={item}
          nameOf={nameOf}
          mentionNames={mentionNames}
          channelName={item.type === 'message' ? (channelNames.get(item.channelId) ?? null) : null}
          reviewing={reviewing.has(item.key)}
          reviewError={
            reviewFailure?.key !== item.key
              ? null
              : reviewFailure.failure === 'service'
                ? REPORT_TEXTS.reviewService
                : reportListFailureText(reviewFailure.failure)
          }
          onReview={() => void review(item)}
        />
      )}
    />
  );
}
