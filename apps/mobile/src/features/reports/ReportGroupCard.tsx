import { Text, TouchableOpacity, View } from 'react-native';
import { REPORT_TEXTS, mentionsAsText, type MentionNames, type ReportEntryView, type ReportGroupView } from '@discordia/core';
import { ReportAttachments } from './ReportAttachments';

interface Props {
  group: ReportGroupView;
  /** Names, resolved by the screen from identity. */
  nameOf: (userId: string) => string;
  /** Names for the mentions in the reported message, shown as @Name. */
  mentionNames: MentionNames;
  /** The channel's name, or null when it no longer exists. */
  channelName: string | null;
  reviewing: boolean;
  /** Why the last review of this card failed. */
  reviewError: string | null;
  onReview: () => void;
}

const formatTime = (date: string): string =>
  new Date(date).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="bg-[#36393f] rounded-md p-2.5">
      <Text className="text-[#8e9297] text-xs mb-1">{label}</Text>
      {children}
    </View>
  );
}

/** A pending group on the moderators' screen, with the same contents as on web. */
export function ReportGroupCard({ group, nameOf, mentionNames, channelName, reviewing, reviewError, onReview }: Props) {
  const isMessage = group.type === 'message';
  const reportedId = isMessage ? group.authorId : group.userId;
  const entries: ReportEntryView[] = isMessage
    ? [...group.versions.flatMap((v) => v.reports), ...group.notFound, ...group.uncaptured].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      )
    : group.reports;

  return (
    <View className="bg-[#2f3136] rounded-xl p-3.5" style={{ gap: 12 }}>
      <View>
        <Text className="text-sm">
          <Text className="text-[#202225] bg-[#b9bbbe] text-[10px] font-bold uppercase">
            {' '}
            {isMessage ? REPORT_TEXTS.typeMessage : REPORT_TEXTS.typeUser}{' '}
          </Text>
          <Text className="text-white font-bold"> {reportedId ? nameOf(reportedId) : REPORT_TEXTS.notFound}</Text>
        </Text>
        <Text className="text-[#b9bbbe] text-xs mt-0.5">
          {isMessage && channelName ? `${REPORT_TEXTS.inChannel(channelName)} · ` : ''}
          {REPORT_TEXTS.count(group.count)} · {formatTime(group.lastReportedAt)}
        </Text>
      </View>

      {isMessage &&
        group.versions.map((version, index) => (
          <Block
            key={version.editedAt ?? 'original'}
            label={`${index === 0 ? REPORT_TEXTS.originalVersion : REPORT_TEXTS.editedVersion} · ${REPORT_TEXTS.count(version.reports.length)}`}
          >
            {version.content !== '' && (
              <Text className="text-[#dcddde] text-sm">{mentionsAsText(version.content, mentionNames)}</Text>
            )}
            <ReportAttachments attachments={version.attachments} />
            {version.deletedAt && <Text className="text-[#8e9297] text-xs mt-1">{REPORT_TEXTS.deletedVersion}</Text>}
          </Block>
        ))}
      {isMessage && group.notFound.length > 0 && (
        <Block label={REPORT_TEXTS.count(group.notFound.length)}>
          <Text className="text-[#dcddde] text-sm">{REPORT_TEXTS.notFound}</Text>
        </Block>
      )}
      {isMessage && group.uncaptured.length > 0 && (
        <Block label={REPORT_TEXTS.count(group.uncaptured.length)}>
          <Text className="text-[#8e9297] text-sm">{REPORT_TEXTS.uncaptured}</Text>
        </Block>
      )}

      <View style={{ gap: 8 }}>
        {entries.map((entry) => (
          <View key={entry.reportId}>
            <Text className="text-sm">
              <Text className="text-white font-bold">{nameOf(entry.reporterId)}</Text>
              <Text className="text-[#8e9297] text-xs"> · {formatTime(entry.createdAt)}</Text>
            </Text>
            <Text className="text-[#dcddde] text-sm">{entry.reason}</Text>
          </View>
        ))}
      </View>

      {reviewError && (
        <Text accessibilityRole="alert" className="text-[#ed4245] text-sm">
          {reviewError}
        </Text>
      )}

      <TouchableOpacity
        onPress={onReview}
        disabled={reviewing}
        accessibilityState={{ disabled: reviewing }}
        className="bg-[#7289da] rounded-lg items-center justify-center"
        style={{ minHeight: 44, opacity: reviewing ? 0.6 : 1 }}
      >
        <Text className="text-white text-base font-semibold">
          {reviewing ? REPORT_TEXTS.reviewing : REPORT_TEXTS.review}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
