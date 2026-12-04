import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '@discordia/api';
import { ProfilePopup } from './ProfilePopup';

const signOut = vi.fn();
const onOpenPlatformStatus = vi.fn();

// The popup now reads signOut from the auth context, which these tests do not provide.
vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuth: () => ({ signOut }),
}));

const presence = { manual: null, status: 'online' as const, saving: false, failed: false, choose: vi.fn() };

describe('ProfilePopup', () => {
    const mockUser: User = {
        id: '1',
        email: 'milton@example.com',
        role: 'user',
        name: 'Milton',
        bio: 'Desarrollador de software',
        createdAt: '2023-10-01T12:00:00Z',
    };

    it('renderiza la información del usuario correctamente', () => {
        render(
            <ProfilePopup
                presence={presence}
                user={mockUser}
                onClose={vi.fn()}
                onEditProfile={vi.fn()}
                onOpenPlatformStatus={onOpenPlatformStatus}
            />
        );

        expect(screen.getByText('Milton')).toBeInTheDocument();
        expect(screen.getByText('Sobre mí')).toBeInTheDocument();
        expect(screen.getByText('Desarrollador de software')).toBeInTheDocument();
        expect(screen.getByText('Miembro desde')).toBeInTheDocument();

        expect(screen.getByText(/1 de octubre de 2023/i)).toBeInTheDocument();
    });

    it('llama a onClose y onEditProfile cuando se hace clic en "Editar perfil"', async () => {
        const onClose = vi.fn();
        const onEditProfile = vi.fn();
        const user = userEvent.setup();

        render(
            <ProfilePopup
                presence={presence}
                user={mockUser}
                onClose={onClose}
                onEditProfile={onEditProfile}
                onOpenPlatformStatus={onOpenPlatformStatus}
            />
        );

        const editButton = screen.getByRole('button', { name: /editar perfil/i });
        await user.click(editButton);

        expect(onClose).toHaveBeenCalledOnce();
        expect(onEditProfile).toHaveBeenCalledOnce();
    });

    it('muestra "Cerrar sesión" y cierra la sesión al hacer clic', async () => {
        render(<ProfilePopup presence={presence} user={mockUser} onClose={vi.fn()} onEditProfile={vi.fn()} onOpenPlatformStatus={onOpenPlatformStatus} />);

        await userEvent.setup().click(screen.getByRole('button', { name: 'Cerrar sesión' }));

        expect(signOut).toHaveBeenCalledOnce();
    });

    it('abre el estado de la plataforma desde el perfil', async () => {
        render(<ProfilePopup presence={presence} user={mockUser} onClose={vi.fn()} onEditProfile={vi.fn()} onOpenPlatformStatus={onOpenPlatformStatus} />);

        await userEvent.setup().click(screen.getByRole('button', { name: 'Estado de la plataforma' }));

        expect(onOpenPlatformStatus).toHaveBeenCalledOnce();
    });
});