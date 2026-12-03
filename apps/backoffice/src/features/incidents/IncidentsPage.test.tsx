import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Incident } from '@discordia/api';
import { IncidentsPage } from './IncidentsPage';

const listIncidents = vi.fn();
const createIncident = vi.fn();
const resolveIncident = vi.fn();
vi.mock('@/shared/api', () => ({ incidentService: {
    listIncidents: (...args: unknown[]) => listIncidents(...args),
    createIncident: (...args: unknown[]) => createIncident(...args),
    resolveIncident: (...args: unknown[]) => resolveIncident(...args),
} }));

const incident: Incident = {
    id: 'i1', title: 'API degraded', description: 'Elevated latency', type: 'degraded', resolved: false,
    affected_services: ['api-gateway'], created_at: '2026-11-30T10:00:00Z', resolved_at: null,
};
const page = (data: Incident[] = [incident]) => ({ data, meta: { total: data.length, limit: 20, offset: 0 } });

describe('IncidentsPage', () => {
    beforeEach(() => {
        listIncidents.mockReset().mockResolvedValue(page());
        createIncident.mockReset().mockResolvedValue(incident);
        resolveIncident.mockReset().mockResolvedValue({ ...incident, resolved: true });
    });

    it('loads incidents and shows their details and open status', async () => {
        render(<IncidentsPage />);

        expect(await screen.findByText('API degraded')).toBeInTheDocument();
        expect(screen.getByText('Elevated latency')).toBeInTheDocument();
        expect(screen.getByText('api-gateway')).toBeInTheDocument();
        expect(screen.getByText('Abierto')).toBeInTheDocument();
        expect(listIncidents).toHaveBeenCalledWith({ limit: 20, offset: 0 }, expect.anything());
    });

    it('creates an incident from the form and refreshes the list', async () => {
        const user = userEvent.setup();
        render(<IncidentsPage />);
        await screen.findByText('API degraded');
        await user.click(screen.getByRole('button', { name: 'Crear incidente' }));
        const dialog = within(screen.getByRole('dialog'));
        await user.type(dialog.getByLabelText('T\u00edtulo'), 'New issue');
        await user.type(dialog.getByLabelText('Descripci\u00f3n'), 'Issue details');
        await user.click(dialog.getByRole('button', { name: 'Crear incidente' }));

        await screen.findByRole('status');
        expect(createIncident).toHaveBeenCalledWith({ title: 'New issue', description: 'Issue details', type: 'info', affected_services: [] });
        expect(await screen.findByText('Incidente creado correctamente.')).toBeInTheDocument();
        await waitFor(() => expect(listIncidents).toHaveBeenCalledTimes(2));
    });

    it('confirms and resolves an open incident, then refreshes', async () => {
        const user = userEvent.setup();
        render(<IncidentsPage />);
        await screen.findByText('API degraded');
        await user.click(screen.getByRole('button', { name: 'Marcar resuelto' }));
        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveTextContent('API degraded');
        expect(within(dialog).getByText("El incidente 'API degraded' se marcará como resuelto y no será visible para los usuarios de la app.")).toBeInTheDocument();
        await user.click(within(dialog).getByRole('button', { name: 'Marcar como resuelto' }));

        await screen.findByText('Incidente marcado como resuelto.');
        expect(resolveIncident).toHaveBeenCalledWith('i1');
        await waitFor(() => expect(listIncidents).toHaveBeenCalledTimes(2));
    });

    it('offers a retry when loading fails', async () => {
        listIncidents.mockRejectedValueOnce(new Error('network'));
        render(<IncidentsPage />);

        expect(await screen.findByRole('alert')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
        expect(await screen.findByText('API degraded')).toBeInTheDocument();
    });
});
