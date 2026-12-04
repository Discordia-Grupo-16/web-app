import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { User } from '@discordia/api';
import { presenceService } from '@/shared/api';
import { ProfileScreen } from './ProfileScreen';

const mockPush = jest.fn();
const mockSignOut = jest.fn();
const mockOpenPlatformStatus = jest.fn();

let mockUser: User | null = null;

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
}));

jest.mock('@/shared/api', () => ({ presenceService: { setManual: jest.fn() } }));

jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
  useAuth: () => ({
    user: mockUser,
    signOut: mockSignOut,
  }),
}));

const baseUser: User = {
  id: 'u1',
  email: 'test@example.com',
  name: 'Milton',
  role: 'user',
  avatarUrl: null,
  bio: 'Esta es mi biografía',
  createdAt: '2026-03-10T00:00:00Z',
};

const renderScreen = async (user: User | null = baseUser) => {
  mockUser = user;
  const actor = userEvent.setup();
  await render(<ProfileScreen onOpenPlatformStatus={mockOpenPlatformStatus} />);
  return { user: actor };
};

describe('ProfileScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.mocked(presenceService.setManual).mockResolvedValue();
    await AsyncStorage.clear();
  });

  it('no muestra nada si no hay usuario autenticado', async () => {
    await renderScreen(null);
    expect(screen.queryByText('Editar perfil')).not.toBeOnTheScreen();
  });

  it('muestra la información del perfil del usuario', async () => {
    await renderScreen();

    expect(await screen.findByText('Milton')).toBeOnTheScreen();
    expect(screen.getByText('M')).toBeOnTheScreen();
    expect(screen.getByText('Sobre mí')).toBeOnTheScreen();
    expect(screen.getByText('Esta es mi biografía')).toBeOnTheScreen();
    expect(screen.getByText('Miembro desde')).toBeOnTheScreen();
  });

  it('navega a la pantalla de edición al presionar "Editar perfil"', async () => {
    const { user } = await renderScreen();

    await user.press(await screen.findByText('Editar perfil'));

    expect(mockPush).toHaveBeenCalledWith('/edit-profile');
  });

  it('ejecuta signOut al presionar "Cerrar sesión"', async () => {
    const { user } = await renderScreen();

    await user.press(await screen.findByText('Cerrar sesión'));

    expect(mockSignOut).toHaveBeenCalled();
  });

  it('abre el estado de la plataforma desde el perfil', async () => {
    const { user } = await renderScreen();

    await user.press(screen.getByText('Estado de la plataforma'));

    expect(mockOpenPlatformStatus).toHaveBeenCalledTimes(1);
  });
  describe('estado de actividad (SCRUM-27, CA3)', () => {
    it('muestra "En línea" y la opción automática marcada cuando nunca eligió otro', async () => {
      await renderScreen();

      expect(await screen.findByRole('image', { name: 'En línea' })).toBeOnTheScreen();
      expect(screen.getByRole('radio', { name: 'En línea' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'No molestar' })).not.toBeChecked();
    });

    it('empieza en el estado manual que el teléfono recordaba', async () => {
      await AsyncStorage.setItem('discordia.presence.u1', 'dnd');

      await renderScreen();

      expect(await screen.findByRole('radio', { name: 'No molestar' })).toBeChecked();
      expect(screen.getByRole('image', { name: 'No molestar' })).toBeOnTheScreen();
    });

    it('elegir "No molestar" lo guarda en el servidor y lo recuerda', async () => {
      const { user } = await renderScreen();

      await user.press(await screen.findByRole('radio', { name: 'No molestar' }));

      expect(presenceService.setManual).toHaveBeenCalledWith('dnd');
      await waitFor(() => expect(screen.getByRole('radio', { name: 'No molestar' })).toBeChecked());
      await waitFor(async () => expect(await AsyncStorage.getItem('discordia.presence.u1')).toBe('dnd'));
    });

    it('"Invisible" se ve como invisible en el perfil propio y como desconectado para los demás', async () => {
      const { user } = await renderScreen();

      await user.press(await screen.findByRole('radio', { name: 'Invisible' }));

      expect(presenceService.setManual).toHaveBeenCalledWith('invisible');
      // The own avatar shows what the others see: disconnected.
      expect(await screen.findByRole('image', { name: 'Desconectado' })).toBeOnTheScreen();
      expect(screen.getAllByText('Invisible').length).toBeGreaterThan(1);
    });

    it('volver a "En línea" olvida el estado manual', async () => {
      await AsyncStorage.setItem('discordia.presence.u1', 'dnd');
      const { user } = await renderScreen();

      await user.press(await screen.findByRole('radio', { name: 'En línea' }));

      expect(presenceService.setManual).toHaveBeenCalledWith(null);
      await waitFor(async () => expect(await AsyncStorage.getItem('discordia.presence.u1')).toBeNull());
    });

    it('si el servidor no lo guarda, avisa y no cambia la opción marcada', async () => {
      jest.mocked(presenceService.setManual).mockRejectedValue(new Error('503'));
      const { user } = await renderScreen();

      await user.press(await screen.findByRole('radio', { name: 'No molestar' }));

      expect(await screen.findByText('No pudimos cambiar tu estado. Probá de nuevo.')).toBeOnTheScreen();
      expect(screen.getByRole('radio', { name: 'En línea' })).toBeChecked();
      expect(await AsyncStorage.getItem('discordia.presence.u1')).toBeNull();
    });
  });
});
