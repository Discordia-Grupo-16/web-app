import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { bannedWordsService } from '@/shared/api';
import { BannedWordsModal } from '@/features/servers/BannedWordsModal';

jest.mock('@/shared/api', () => ({
  bannedWordsService: {
    list: jest.fn(),
    ban: jest.fn(),
    unban: jest.fn(),
  },
}));

const page = {
  data: [{ id: 'word-id', server_id: 'server-id', word: 'spam' }],
  meta: { total: 1, limit: 20, offset: 0 },
};

describe('administrar palabras baneadas en mobile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(bannedWordsService.list).mockResolvedValue(page);
    jest.mocked(bannedWordsService.ban).mockResolvedValue({
      id: 'new-word-id',
      server_id: 'server-id',
      word: 'flood',
    });
    jest.mocked(bannedWordsService.unban).mockResolvedValue();
  });

  it('lista las palabras del servidor', async () => {
    await render(<BannedWordsModal serverId="server-id" onClose={jest.fn()} />);

    expect(await screen.findByText('spam')).toBeOnTheScreen();
    expect(bannedWordsService.list).toHaveBeenCalledWith('server-id', 20, 0);
  });

  it('pide confirmacion antes de banear', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<BannedWordsModal serverId="server-id" onClose={jest.fn()} />);
    await screen.findByText('spam');

    fireEvent.changeText(screen.getByLabelText('Nueva palabra baneada'), 'flood');
    await waitFor(() => expect(screen.getByText('Banear')).not.toBeDisabled());
    fireEvent.press(screen.getByText('Banear'));

    expect(alert).toHaveBeenCalledWith(
      'Banear palabra',
      '¿Confirmás banear "flood" en este servidor?',
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2]!;
    expect(buttons.find(button => button.text === 'Banear')?.style).toBeUndefined();
    buttons.find(button => button.text === 'Banear')?.onPress?.();
    await waitFor(() => expect(bannedWordsService.ban).toHaveBeenCalledWith('server-id', 'flood'));
    alert.mockRestore();
  });

  it('pide confirmacion antes de desbanear', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<BannedWordsModal serverId="server-id" onClose={jest.fn()} />);
    await screen.findByText('spam');

    fireEvent.press(screen.getByLabelText('Desbanear spam'));

    expect(alert).toHaveBeenCalledWith(
      'Desbanear palabra',
      '¿Confirmás desbanear "spam"?',
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2]!;
    expect(buttons.find(button => button.text === 'Desbanear')?.style).toBe('destructive');
    buttons.find(button => button.text === 'Desbanear')?.onPress?.();
    await waitFor(() => expect(bannedWordsService.unban).toHaveBeenCalledWith('server-id', 'word-id'));
    alert.mockRestore();
  });

  it('cierra con el botón atrás cuando no está guardando', async () => {
    const onClose = jest.fn();
    await render(<BannedWordsModal serverId="server-id" onClose={onClose} />);

    fireEvent(screen.getByTestId('banned-words-modal'), 'requestClose');

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
