import type { ReportGroupPage, ReportSnapshot } from '@discordia/api';
import type { ReportGroupView } from './types';

/** Joins community's groups with chat's snapshots into the cards the moderators see. */
export const toReportGroupViews = (_page: ReportGroupPage, _snapshots: ReportSnapshot[]): ReportGroupView[] => [];
