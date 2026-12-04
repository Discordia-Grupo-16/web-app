import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { serversService } from '@/shared/api';
import { DeleteServerModal } from './DeleteServerModal';

const navigate = vi.fn();

vi.mock('@/shared/api', () => ({ serversService: { deleteServer: vi.fn() } }));
vi.mock('react-router-dom', async (importOriginal) => ({
    ...(await importOriginal<typeof import('react-router-dom')>()),
    useNavigate: () => navigate,
}));

const onClose = vi.fn();

const renderModal = (serverName = 'Mi servidor') =>
    render(
        <MemoryRouter>
            <DeleteServerModal serverId="srv-1" serverName={serverName} onClose={onClose} />
        </MemoryRouter>,
    );

describe('DeleteServerModal (web)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('muestra el nombre del servidor en las instrucciones', () => {
        renderModal('Sala de juegos');

        expect(screen.getByText('Sala de juegos')).toBeInTheDocument();
    });

    it('el botón de eliminar está deshabilitado con el input vacío', () => {
        renderModal();

        expect(screen.getByRole('button', { name: 'Eliminar servidor' })).toBeDisabled();
    });

    it('el botón de eliminar está deshabilitado cuando el nombre no coincide', async () => {
        renderModal('Mi servidor');
        const user = userEvent.setup();

        await user.type(screen.getByRole('textbox'), 'mi servidor');

        expect(screen.getByRole('button', { name: 'Eliminar servidor' })).toBeDisabled();
    });

    it('el botón de eliminar se habilita cuando el nombre coincide exactamente', async () => {
        renderModal('Mi servidor');
        const user = userEvent.setup();

        await user.type(screen.getByRole('textbox'), 'Mi servidor');

        expect(screen.getByRole('button', { name: 'Eliminar servidor' })).not.toBeDisabled();
    });

    it('elimina el servidor y navega a / al confirmar', async () => {
        vi.mocked(serversService.deleteServer).mockResolvedValue();
        renderModal('Mi servidor');
        const user = userEvent.setup();

        await user.type(screen.getByRole('textbox'), 'Mi servidor');
        await user.click(screen.getByRole('button', { name: 'Eliminar servidor' }));

        await waitFor(() => expect(serversService.deleteServer).toHaveBeenCalledWith('srv-1'));
        expect(onClose).toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith('/');
    });

    it('muestra el error y no navega si la eliminación falla', async () => {
        vi.mocked(serversService.deleteServer).mockRejectedValue(
            { response: { data: { detail: 'No permitido' } } },
        );
        renderModal('Mi servidor');
        const user = userEvent.setup();

        await user.type(screen.getByRole('textbox'), 'Mi servidor');
        await user.click(screen.getByRole('button', { name: 'Eliminar servidor' }));

        expect(await screen.findByText('No permitido')).toBeInTheDocument();
        expect(navigate).not.toHaveBeenCalled();
    });

    it('usa el mensaje de fallback cuando el error no tiene detalle', async () => {
        vi.mocked(serversService.deleteServer).mockRejectedValue(new Error('network'));
        renderModal('Mi servidor');
        const user = userEvent.setup();

        await user.type(screen.getByRole('textbox'), 'Mi servidor');
        await user.click(screen.getByRole('button', { name: 'Eliminar servidor' }));

        expect(await screen.findByText('Error al eliminar el servidor')).toBeInTheDocument();
    });

    it('llama a onClose al hacer clic en Cancelar', async () => {
        renderModal();
        const user = userEvent.setup();

        await user.click(screen.getByRole('button', { name: 'Cancelar' }));

        expect(onClose).toHaveBeenCalled();
        expect(serversService.deleteServer).not.toHaveBeenCalled();
    });

    it('llama a onClose al hacer clic en el botón Cerrar', async () => {
        renderModal();
        const user = userEvent.setup();

        await user.click(screen.getByRole('button', { name: 'Cerrar' }));

        expect(onClose).toHaveBeenCalled();
    });
});
