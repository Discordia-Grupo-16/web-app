import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Incident } from '@discordia/api';
import { IncidentBanner } from './IncidentBanner';

const listOpenIncidents = vi.fn();
const liveRefresh = vi.hoisted(() => ({ refresh: undefined as (() => void) | undefined }));
vi.mock('@/shared/api', () => ({ publicIncidentService: { listOpenIncidents: (...args: unknown[]) => listOpenIncidents(...args) } }));
vi.mock('@/shared/hooks/useLiveRefresh', () => ({
    useLiveRefresh: (options: { refresh: () => void }) => { liveRefresh.refresh = options.refresh; },
}));

const incident = (id: string, overrides: Partial<Incident> = {}): Incident => ({
    id, title: `Incident ${id}`, description: `Details for ${id}`, type: 'outage', resolved: false,
    affected_services: ['chat'], created_at: '2026-11-30T10:00:00Z', resolved_at: null, ...overrides,
});

describe('IncidentBanner', () => {
    beforeEach(() => {
        listOpenIncidents.mockReset().mockResolvedValue({ data: [incident('1'), incident('2'), incident('3')] });
    });

    it('loads and displays at most two open incidents', async () => {
        render(<IncidentBanner />);

        expect(await screen.findByRole('region', { name: 'Incidente: Incident 1' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Incidente: Incident 2' })).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Incidente: Incident 3' })).not.toBeInTheDocument();
        expect(listOpenIncidents).toHaveBeenCalledWith({ limit: 2 }, expect.anything());
    });

    it('opens incident details and closes the dialog', async () => {
        render(<IncidentBanner />);
        await userEvent.click((await screen.findAllByRole('button', { name: 'Ver m\u00e1s' }))[0]);

        expect(screen.getByRole('dialog')).toHaveTextContent('Details for 1');
        expect(screen.getByText('chat')).toBeInTheDocument();
        await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('dismisses an incident and hides resolved incidents', async () => {
        listOpenIncidents.mockResolvedValue({ data: [incident('1'), incident('2', { resolved: true })] });
        render(<IncidentBanner />);

        const region = await screen.findByRole('region', { name: 'Incidente: Incident 1' });
        expect(screen.queryByRole('region', { name: 'Incidente: Incident 2' })).not.toBeInTheDocument();
        await userEvent.click(within(region).getByRole('button', { name: 'Cerrar aviso: Incident 1' }));
        await waitFor(() => expect(screen.queryByRole('region', { name: 'Incidente: Incident 1' })).not.toBeInTheDocument());
    });

    it('conserva los avisos visibles si falla una actualización', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<IncidentBanner />);
        expect(await screen.findByRole('region', { name: 'Incidente: Incident 1' })).toBeInTheDocument();

        listOpenIncidents.mockRejectedValueOnce(new Error('network'));
        liveRefresh.refresh?.();

        expect(screen.getByRole('region', { name: 'Incidente: Incident 1' })).toBeInTheDocument();
        await waitFor(() => expect(consoleError).toHaveBeenCalled());
        consoleError.mockRestore();
    });
});
