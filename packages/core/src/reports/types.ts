import type { CreateReportRequest, MessageAttachment, ReportGroupPage, ReportSnapshot, ReportTargetType } from '@discordia/api';

/** The endpoints the hooks use. Each app binds it in `shared/api`, like `ownershipSource`. */
export interface ReportSource {
    hasPendingReport: (serverId: string, targetType: ReportTargetType, targetId: string) => Promise<boolean>;
    createReport: (serverId: string, request: CreateReportRequest) => Promise<void>;
    /** cursor undefined: the first page. */
    listReportGroups: (serverId: string, cursor?: string) => Promise<ReportGroupPage>;
    getPendingGroupCount: (serverId: string) => Promise<number>;
    reviewReportGroup: (serverId: string, targetType: ReportTargetType, targetId: string, upTo: string) => Promise<void>;
    /** From chat. Reports without a snapshot yet simply do not come back. */
    getReportSnapshots: (serverId: string, messageIds: string[]) => Promise<ReportSnapshot[]>;
}

export type ReportTarget =
    | {
          type: 'message';
          serverId: string;
          channelId: string;
          messageId: string;
          authorId: string;
          content: string;
          /** Shown in the form too: a message can be only an attachment. */
          attachments?: MessageAttachment[];
          createdAt: string;
          editedAt: string | null;
      }
    | { type: 'user'; serverId: string; userId: string };

export type ReportFailure = 'channel-gone' | 'user-gone' | 'no-access' | 'invalid' | 'network' | 'service';

export type ReportFlowState =
    | { step: 'checking' }
    | { step: 'already-reported' }
    | { step: 'form'; failure: ReportFailure | null }
    | { step: 'sending' }
    | { step: 'sent' };

export interface UseReportFlowOptions {
    source: ReportSource;
    /** null: nothing is being reported, the hook asks for nothing. */
    target: ReportTarget | null;
    /** UUID v4 generator of the platform (`shared/` of each app). */
    newClientReportId: () => string;
    /** Optional. A 403: the caller re-reads the server. */
    onAccessLost?: () => void;
}

export interface ReportFlow {
    state: ReportFlowState;
    reason: string;
    setReason: (reason: string) => void;
    /** Counted like the backend: code points, without the edge spaces. */
    reasonLength: number;
    canSubmit: boolean;
    submit: () => Promise<void>;
    /** Sends again with the same clientReportId. */
    retry: () => Promise<void>;
}

export interface ReportEntryView {
    reportId: string;
    reporterId: string;
    reason: string;
    createdAt: string;
}

export interface ReportVersionView {
    content: string;
    /** The message's attachments as chat copied them: a message can be only an attachment. */
    attachments: MessageAttachment[];
    /** null: the original, never edited when captured. */
    editedAt: string | null;
    /** Not null when the message was already deleted when captured. */
    deletedAt: string | null;
    reports: ReportEntryView[];
}

export type ReportGroupView =
    | {
          key: string;
          type: 'message';
          messageId: string;
          channelId: string;
          /** null until a valid snapshot arrives, or when every snapshot is invalid. */
          authorId: string | null;
          count: number;
          lastReportedAt: string;
          versions: ReportVersionView[];
          /** Reports whose snapshot is invalid: shown as "Mensaje no encontrado". */
          notFound: ReportEntryView[];
          /** Reports whose snapshot did not arrive yet. */
          uncaptured: ReportEntryView[];
      }
    | {
          key: string;
          type: 'user';
          userId: string;
          count: number;
          lastReportedAt: string;
          reports: ReportEntryView[];
      };

export type ReportListFailure = 'forbidden' | 'network' | 'service';

export interface UseReportListOptions {
    source: ReportSource;
    /** undefined outside a server. */
    serverId: string | undefined;
    /** MODERATE_MEMBERS in `my_permissions`. false: the hook asks for nothing. */
    enabled: boolean;
}

export interface ReportSummary {
    /** null while unknown, or after a 403. */
    pendingGroups: number | null;
    reload: () => void;
}

export interface ReportGroups {
    groups: ReportGroupView[];
    loading: boolean;
    failure: ReportListFailure | null;
    hasMore: boolean;
    loadingMore: boolean;
    loadMore: () => void;
    reload: () => void;
    review: (group: ReportGroupView) => Promise<void>;
    /** Keys of the groups being reviewed right now. */
    reviewing: ReadonlySet<string>;
    /** null when the last review went fine. */
    reviewFailure: { key: string; failure: ReportListFailure } | null;
}
