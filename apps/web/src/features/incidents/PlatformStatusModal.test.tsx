import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformStatusModal } from './PlatformStatusModal';

const listOpenIncidents = vi.fn();
const triggerInvalidate = vi.fn();

vi.mock('@/shared/api', () => ({
    publicIncidentService: { listOpenIncidents: (...args: unknown[]) => listOpenIncidents(...args) },
}));
vi.mock('@/shared/hooks/useLiveRefresh', () => ({
    useLiveRefresh: (options: { resources: readonly string[]; refresh: () => void }) => {
        triggerInvalidate.mockImplementation(options.refresh);
    },
}));

describe('PlatformStatusModal', () => {
    beforeEach(() => {
        listOpenIncidents.mockReset();
        triggerInvalidate.mockReset();
    });

    it('refresca incidentes al recibir una invalidación', async () => {
        listOpenIncidents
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
        render(<PlatformStatusModal onClose={vi.fn()} />);
        expect(await screen.findByText('No hay incidentes activos.')).toBeInTheDocument();

        triggerInvalidate();

        expect(await screen.findByText('Incidente nuevo')).toBeInTheDocument();
        expect(listOpenIncidents).toHaveBeenCalledTimes(2);
    });
});
