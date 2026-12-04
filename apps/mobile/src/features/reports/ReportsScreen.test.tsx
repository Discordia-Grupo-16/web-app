import { render, screen, userEvent } from '@testing-library/react-native';
import type { ReportGroups, ReportGroupView } from '@discordia/core';
import { ReportsScreen } from './ReportsScreen';

jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
  useAuth: () => ({ user: { id: 'me', name: 'Yo', avatarUrl: null } }),
  usePublicProfiles: () =>
    new Map([
      ['marcos', { id: 'marcos', name: 'marcos', avatarUrl: null, bio: null }],
      ['juli', { id: 'juli', name: 'juli', avatarUrl: null, bio: null }],
    ]),
}));

const entry = (reportId: string, reason: string) => ({ reportId, reporterId: 'juli', reason, createdAt: '2026-12-01T12:00:00Z' });

const messageGroup: ReportGroupView = {
  key: 'message:m1',
  type: 'message',
  messageId: 'm1',
  channelId: 'c1',
  authorId: 'marcos',
  count: 2,
  lastReportedAt: '2026-12-01T12:00:00Z',
  versions: [{ content: 'Ese libro es para idiotas', editedAt: null, deletedAt: null, reports: [entry('r1', 'Insulta a todos')] }],
  notFound: [entry('r2', 'Armado a mano')],
  uncaptured: [],
};

const reports = (overrides: Partial<ReportGroups> = {}): ReportGroups => ({
  groups: [messageGroup],
  loading: false,
  failure: null,
  hasMore: false,
  loadingMore: false,
  loadMore: jest.fn(),
  reload: jest.fn(),
  review: jest.fn(async () => undefined),
  reviewing: new Set(),
  reviewFailure: null,
  ...overrides,
});

const renderScreen = (value: ReportGroups) =>
  render(<ReportsScreen reports={value} channelNames={new Map([['c1', 'general']])} />);

describe('ReportsScreen', () => {
  it('shows the group with its content, the invalid copy and the reasons', async () => {
    await renderScreen(reports());

    expect(screen.getByText(/marcos/)).toBeOnTheScreen();
    expect(screen.getByText('Ese libro es para idiotas')).toBeOnTheScreen();
    expect(screen.getByText('Mensaje no encontrado')).toBeOnTheScreen();
    expect(screen.getByText('Insulta a todos')).toBeOnTheScreen();
    expect(screen.getByText('Armado a mano')).toBeOnTheScreen();
  });

  it('reviews a group without asking for confirmation', async () => {
    const value = reports();
    await renderScreen(value);

    await userEvent.setup().press(screen.getByText('Marcar como revisado'));

    expect(value.review).toHaveBeenCalledWith(messageGroup);
  });

  it('says when there is nothing pending', async () => {
    await renderScreen(reports({ groups: [] }));

    expect(screen.getByText('No hay reportes pendientes')).toBeOnTheScreen();
  });

  it('without the permission it shows nothing but why', async () => {
    await renderScreen(reports({ groups: [], failure: 'forbidden' }));

    expect(screen.getByText('No tenés permiso para ver los reportes')).toBeOnTheScreen();
  });

  it('a failure of the list offers to retry', async () => {
    const value = reports({ groups: [], failure: 'service' });
    await renderScreen(value);

    await userEvent.setup().press(screen.getByText('Reintentar'));

    expect(value.reload).toHaveBeenCalled();
  });
});
