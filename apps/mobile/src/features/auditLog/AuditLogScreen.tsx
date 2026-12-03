import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { AUDIT_LOG_TEXTS, auditLogFailureText, type AuditLog, type AuditLogFailure } from '@discordia/core';
import { AuditLogEntryRow } from './AuditLogEntryRow';

function FailureBanner({ failure, onRetry }: { failure: AuditLogFailure; onRetry?: () => void }) {
  return (
    <View className="flex-row items-center px-4 py-2" style={{ gap: 12 }}>
      <Text accessibilityRole="alert" className="text-[#ed4245] text-sm flex-1">
        {auditLogFailureText(failure)}
      </Text>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text className="text-white font-semibold underline">{AUDIT_LOG_TEXTS.retry}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/**
 * The moderation audit log of a server. The data is core's `useAuditLog`, owned by the route.
 *
 * New entries come in on top. The list keeps the position of whoever scrolled down, and whoever is
 * at the top sees them appear: `maintainVisibleContentPosition` with a small threshold.
 */
export function AuditLogScreen({ log }: { log: AuditLog }) {
  const { entries, loading, failure, hasMore, loadingMore, loadMoreFailure, loadMore, retry } = log;
  const retriable = failure === 'network' || failure === 'service';

  return (
    <FlatList
      testID="audit-log-list"
      className="flex-1 bg-[#36393f]"
      data={failure && entries.length === 0 ? [] : entries}
      keyExtractor={(entry) => entry.id}
      maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 40 }}
      onEndReached={() => {
        if (hasMore && !loadingMore && !loadMoreFailure) loadMore();
      }}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={failure ? <FailureBanner failure={failure} onRetry={retriable ? retry : undefined} /> : null}
      ListEmptyComponent={
        failure ? null : loading ? (
          <ActivityIndicator className="mt-4" color="#7289da" accessibilityLabel={AUDIT_LOG_TEXTS.loading} />
        ) : (
          <Text className="text-[#99aab5] text-sm px-4 py-3">{AUDIT_LOG_TEXTS.empty}</Text>
        )
      }
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator className="my-3" color="#7289da" accessibilityLabel={AUDIT_LOG_TEXTS.loadingMore} />
        ) : loadMoreFailure ? (
          <FailureBanner failure={loadMoreFailure} onRetry={retry} />
        ) : null
      }
      renderItem={({ item }) => <AuditLogEntryRow entry={item} />}
    />
  );
}
