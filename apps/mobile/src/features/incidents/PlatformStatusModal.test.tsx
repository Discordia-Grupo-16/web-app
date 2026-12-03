import { render, screen } from '@testing-library/react-native';
import { PlatformStatusModal } from './PlatformStatusModal';
import { publicIncidentService } from '@/shared/api';

const mockTriggerInvalidate = jest.fn();

jest.mock('@/shared/api', () => ({
  publicIncidentService: { listOpenIncidents: jest.fn() },
}));
jest.mock('@discordia/core', () => ({
  useServerEvents: (options: { onInvalidate: () => void }) => {
    mockTriggerInvalidate.mockImplementation(options.onInvalidate);
  },
}));

describe('PlatformStatusModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('refresca incidentes al recibir una invalidación', async () => {
    jest.mocked(publicIncidentService.listOpenIncidents)
      .mockResolvedValueOnce({ data: [], meta: { total: 0, limit: 100, offset: 0 } })
      .mockResolvedValueOnce({
        data: [{
          id: '1',
          title: 'Incidente nuevo',
          description: 'El servicio está degradado',
          type: 'degraded',
          affected_services: ['identity'],
          created_at: '2026-11-30T10:00:00Z',
          resolved: false,
          resolved_at: null,
        }],
        meta: { total: 1, limit: 100, offset: 0 },
      });
    await render(<PlatformStatusModal visible onClose={jest.fn()} />);
    expect(await screen.findByText('No hay incidentes activos.')).toBeOnTheScreen();

    mockTriggerInvalidate();

    expect(await screen.findByText('Incidente nuevo')).toBeOnTheScreen();
    expect(publicIncidentService.listOpenIncidents).toHaveBeenCalledTimes(2);
  });
});
