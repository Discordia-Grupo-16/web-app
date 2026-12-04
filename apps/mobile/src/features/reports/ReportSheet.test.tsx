import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReportSource, ReportTarget } from '@discordia/core';
import { ReportSheet } from './ReportSheet';

jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
  // Known names for the mentions; the real hook asks identity through a provider.
  useMentionNames: () => ({
    user: (id: string) => (id === '11111111-1111-4111-8111-111111111111' ? 'Ana' : undefined),
    role: (id: string) => (id === '33333333-3333-4333-8333-333333333333' ? 'Moderador' : undefined),
  }),
}));

jest.useFakeTimers();

const message: ReportTarget = {
  type: 'message',
  serverId: 'srv',
  channelId: 'c1',
  messageId: 'm1',
  authorId: 'author',
  content: 'Ese libro es para idiotas',
  createdAt: '2026-12-01T18:05:00Z',
  editedAt: null,
};

const fakeSource = (overrides: Partial<ReportSource> = {}): ReportSource => ({
  hasPendingReport: jest.fn(async () => false),
  createReport: jest.fn(async () => undefined),
  listReportGroups: jest.fn(),
  getPendingGroupCount: jest.fn(),
  reviewReportGroup: jest.fn(),
  getReportSnapshots: jest.fn(),
  ...overrides,
});

const renderSheet = async (source: ReportSource, target: ReportTarget = message) => {
  const onClose = jest.fn();
  const onAccessLost = jest.fn();
  await render(
    <ReportSheet
      source={source}
      target={target}
      targetName="marcos"
      serverName="Club de lectura"
      newClientReportId={() => 'client-1'}
      onClose={onClose}
      onAccessLost={onAccessLost}
    />,
  );
  return { onClose, onAccessLost, user: userEvent.setup() };
};

describe('ReportSheet', () => {
  it('shows the message and who will see it, and sends the report', async () => {
    const source = fakeSource();
    const { user, onClose } = await renderSheet(source);

    expect(await screen.findByText('Reportar mensaje')).toBeOnTheScreen();
    expect(screen.getByText('Ese libro es para idiotas')).toBeOnTheScreen();
    expect(screen.getByText('0/500')).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Motivo'), 'Insulta');
    expect(screen.getByText('7/500')).toBeOnTheScreen();
    await user.press(screen.getByText('Enviar reporte'));

    expect(await screen.findByText('Reporte enviado')).toBeOnTheScreen();
    expect(source.createReport).toHaveBeenCalledWith('srv', {
      targetType: 'message',
      targetId: 'm1',
      channelId: 'c1',
      reason: 'Insulta',
      clientReportId: 'client-1',
    });
    await user.press(screen.getByText('Listo'));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the mentions of the message by name, never as the raw mark', async () => {
    await renderSheet(fakeSource(), { ...message, content: '<@11111111-1111-4111-8111-111111111111> holaaa <@&33333333-3333-4333-8333-333333333333>' });

    expect(await screen.findByText('@Ana holaaa @Moderador')).toBeOnTheScreen();
    expect(screen.queryByText(/<@/)).toBeNull();
  });

  it('shows the attachments of a message that is only an attachment', async () => {
    const pdf = { url: 'https://res.cloudinary.com/demo/raw/upload/reglas.pdf', filename: 'reglas.pdf', contentType: 'application/pdf' };
    await renderSheet(fakeSource(), { ...message, content: '', attachments: [pdf] });

    expect(await screen.findByLabelText('reglas.pdf')).toBeOnTheScreen();
  });

  it('a member report names the member', async () => {
    await renderSheet(fakeSource(), { type: 'user', serverId: 'srv', userId: 'u1' });

    expect(await screen.findByText('Reportar a marcos')).toBeOnTheScreen();
  });

  it('a pending report does not open the form', async () => {
    await renderSheet(fakeSource({ hasPendingReport: jest.fn(async () => true) }));

    expect(await screen.findByText('Ya lo reportaste')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Motivo')).toBeNull();
  });

  it('a failure keeps the reason and offers to retry', async () => {
    const createReport = jest
      .fn()
      .mockRejectedValueOnce({ isAxiosError: true, response: undefined })
      .mockResolvedValueOnce(undefined);
    const { user } = await renderSheet(fakeSource({ createReport }));
    await user.type(await screen.findByLabelText('Motivo'), 'Spam');
    await user.press(screen.getByText('Enviar reporte'));

    expect(await screen.findByText('No hay conexión. Reintentá')).toBeOnTheScreen();
    expect(screen.getByLabelText('Motivo')).toHaveDisplayValue('Spam');
    await user.press(screen.getByText('Reintentar'));

    await waitFor(() => expect(screen.getByText('Reporte enviado')).toBeOnTheScreen());
  });

  it('a lost channel lets the app read the server again', async () => {
    const { user, onAccessLost } = await renderSheet(
      fakeSource({ createReport: jest.fn(async () => Promise.reject({ isAxiosError: true, response: { status: 403 } })) }),
    );
    await user.type(await screen.findByLabelText('Motivo'), 'Spam');
    await user.press(screen.getByText('Enviar reporte'));

    expect(await screen.findByText('No tenés acceso a ese canal')).toBeOnTheScreen();
    expect(onAccessLost).toHaveBeenCalled();
  });
});
