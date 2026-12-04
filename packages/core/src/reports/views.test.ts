import type { ReportGroup, ReportSnapshot } from '@discordia/api';
import { describe, expect, it } from 'vitest';
import { toReportGroupViews } from './views';

const entry = (id: string, createdAt: string) => ({ id, reporterId: `reporter-${id}`, reason: `motivo ${id}`, createdAt });

const messageGroup = (reports: ReturnType<typeof entry>[]): ReportGroup => ({
    targetType: 'message',
    targetId: 'm1',
    channelId: 'c1',
    count: reports.length,
    lastReportedAt: reports[0].createdAt,
    reports,
});

const captured = (reportId: string, content: string, editedAt: string | null, deletedAt: string | null = null): ReportSnapshot => ({
    reportId,
    messageId: 'm1',
    channelId: 'c1',
    status: 'captured',
    authorId: 'author',
    content,
    createdAt: '2026-12-01T10:00:00Z',
    editedAt,
    deletedAt,
});

const invalid = (reportId: string): ReportSnapshot => ({
    reportId,
    messageId: 'm1',
    channelId: 'c1',
    status: 'invalid',
    authorId: null,
    content: null,
    createdAt: null,
    editedAt: null,
    deletedAt: null,
});

const page = (data: ReportGroup[]) => ({ data, meta: { nextCursor: null } });

describe('toReportGroupViews', () => {
    it('two edits are two versions', () => {
        const group = messageGroup([entry('r3', '2026-12-01T12:03:00Z'), entry('r2', '2026-12-01T12:02:00Z'), entry('r1', '2026-12-01T12:01:00Z')]);
        const snapshots = [
            captured('r1', 'original', null),
            captured('r2', 'original', null),
            captured('r3', 'editado', '2026-12-01T12:02:30Z'),
        ];

        const views = toReportGroupViews(page([group]), snapshots);

        expect(views).toHaveLength(1);
        const [view] = views;
        if (view.type !== 'message') throw new Error('expected a message group');
        expect(view.key).toBe('message:m1');
        expect(view.authorId).toBe('author');
        expect(view.count).toBe(3);
        expect(view.lastReportedAt).toBe('2026-12-01T12:03:00Z');
        expect(view.versions.map(v => [v.content, v.editedAt, v.reports.map(r => r.reportId)])).toEqual([
            ['original', null, ['r2', 'r1']],
            ['editado', '2026-12-01T12:02:30Z', ['r3']],
        ]);
        expect(view.notFound).toEqual([]);
        expect(view.uncaptured).toEqual([]);
    });

    it('invalid snapshot goes to notFound', () => {
        const views = toReportGroupViews(page([messageGroup([entry('r1', '2026-12-01T12:01:00Z')])]), [invalid('r1')]);

        expect(views).toHaveLength(1);
        const [view] = views;
        if (view.type !== 'message') throw new Error('expected a message group');
        expect(view.notFound.map(r => r.reportId)).toEqual(['r1']);
        expect(view.versions).toEqual([]);
        expect(view.authorId).toBeNull();
    });

    it('missing snapshot goes to uncaptured', () => {
        const views = toReportGroupViews(page([messageGroup([entry('r1', '2026-12-01T12:01:00Z')])]), []);

        expect(views).toHaveLength(1);
        const [view] = views;
        if (view.type !== 'message') throw new Error('expected a message group');
        expect(view.uncaptured).toEqual([
            { reportId: 'r1', reporterId: 'reporter-r1', reason: 'motivo r1', createdAt: '2026-12-01T12:01:00Z' },
        ]);
        expect(view.authorId).toBeNull();
    });

    it('deleted message keeps its content', () => {
        const views = toReportGroupViews(page([messageGroup([entry('r1', '2026-12-01T12:01:00Z')])]), [
            captured('r1', 'lo que borró', null, '2026-12-01T11:00:00Z'),
        ]);

        expect(views).toHaveLength(1);
        const [view] = views;
        if (view.type !== 'message') throw new Error('expected a message group');
        expect(view.versions).toEqual([
            {
                content: 'lo que borró',
                editedAt: null,
                deletedAt: '2026-12-01T11:00:00Z',
                reports: [{ reportId: 'r1', reporterId: 'reporter-r1', reason: 'motivo r1', createdAt: '2026-12-01T12:01:00Z' }],
            },
        ]);
    });

    it('a user group carries its reports as they come', () => {
        const userGroup: ReportGroup = {
            targetType: 'user',
            targetId: 'u1',
            channelId: null,
            count: 1,
            lastReportedAt: '2026-12-01T12:01:00Z',
            reports: [entry('r1', '2026-12-01T12:01:00Z')],
        };

        const views = toReportGroupViews(page([userGroup]), []);

        expect(views).toEqual([
            {
                key: 'user:u1',
                type: 'user',
                userId: 'u1',
                count: 1,
                lastReportedAt: '2026-12-01T12:01:00Z',
                reports: [{ reportId: 'r1', reporterId: 'reporter-r1', reason: 'motivo r1', createdAt: '2026-12-01T12:01:00Z' }],
            },
        ]);
    });
});
