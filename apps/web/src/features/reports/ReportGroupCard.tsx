import type { ReactNode } from 'react';
import { REPORT_TEXTS, mentionsAsText, type MentionNames, type ReportEntryView, type ReportGroupView } from '@discordia/core';
import { ReportAttachments } from './ReportAttachments';

export interface ReportPerson {
    name: string;
    avatarUrl: string | null;
}

interface ReportGroupCardProps {
    group: ReportGroupView;
    /** Names and photos, resolved by the page from identity. */
    personOf: (userId: string) => ReportPerson;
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

const Avatar = ({ person }: { person: ReportPerson }) => (
    <div
        className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white font-bold overflow-hidden"
        style={{ background: person.avatarUrl ? 'transparent' : '#7289da' }}
    >
        {person.avatarUrl ? (
            <img src={person.avatarUrl} alt="" className="w-full h-full object-cover" />
        ) : (
            (person.name.trim()[0] ?? '?').toUpperCase()
        )}
    </div>
);

const Block = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="rounded-md px-3 py-2" style={{ background: '#36393f' }}>
        <div className="text-xs mb-1" style={{ color: '#8e9297' }}>
            {label}
        </div>
        {children}
    </div>
);

/**
 * A pending group on the moderators' view (Reportar mensaje o usuario): what was reported, how it
 * read when chat copied it, and every reason with who wrote it and when. Reviewing asks for no
 * confirmation.
 */
export const ReportGroupCard = ({
    group,
    personOf,
    mentionNames,
    channelName,
    reviewing,
    reviewError,
    onReview,
}: ReportGroupCardProps) => {
    const isMessage = group.type === 'message';
    const reportedId = isMessage ? group.authorId : group.userId;
    const reported = reportedId ? personOf(reportedId) : null;
    const entries: ReportEntryView[] = isMessage
        ? [...group.versions.flatMap(v => v.reports), ...group.notFound, ...group.uncaptured].sort(
              (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
          )
        : group.reports;

    return (
        <article className="rounded-lg px-5 py-4 flex flex-col gap-3" style={{ background: '#2f3136' }}>
            <header className="flex items-center gap-3">
                {reported ? <Avatar person={reported} /> : <Avatar person={{ name: '?', avatarUrl: null }} />}
                <div className="flex-1 min-w-0">
                    <div className="text-sm">
                        <span
                            className="text-[11px] font-bold uppercase tracking-wider rounded px-1.5 py-px mr-1.5"
                            style={{ background: '#b9bbbe', color: '#202225' }}
                        >
                            {isMessage ? REPORT_TEXTS.typeMessage : REPORT_TEXTS.typeUser}
                        </span>
                        <b className="text-white">{reported ? reported.name : REPORT_TEXTS.notFound}</b>
                        {isMessage && channelName && (
                            <span style={{ color: '#8e9297' }}> {REPORT_TEXTS.inChannel(channelName)}</span>
                        )}
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: '#b9bbbe' }}>
                        {REPORT_TEXTS.count(group.count)} · {formatTime(group.lastReportedAt)}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onReview}
                    disabled={reviewing}
                    className="text-sm font-semibold px-3 py-2 rounded text-white shrink-0 disabled:cursor-not-allowed"
                    style={{ background: '#7289da', opacity: reviewing ? 0.6 : 1, minHeight: 40 }}
                >
                    {reviewing ? REPORT_TEXTS.reviewing : REPORT_TEXTS.review}
                </button>
            </header>

            {reviewError && (
                <p role="alert" className="text-xs" style={{ color: '#ed4245' }}>
                    {reviewError}
                </p>
            )}

            {isMessage && (
                <div className="flex flex-col gap-2">
                    {group.versions.map((version, index) => (
                        <Block
                            key={version.editedAt ?? 'original'}
                            label={`${index === 0 ? REPORT_TEXTS.originalVersion : REPORT_TEXTS.editedVersion} · ${REPORT_TEXTS.count(version.reports.length)}`}
                        >
                            {/* Content comes from other users: always rendered as text, never as HTML. */}
                            {version.content && (
                                <p className="text-sm whitespace-pre-wrap break-words" style={{ color: '#dcddde' }}>
                                    {mentionsAsText(version.content, mentionNames)}
                                </p>
                            )}
                            <ReportAttachments attachments={version.attachments} />
                            {version.deletedAt && (
                                <p className="text-xs mt-1" style={{ color: '#8e9297' }}>
                                    {REPORT_TEXTS.deletedVersion}
                                </p>
                            )}
                        </Block>
                    ))}
                    {group.notFound.length > 0 && (
                        <Block label={REPORT_TEXTS.count(group.notFound.length)}>
                            <p className="text-sm" style={{ color: '#dcddde' }}>
                                {REPORT_TEXTS.notFound}
                            </p>
                        </Block>
                    )}
                    {group.uncaptured.length > 0 && (
                        <Block label={REPORT_TEXTS.count(group.uncaptured.length)}>
                            <p className="text-sm" style={{ color: '#8e9297' }}>
                                {REPORT_TEXTS.uncaptured}
                            </p>
                        </Block>
                    )}
                </div>
            )}

            <div>
                <div className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: '#8e9297' }}>
                    {REPORT_TEXTS.reasons}
                </div>
                <ul className="flex flex-col gap-2">
                    {entries.map(entry => (
                        <li key={entry.reportId} className="flex gap-3 text-sm">
                            <b className="text-white shrink-0 w-24 truncate">{personOf(entry.reporterId).name}</b>
                            <span className="flex-1 whitespace-pre-wrap break-words" style={{ color: '#dcddde' }}>
                                {entry.reason}
                            </span>
                            <span className="text-xs shrink-0" style={{ color: '#8e9297' }}>
                                {formatTime(entry.createdAt)}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </article>
    );
};
