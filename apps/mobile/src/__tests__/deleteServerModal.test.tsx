import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { serversService } from '@/shared/api';
import { DeleteServerModal } from '@/features/servers/DeleteServerModal';

const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
}));

jest.mock('@/shared/api', () => ({
  serversService: { deleteServer: jest.fn() },
}));

const onClose = jest.fn();

const renderModal = async (serverName = 'Mi servidor') =>
  render(<DeleteServerModal serverId="srv-1" serverName={serverName} onClose={onClose} />);

const getDeleteButton = () => screen.getByTestId('delete-server-button');
const getInput = () => screen.getByLabelText('Nombre del servidor para confirmar');

const typeServerName = async (name: string) => {
  fireEvent.changeText(getInput(), name);
  await waitFor(() => expect(getDeleteButton()).not.toBeDisabled());
};

describe('DeleteServerModal (mobile)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('muestra el nombre del servidor en las instrucciones', async () => {
    await renderModal('Sala de juegos');

    expect(screen.getByText('Sala de juegos')).toBeOnTheScreen();
  });

  it('el botón de eliminar está deshabilitado con el input vacío', async () => {
    await renderModal();

    expect(getDeleteButton()).toBeDisabled();
  });

  it('el botón de eliminar está deshabilitado cuando el nombre no coincide', async () => {
    await renderModal('Mi servidor');

    fireEvent.changeText(getInput(), 'mi servidor');

    await waitFor(() => expect(getDeleteButton()).toBeDisabled());
  });

  it('el botón de eliminar se habilita cuando el nombre coincide exactamente', async () => {
    await renderModal('Mi servidor');

    await typeServerName('Mi servidor');

    expect(getDeleteButton()).not.toBeDisabled();
  });

  it('elimina el servidor y vuelve atrás al confirmar', async () => {
    jest.mocked(serversService.deleteServer).mockResolvedValue();
    await renderModal('Mi servidor');

    await typeServerName('Mi servidor');
    fireEvent.press(getDeleteButton());

    await waitFor(() => expect(serversService.deleteServer).toHaveBeenCalledWith('srv-1'));
    expect(onClose).toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it('muestra el error y no vuelve atrás si la eliminación falla', async () => {
    jest.mocked(serversService.deleteServer).mockRejectedValue(
      { response: { data: { detail: 'No permitido' } } },
    );
    await renderModal('Mi servidor');

    await typeServerName('Mi servidor');
    fireEvent.press(getDeleteButton());

    expect(await screen.findByText('No permitido')).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('usa el mensaje de fallback cuando el error no tiene detalle', async () => {
    jest.mocked(serversService.deleteServer).mockRejectedValue(new Error('network'));
    await renderModal('Mi servidor');

    await typeServerName('Mi servidor');
    fireEvent.press(getDeleteButton());

    expect(await screen.findByText('Error al eliminar el servidor')).toBeOnTheScreen();
  });

  it('llama a onClose al presionar Cancelar', async () => {
    await renderModal();

    fireEvent.press(screen.getByText('Cancelar'));

    expect(onClose).toHaveBeenCalled();
    expect(serversService.deleteServer).not.toHaveBeenCalled();
  });

  it('cierra con el botón atrás del sistema', async () => {
    await renderModal();

    fireEvent(screen.getByTestId('delete-server-modal'), 'requestClose');

    expect(onClose).toHaveBeenCalled();
  });
});
