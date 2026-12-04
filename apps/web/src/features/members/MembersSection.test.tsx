import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    BAN_MEMBERS,
    KICK_MEMBERS,
    MANAGE_ROLES,
    PERMISSION_COPY,
    PublicProfilesProvider,
    formatMutedUntil,
    type PresenceMap,
    type HierarchyActor,
    type PublicProfileSource,
} from '@discordia/core';
import type { PublicProfiles, Role, ServerMember } from '@discordia/api';
import { membersService, rolesService } from '@/shared/api';
import { ProfileViewerContext } from '@/shared/profile/ProfileViewerContext';
import { MembersSection } from './MembersSection';

vi.mock('@/shared/api', () => ({
    rolesService: { assignRole: vi.fn(), removeRole: vi.fn() },
    membersService: { banMember: vi.fn(), kickMember: vi.fn(), muteMember: vi.fn(), unmuteMember: vi.fn() },
}));
vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuth: () => ({ user: { id: 'me', name: 'Felipe', avatarUrl: null } }),
}));

const role = (id: string, name: string, position: number): Role => ({
    id,
    server_id: 'srv',
    name,
    is_default: false,
    permissions: 0,
    permission_names: [],
    position,
    created_at: '2026-10-01T00:00:00Z',
});

const MODERADOR = role('r1', 'Moderador', 1);
const ADMIN = role('r2', 'Admin', 5);
const TOP = role('r9', 'Fundador', 9);

// Who looks at the list: by default above every role of the tests, with the three permissions.
const BOSS: HierarchyActor = { isOwner: false, permissions: MANAGE_ROLES | KICK_MEMBERS | BAN_MEMBERS, roles: [TOP] };

const member = (userId: string, roles: Role[] = []): ServerMember => ({
    user_id: userId,
    joined_at: '2026-10-01T00:00:00Z',
    muted_until: null,
    roles,
});

const LONG_NAME = 'Un nombre de usuario larguisimo que no entra en ninguna fila de la lista';

const profiles: PublicProfiles = new Map([
    ['milton', { id: 'milton', name: 'Milton', avatarUrl: null, bio: null }],
    ['owner', { id: 'owner', name: 'Bruno', avatarUrl: null, bio: null }],
    ['verbose', { id: 'verbose', name: LONG_NAME, avatarUrl: null, bio: null }],
]);

interface Options {
    members?: ServerMember[];
    roles?: Role[];
    canManage?: boolean;
    canKick?: boolean;
    canBan?: boolean;
    canModerate?: boolean;
    renderMemberActions?: (member: ServerMember) => ReactNode;
    presence?: PresenceMap | null;
    people?: PublicProfiles;
    actor?: HierarchyActor;
}

const renderSection = ({
    members = [member('milton')],
    roles = [MODERADOR, ADMIN],
    canManage = true,
    canKick = false,
    canBan = false,
    canModerate = false,
    renderMemberActions,
    presence,
    people = profiles,
    actor = BOSS,
}: Options = {}) => {
    const onRolesChange = vi.fn();
    const onMemberKicked = vi.fn();
    const onMemberBanned = vi.fn();
    const onMuteChanged = vi.fn();
    const onStale = vi.fn();
    const openProfile = vi.fn();
    const source: PublicProfileSource = {
        getPublicProfiles: async () => people,
        peekPublicProfile: () => undefined,
    };
    render(
        <PublicProfilesProvider source={source}>
            <ProfileViewerContext.Provider value={{ openProfile }}>
                <MembersSection
                    serverId="srv"
                    members={members}
                    presence={presence}
                    roles={roles}
                    ownerId="owner"
                    canManage={canManage}
                    canKick={canKick}
                    canBan={canBan}
                    canModerate={canModerate}
                    onRolesChange={onRolesChange}
                    onMemberKicked={onMemberKicked}
                    onMemberBanned={onMemberBanned}
                    onMuteChanged={onMuteChanged}
                    renderMemberActions={renderMemberActions}
                    onStale={onStale}
                    actor={actor}
                />
            </ProfileViewerContext.Provider>
        </PublicProfilesProvider>,
    );
    return { onRolesChange, onMemberKicked, onMemberBanned, onMuteChanged, onStale, openProfile, user: userEvent.setup() };
};

describe('MembersSection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows the name of each member instead of their id', async () => {
        renderSection();

        expect(await screen.findByText('Milton')).toBeInTheDocument();
    });

    it('counts the members', () => {
        renderSection({ members: [member('milton'), member('owner')] });

        expect(screen.getByText('Miembros — 2')).toBeInTheDocument();
    });

    it('names the member by their highest role', async () => {
        // The list arrives ordered by position, so the last one is the highest: it is the
        // one the backend's hierarchy uses to decide who can act on whom.
        renderSection({ members: [member('milton', [MODERADOR, ADMIN])] });

        expect(await screen.findByText('Admin')).toBeInTheDocument();
        expect(screen.queryByText('Moderador')).not.toBeInTheDocument();
    });

    it('hides the edit button from whoever cannot manage roles', async () => {
        renderSection({ canManage: false });
        await screen.findByText('Milton');

        expect(screen.queryByTitle('Editar roles de Milton')).not.toBeInTheDocument();
    });

    it('does not offer to edit the roles of the owner', async () => {
        // Nobody is above the owner, so the backend refuses it: offering the button would
        // only produce a 403.
        renderSection({ members: [member('owner')] });

        expect(await screen.findByText('Bruno')).toBeInTheDocument();
        expect(screen.queryByTitle('Editar roles de Bruno')).not.toBeInTheDocument();
    });

    it('gives a role and reports the new list', async () => {
        vi.mocked(rolesService.assignRole).mockResolvedValue();
        const { user, onRolesChange } = renderSection();
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Editar roles de Milton'));
        await user.click(screen.getByRole('checkbox', { name: 'Moderador' }));

        expect(rolesService.assignRole).toHaveBeenCalledWith('srv', 'r1', 'milton');
        expect(onRolesChange).toHaveBeenCalledWith('milton', [MODERADOR]);
    });

    it('takes a role away and keeps the rest', async () => {
        // The effective permission is the OR of every role: removing one must not touch
        // what the others grant.
        vi.mocked(rolesService.removeRole).mockResolvedValue();
        const { user, onRolesChange } = renderSection({
            members: [member('milton', [MODERADOR, ADMIN])],
        });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Editar roles de Milton'));
        await user.click(screen.getByRole('checkbox', { name: 'Moderador' }));

        expect(rolesService.removeRole).toHaveBeenCalledWith('srv', 'r1', 'milton');
        expect(onRolesChange).toHaveBeenCalledWith('milton', [ADMIN]);
    });

    it('shows the reason when the backend refuses and changes nothing', async () => {
        vi.mocked(rolesService.assignRole).mockRejectedValue({
            response: { data: { detail: 'No podés gestionar un rol que está en tu misma posición o por encima' } },
        });
        const { user, onRolesChange } = renderSection();
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Editar roles de Milton'));
        await user.click(screen.getByRole('checkbox', { name: 'Admin' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/por encima/);
        expect(onRolesChange).not.toHaveBeenCalled();
    });

    it('says what to do when the server has no roles yet', async () => {
        const { user } = renderSection({ roles: [] });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Editar roles de Milton'));

        expect(screen.getByText(/todavía no tiene roles/)).toBeInTheDocument();
    });

    it('offers no kick to whoever lacks KICK_MEMBERS', async () => {
        renderSection({ canKick: false });
        await screen.findByText('Milton');

        expect(screen.queryByTitle('Expulsar a Milton')).not.toBeInTheDocument();
    });

    it('never offers to kick the owner, who the backend refuses', async () => {
        // Rendering it would mean a button whose only possible outcome is a 403.
        renderSection({ members: [member('owner')], canKick: true });
        await screen.findByText('Bruno');

        expect(screen.queryByTitle('Expulsar a Bruno')).not.toBeInTheDocument();
    });

    it('never offers to kick oneself', async () => {
        renderSection({ members: [member('me')], canKick: true });

        expect(screen.queryByTitle(/Expulsar a/)).not.toBeInTheDocument();
    });

    it('warns that the kicked member can come back with an invitation', async () => {
        // It is what sets a kick apart from a ban, and the half a moderator may get wrong.
        const { user } = renderSection({ canKick: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Expulsar a Milton'));

        expect(screen.getByText(/Puede volver a entrar con una nueva invitación/)).toBeInTheDocument();
    });

    it('kicks and takes the member off the list', async () => {
        vi.mocked(membersService.kickMember).mockResolvedValue(undefined);
        const { user, onMemberKicked } = renderSection({ canKick: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Expulsar a Milton'));
        await user.click(screen.getByRole('button', { name: 'Expulsar' }));

        expect(membersService.kickMember).toHaveBeenCalledWith('srv', 'milton');
        expect(onMemberKicked).toHaveBeenCalledWith('milton');
    });

    it('shows why the backend refused a kick and keeps the member on the list', async () => {
        // The hierarchy lives in `community`: this screen does not know the roles of the
        // caller, so the only honest thing it can do is repeat the refusal.
        vi.mocked(membersService.kickMember).mockRejectedValue({
            response: {
                data: {
                    detail: 'No podés moderar a un miembro con jerarquía igual o superior a la tuya',
                },
            },
        });
        const { user, onMemberKicked } = renderSection({ canKick: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Expulsar a Milton'));
        await user.click(screen.getByRole('button', { name: 'Expulsar' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/jerarquía igual o superior/);
        expect(onMemberKicked).not.toHaveBeenCalled();
    });

    it('does not kick when the dialog is dismissed', async () => {
        const { user, onMemberKicked } = renderSection({ canKick: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Expulsar a Milton'));
        await user.click(screen.getByRole('button', { name: 'Cancelar' }));

        expect(membersService.kickMember).not.toHaveBeenCalled();
        expect(onMemberKicked).not.toHaveBeenCalled();
    });

    it('offers no ban to whoever lacks BAN_MEMBERS', async () => {
        renderSection({ canBan: false });
        await screen.findByText('Milton');

        expect(screen.queryByTitle('Banear a Milton')).not.toBeInTheDocument();
    });

    it('never offers to ban the owner, who the backend refuses', async () => {
        // Rendering it would mean a button whose only possible outcome is a 403.
        renderSection({ members: [member('owner')], canBan: true });
        await screen.findByText('Bruno');

        expect(screen.queryByTitle('Banear a Bruno')).not.toBeInTheDocument();
    });

    it('never offers to ban oneself', async () => {
        renderSection({ members: [member('me')], canBan: true });

        expect(screen.queryByTitle(/Banear a/)).not.toBeInTheDocument();
    });

    it('warns that an invitation will not bring the banned member back', async () => {
        // It is the half of the ban a moderator cannot guess from the word.
        const { user } = renderSection({ canBan: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Banear a Milton'));

        expect(screen.getByText(/no va a poder volver a entrar con ninguna invitación/)).toBeInTheDocument();
    });

    it('bans with the reason and takes the member off the list', async () => {
        vi.mocked(membersService.banMember).mockResolvedValue(undefined);
        const { user, onMemberBanned } = renderSection({ canBan: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Banear a Milton'));
        await user.type(screen.getByLabelText('Motivo (opcional)'), 'spam');
        await user.click(screen.getByRole('button', { name: 'Banear' }));

        expect(membersService.banMember).toHaveBeenCalledWith('srv', 'milton', 'spam');
        expect(onMemberBanned).toHaveBeenCalledWith('milton');
    });

    it('bans without a reason, which is optional', async () => {
        vi.mocked(membersService.banMember).mockResolvedValue(undefined);
        const { user, onMemberBanned } = renderSection({ canBan: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Banear a Milton'));
        await user.click(screen.getByRole('button', { name: 'Banear' }));

        expect(membersService.banMember).toHaveBeenCalledWith('srv', 'milton', '');
        expect(onMemberBanned).toHaveBeenCalledWith('milton');
    });

    it('shows why the backend refused and keeps the member on the list', async () => {
        // The hierarchy lives in `community`: this screen does not know the roles of the
        // caller, so the only honest thing it can do is repeat the refusal.
        vi.mocked(membersService.banMember).mockRejectedValue({
            response: {
                data: {
                    detail: 'No podés moderar a un miembro con jerarquía igual o superior a la tuya',
                },
            },
        });
        const { user, onMemberBanned } = renderSection({ canBan: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Banear a Milton'));
        await user.click(screen.getByRole('button', { name: 'Banear' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/jerarquía igual o superior/);
        expect(onMemberBanned).not.toHaveBeenCalled();
    });

    it('no se puede cerrar mientras el baneo está en vuelo', async () => {
        // Si se cierra con la request empezada y el backend la rechaza, el error
        // no se ve nunca. El fondo y la X no miraban `banning`.
        vi.mocked(membersService.banMember).mockReturnValue(new Promise(() => {}));
        const { user } = renderSection({ canBan: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Banear a Milton'));
        await user.click(screen.getByRole('button', { name: 'Banear' }));
        await user.click(screen.getByLabelText('Cerrar'));

        expect(screen.getByText(/no va a poder volver a entrar/)).toBeInTheDocument();
    });

    it('does not ban when the dialog is dismissed', async () => {
        const { user, onMemberBanned } = renderSection({ canBan: true });
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Banear a Milton'));
        await user.click(screen.getByRole('button', { name: 'Cancelar' }));

        expect(membersService.banMember).not.toHaveBeenCalled();
        expect(onMemberBanned).not.toHaveBeenCalled();
    });

    it('draws the extra actions of each row', async () => {
        renderSection({
            members: [member('milton'), member('owner')],
            renderMemberActions: (m) => <button>Acción de {m.user_id}</button>,
        });

        expect(await screen.findByRole('button', { name: 'Acción de milton' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Acción de owner' })).toBeInTheDocument();
    });

    it('opens the public profile of the member that was clicked', async () => {
        const { user, openProfile } = renderSection();

        await user.click(await screen.findByText('Milton'));

        expect(openProfile).toHaveBeenCalledWith('milton');
    });
});

describe('MembersSection photo and status', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const withPhoto: PublicProfiles = new Map([
        ['milton', { id: 'milton', name: 'Milton', avatarUrl: 'https://img.test/milton.png', bio: null }],
    ]);

    it('shows the photo of the member (SCRUM-157, CA1)', async () => {
        renderSection({ people: withPhoto });
        await screen.findByText('Milton');

        // Decorative: the name is right next to it.
        expect(screen.getByRole('presentation')).toHaveAttribute('src', 'https://img.test/milton.png');
    });

    it('shows the initial of whoever has no photo', async () => {
        renderSection();
        await screen.findByText('Milton');

        expect(screen.getByText('M')).toBeInTheDocument();
        expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
    });

    it.each([
        ['online', 'En línea'],
        ['idle', 'Ausente'],
        ['dnd', 'No molestar'],
    ] as const)('marks a member that is %s as "%s"', async (status, label) => {
        renderSection({ presence: new Map([['milton', status]]) });
        await screen.findByText('Milton');

        expect(screen.getByRole('img', { name: label })).toBeInTheDocument();
    });

    it('marks as disconnected whoever is not in the presence map', async () => {
        renderSection({ presence: new Map() });
        await screen.findByText('Milton');

        expect(screen.getByRole('img', { name: 'Desconectado' })).toBeInTheDocument();
    });

    it('draws no status while it is not known', async () => {
        renderSection({ presence: null });
        await screen.findByText('Milton');

        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });
});

describe('MembersSection with a deleted role', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('says the role no longer exists and asks for the lists to be read again', async () => {
        vi.mocked(rolesService.assignRole).mockRejectedValue({
            response: { status: 404, data: { detail: 'Ese rol ya no existe' } },
        });
        const { user, onStale } = renderSection();
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Editar roles de Milton'));
        await user.click(screen.getByRole('checkbox', { name: 'Moderador' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Ese rol ya no existe');
        expect(onStale).toHaveBeenCalled();
    });

    it('does not ask for the lists again on a 403', async () => {
        vi.mocked(rolesService.assignRole).mockRejectedValue({
            response: { status: 403, data: { detail: 'No podés gestionar un rol que está en tu misma posición o por encima' } },
        });
        const { user, onStale } = renderSection();
        await screen.findByText('Milton');

        await user.click(screen.getByTitle('Editar roles de Milton'));
        await user.click(screen.getByRole('checkbox', { name: 'Admin' }));

        await screen.findByRole('alert');
        expect(onStale).not.toHaveBeenCalled();
    });

    describe('according to the hierarchy', () => {
        it('offers to kick someone below, and not the other way around', async () => {
            renderSection({
                members: [member('milton', [MODERADOR])],
                canKick: true,
                actor: { ...BOSS, roles: [ADMIN] },
            });
            expect(await screen.findByTitle('Expulsar a Milton')).toBeInTheDocument();
        });

        it('offers nothing on someone above', async () => {
            renderSection({
                members: [member('milton', [ADMIN])],
                canKick: true,
                canBan: true,
                canModerate: true,
                actor: { ...BOSS, roles: [MODERADOR] },
            });
            await screen.findByText('Milton');

            expect(screen.queryByTitle('Expulsar a Milton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('Banear a Milton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('Editar roles de Milton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('Silenciar a Milton')).not.toBeInTheDocument();
        });

        it('offers nothing at the same height', async () => {
            renderSection({
                members: [member('milton', [MODERADOR])],
                canKick: true,
                canBan: true,
                canModerate: true,
                actor: { ...BOSS, roles: [MODERADOR] },
            });
            await screen.findByText('Milton');

            expect(screen.queryByTitle('Expulsar a Milton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('Banear a Milton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('Editar roles de Milton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('Silenciar a Milton')).not.toBeInTheDocument();
        });

        it('lets the owner act on everyone else', async () => {
            renderSection({
                members: [member('milton', [ADMIN])],
                canKick: true,
                canBan: true,
                actor: { ...BOSS, isOwner: true, roles: [] },
            });

            expect(await screen.findByTitle('Expulsar a Milton')).toBeInTheDocument();
            expect(screen.getByTitle('Banear a Milton')).toBeInTheDocument();
            expect(screen.getByTitle('Editar roles de Milton')).toBeInTheDocument();
        });

        it('shows disabled the roles the editor cannot give, and does not call the API', async () => {
            const { user } = renderSection({
                members: [member('milton', [MODERADOR])],
                actor: { ...BOSS, roles: [ADMIN] },
            });
            await screen.findByText('Milton');

            await user.click(screen.getByTitle('Editar roles de Milton'));
            const admin = screen.getByRole('checkbox', { name: 'Admin' });
            await user.click(admin);

            expect(admin).toBeDisabled();
            expect(screen.getByRole('checkbox', { name: 'Moderador' })).toBeEnabled();
            expect(rolesService.assignRole).not.toHaveBeenCalled();
        });
    });

    describe('mutes (SCRUM-71)', () => {
        const FUTURE = '2099-01-01T15:30:00Z';
        const PAST = '2020-01-01T15:30:00Z';

        it('offers the mute button with MODERATE_MEMBERS', async () => {
            renderSection({ canModerate: true });
            await screen.findByText('Milton');

            expect(screen.getByTitle('Silenciar a Milton')).toBeInTheDocument();
        });

        it('offers no mute to whoever lacks MODERATE_MEMBERS', async () => {
            renderSection({ canModerate: false });
            await screen.findByText('Milton');

            expect(screen.queryByTitle('Silenciar a Milton')).not.toBeInTheDocument();
        });

        it('never offers to mute the owner or oneself, who the backend refuses', async () => {
            renderSection({ members: [member('owner'), member('me')], canModerate: true });
            await screen.findByText('Bruno');

            expect(screen.queryByTitle(/Silenciar a/)).not.toBeInTheDocument();
        });

        it('marks only the member who is muted, with the end of the mute', async () => {
            const muted: ServerMember = { ...member('milton'), muted_until: FUTURE };
            renderSection({ members: [muted, member('ana')] });
            await screen.findByText('Milton');

            expect(screen.getAllByText(/Silenciado hasta/)).toHaveLength(1);
            expect(screen.getByText(PERMISSION_COPY.mutedBadge(formatMutedUntil(FUTURE)))).toBeInTheDocument();
        });

        it('puts the mark on its own line, under a name that is too long, without cutting the role or the mark', async () => {
            renderSection({ members: [{ ...member('verbose', [MODERADOR]), muted_until: FUTURE }] });
            const name = await screen.findByText(LONG_NAME);
            const badge = screen.getByTestId('muted-badge');
            const role = screen.getByText('Moderador');

            // Only the name gives way, with an ellipsis; the role and the mark are never truncated.
            expect(name).toHaveClass('truncate');
            expect(role).not.toHaveClass('truncate');
            expect(role).toHaveClass('shrink-0');
            expect(badge).not.toHaveClass('truncate');
            expect(badge).toHaveTextContent(PERMISSION_COPY.mutedBadge(formatMutedUntil(FUTURE)));
            // The mark is not on the name's line: it is a sibling of that line, right below it.
            const nameLine = name.parentElement as HTMLElement;
            expect(nameLine).toContainElement(role);
            expect(nameLine).not.toContainElement(badge);
            expect(nameLine.nextElementSibling).toBe(badge);
        });

        it('keeps the buttons out of the way of the name: a floating container, apart from it', async () => {
            const { user } = renderSection({
                members: [member('verbose', [MODERADOR])],
                canKick: true,
                canBan: true,
                canModerate: true,
            });
            const name = await screen.findByText(LONG_NAME);
            const actions = screen.getByTestId('member-actions-verbose');

            // Not inside the profile button, so the name keeps the whole width of the row.
            expect(actions).not.toContainElement(name);
            expect(name.closest('button')).not.toContainElement(actions);
            for (const title of [
                PERMISSION_COPY.editMemberRoles(LONG_NAME),
                PERMISSION_COPY.kickMember(LONG_NAME),
                PERMISSION_COPY.banMember(LONG_NAME),
                PERMISSION_COPY.muteMember(LONG_NAME),
            ]) {
                expect(actions).toContainElement(screen.getByTitle(title));
            }
            // Out of the flow, hidden and not clickable until hover or keyboard focus (jsdom cannot hover).
            expect(actions).toHaveClass('absolute', 'opacity-0', 'pointer-events-none');
            expect(actions).toHaveClass('group-hover/member:opacity-100', 'group-hover/member:pointer-events-auto');
            expect(actions).toHaveClass('group-focus-within/member:opacity-100', 'group-focus-within/member:pointer-events-auto');
            // Without hover (touch) they sit in a second line, wrapping.
            expect(actions).toHaveClass('[@media(hover:none)]:static', '[@media(hover:none)]:flex-wrap');
            // Still reachable: the buttons work.
            await user.click(screen.getByTitle(PERMISSION_COPY.muteMember(LONG_NAME)));
            expect(await screen.findByRole('button', { name: 'Silenciar' })).toBeInTheDocument();
        });

        it('does not draw the actions container when the row has no buttons', async () => {
            renderSection({
                members: [member('owner'), member('me')],
                canManage: false,
                canKick: true,
                canBan: true,
                canModerate: true,
            });
            await screen.findByText('Bruno');

            // The owner and oneself are never a target.
            expect(screen.queryByTestId('member-actions-owner')).not.toBeInTheDocument();
            expect(screen.queryByTestId('member-actions-me')).not.toBeInTheDocument();
        });

        it('does not mark a mute that already ended', async () => {
            renderSection({ members: [{ ...member('milton'), muted_until: PAST }] });
            await screen.findByText('Milton');

            expect(screen.queryByText(/Silenciado hasta/)).not.toBeInTheDocument();
        });

        it('mutes from the row and asks for the list to be read again', async () => {
            vi.mocked(membersService.muteMember).mockResolvedValue({ user_id: 'milton', muted_until: FUTURE, muted_by: 'me' });
            const { user, onMuteChanged } = renderSection({ canModerate: true });
            await screen.findByText('Milton');

            await user.click(screen.getByTitle('Silenciar a Milton'));
            await user.click(screen.getByRole('button', { name: 'Silenciar' }));

            expect(membersService.muteMember).toHaveBeenCalledWith('srv', 'milton', 60);
            expect(onMuteChanged).toHaveBeenCalled();
        });

        it('lifts the mute of a muted member from the same button', async () => {
            vi.mocked(membersService.unmuteMember).mockResolvedValue(undefined);
            const { user, onMuteChanged } = renderSection({
                members: [{ ...member('milton'), muted_until: FUTURE }],
                canModerate: true,
            });
            await screen.findByText('Milton');

            await user.click(screen.getByTitle('Levantar el silencio de Milton'));
            await user.click(screen.getByRole('button', { name: 'Levantar silencio' }));

            expect(membersService.unmuteMember).toHaveBeenCalledWith('srv', 'milton');
            expect(onMuteChanged).toHaveBeenCalled();
        });
    });
});

