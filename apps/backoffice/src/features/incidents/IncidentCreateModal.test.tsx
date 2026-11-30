import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IncidentCreateModal } from './IncidentCreateModal';

const renderModal = (overrides: Partial<Parameters<typeof IncidentCreateModal>[0]> = {}) => {
    const onCreate = vi.fn();
    const onClose = vi.fn();
    render(<IncidentCreateModal onCreate={onCreate} onClose={onClose} submitting={false} error={null} {...overrides} />);
    return { onCreate, onClose };
};

describe('IncidentCreateModal', () => {
    it('requires title and description and submits trimmed values and selected services', async () => {
        const user = userEvent.setup();
        const { onCreate } = renderModal();
        const submit = screen.getByRole('button', { name: 'Crear incidente' });

        expect(submit).toBeDisabled();
        await user.type(screen.getByLabelText('T\u00edtulo'), '  API down  ');
        await user.type(screen.getByLabelText('Descripci\u00f3n'), '  Requests are failing  ');
        expect(submit).toBeEnabled();
        await user.selectOptions(screen.getByLabelText('Tipo'), 'outage');
        await user.click(screen.getByRole('checkbox', { name: 'chat' }));
        await user.click(submit);

        expect(onCreate).toHaveBeenCalledWith({ title: 'API down', description: 'Requests are failing', type: 'outage', affected_services: ['chat'] });
    });

    it('shows submission errors and disables controls while submitting', () => {
        renderModal({ submitting: true, error: 'No se pudo crear el incidente.' });

        expect(screen.getByRole('alert')).toHaveTextContent('No se pudo crear el incidente.');
        expect(screen.getByRole('button', { name: 'Publicando\u2026' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    });

    it('closes on Escape when it is not submitting', async () => {
        const user = userEvent.setup();
        const { onClose } = renderModal();

        await user.keyboard('{Escape}');
        expect(onClose).toHaveBeenCalledOnce();
    });
});
