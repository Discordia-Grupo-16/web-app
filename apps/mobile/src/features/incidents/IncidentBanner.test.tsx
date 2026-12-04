import { render as rntlRender, screen, userEvent, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Incident } from '@discordia/api';
import { publicIncidentService } from '@/shared/api';
import { IncidentBanner } from './IncidentBanner';

const mockOnInvalidate = jest.fn();
jest.mock('@/shared/api', () => ({ publicIncidentService: { listOpenIncidents: jest.fn() } }));
jest.mock('@/shared/hooks/useAppActiveRefresh', () => ({ useAppActiveRefresh: jest.fn() }));
jest.mock('@discordia/core', () => ({
  BACKUP_POLL_INTERVAL_MS: 5000,
  useServerEvents: (options: { onInvalidate: () => void }) => mockOnInvalidate.mockImplementation(options.onInvalidate),
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, left: 0, right: 0, bottom: 0 } };
const render = () => rntlRender(<SafeAreaProvider initialMetrics={metrics}><IncidentBanner /></SafeAreaProvider>);

const incident = (id: string, overrides: Partial<Incident> = {}): Incident => ({
  id, title: `Incident ${id}`, description: `Details for ${id}`, type: 'outage', resolved: false,
  affected_services: ['chat'], created_at: '2026-11-30T10:00:00Z', resolved_at: null, ...overrides,
});

describe('IncidentBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(publicIncidentService.listOpenIncidents).mockResolvedValue({
      data: [incident('1'), incident('2'), incident('3')], meta: { total: 3, limit: 2, offset: 0 },
    });
  });

  it('shows at most two open incidents and requests two records', async () => {
    await render();

    expect(await screen.findByText('Incident 1')).toBeOnTheScreen();
    expect(screen.getByText('Incident 2')).toBeOnTheScreen();
    expect(screen.queryByText('Incident 3')).toBeNull();
    expect(publicIncidentService.listOpenIncidents).toHaveBeenCalledWith({ limit: 2 }, expect.anything());
  });

  it('opens and closes incident details', async () => {
    const user = userEvent.setup();
    await render();
    await screen.findByText('Incident 1');

    await user.press(screen.getAllByText('Ver m\u00e1s')[0]);
    expect(screen.getByText('Details for 1')).toBeOnTheScreen();
    expect(screen.getByText('chat')).toBeOnTheScreen();
    await user.press(screen.getByLabelText('Cerrar detalle'));
    await waitFor(() => expect(screen.queryByText('Details for 1')).toBeNull());
  });

  it('dismisses an incident and ignores resolved records', async () => {
    jest.mocked(publicIncidentService.listOpenIncidents).mockResolvedValue({
      data: [incident('1'), incident('2', { resolved: true })], meta: { total: 2, limit: 2, offset: 0 },
    });
    const user = userEvent.setup();
    await render();
    await screen.findByText('Incident 1');

    expect(screen.queryByText('Incident 2')).toBeNull();
    await user.press(screen.getByLabelText('Cerrar aviso: Incident 1'));
    expect(screen.queryByText('Incident 1')).toBeNull();
  });

  it('renders nothing when loading fails', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.mocked(publicIncidentService.listOpenIncidents).mockRejectedValue(new Error('network'));
    await render();

    await waitFor(() => expect(screen.queryByText('Incident 1')).toBeNull());
    consoleError.mockRestore();
  });

  it('keeps visible notices when a refresh fails', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    await render();
    expect(await screen.findByText('Incident 1')).toBeOnTheScreen();

    jest.mocked(publicIncidentService.listOpenIncidents).mockRejectedValueOnce(new Error('network'));
    mockOnInvalidate();

    expect(screen.getByText('Incident 1')).toBeOnTheScreen();
    await waitFor(() => expect(consoleError).toHaveBeenCalled());
    consoleError.mockRestore();
  });
});
