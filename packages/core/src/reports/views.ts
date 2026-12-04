import type { ReportEntry, ReportGroup, ReportGroupPage, ReportSnapshot } from '@discordia/api';
import type { ReportEntryView, ReportGroupView, ReportVersionView } from './types';

const toEntry = (report: ReportEntry): ReportEntryView => ({
    reportId: report.id,
    reporterId: report.reporterId,
    reason: report.reason,
    createdAt: report.createdAt,
});

const toMessageView = (group: ReportGroup, byReport: Map<string, ReportSnapshot>): ReportGroupView => {
    // Keyed by editedAt: two copies with the same edit are the same version, and
    // null is the message as it was never edited.
    const versions = new Map<string | null, ReportVersionView>();
    const notFound: ReportEntryView[] = [];
    const uncaptured: ReportEntryView[] = [];
    let authorId: string | null = null;

    for (const report of group.reports) {
        const snapshot = byReport.get(report.id);
        if (!snapshot) {
            uncaptured.push(toEntry(report));
            continue;
        }
        if (snapshot.status === 'invalid') {
            notFound.push(toEntry(report));
            continue;
        }
        authorId ??= snapshot.authorId;
        const version = versions.get(snapshot.editedAt) ?? {
            content: snapshot.content ?? '',
            // A copy from before attachments were copied has none.
            attachments: snapshot.attachments ?? [],
            editedAt: snapshot.editedAt,
            deletedAt: null,
            reports: [],
        };
        version.deletedAt ??= snapshot.deletedAt;
        version.reports.push(toEntry(report));
        versions.set(snapshot.editedAt, version);
    }

    return {
        key: `message:${group.targetId}`,
        type: 'message',
        messageId: group.targetId,
        channelId: group.channelId ?? '',
        authorId,
        count: group.count,
        lastReportedAt: group.lastReportedAt,
        // The original first, then each edit in the order it happened.
        versions: [...versions.values()].sort((a, b) =>
            a.editedAt === null ? -1 : b.editedAt === null ? 1 : Date.parse(a.editedAt) - Date.parse(b.editedAt),
        ),
        notFound,
        uncaptured,
    };
};

/**
 * Joins community's groups with chat's snapshots, by report id, into the cards
 * the moderators see. A report whose snapshot did not arrive yet goes to
 * `uncaptured`; an invalid snapshot (the message did not exist, was in another
 * channel or was the reporter's own) goes to `notFound`.
 */
export const toReportGroupViews = (page: ReportGroupPage, snapshots: ReportSnapshot[]): ReportGroupView[] => {
    const byReport = new Map(snapshots.map(snapshot => [snapshot.reportId, snapshot]));
    return page.data.map(group =>
        group.targetType === 'message'
            ? toMessageView(group, byReport)
            : {
                  key: `user:${group.targetId}`,
                  type: 'user',
                  userId: group.targetId,
                  count: group.count,
                  lastReportedAt: group.lastReportedAt,
                  reports: group.reports.map(toEntry),
              },
    );
};
