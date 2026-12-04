import { Text } from 'react-native';
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import {
  BAN_MEMBERS,
  KICK_MEMBERS,
  MANAGE_ROLES,
  PERMISSION_COPY,
  PublicProfilesProvider,
  formatMutedUntil,
  type HierarchyActor,
  type PublicProfileSource,
} from '@discordia/core';
import type { PresenceStatus, PublicProfiles, Role, ServerMember } from '@discordia/api';
import { membersService, rolesService } from '@/shared/api';
import { MembersSection } from './MembersSection';

jest.useFakeTimers();
jest.mock('@/shared/api', () => ({
  rolesService: { assignRole: jest.fn(), removeRole: jest.fn() },
  membersService: { banMember: jest.fn(), kickMember: jest.fn(), muteMember: jest.fn(), unmuteMember: jest.fn() },
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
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
  ['ana', { id: 'ana', name: 'Ana', avatarUrl: 'https://cdn/ana.png', bio: null }],
  ['verbose', { id: 'verbose', name: LONG_NAME, avatarUrl: null, bio: null }],
]);

interface Options {
  presence?: ReadonlyMap<string, PresenceStatus> | null;
  members?: ServerMember[];
  roles?: Role[];
  canManage?: boolean;
  canKick?: boolean;
  canBan?: boolean;
  canModerate?: boolean;
  renderMemberActions?: (member: ServerMember) => React.ReactNode;
  actor?: HierarchyActor;
}

const renderSection = async ({
  presence,
  members = [member('milton')],
  roles = [MODERADOR, ADMIN],
  canManage = true,
  canKick = false,
  canBan = false,
  canModerate = false,
  renderMemberActions,
  actor = BOSS,
}: Options = {}) => {
  const onRolesChange = jest.fn();
  const onMemberKicked = jest.fn();
  const onMemberBanned = jest.fn();
  const onMuteChanged = jest.fn();
  const onStale = jest.fn();
  const source: PublicProfileSource = {
    getPublicProfiles: async () => profiles,
    peekPublicProfile: () => undefined,
  };
  const user = userEvent.setup();
  await render(
    <PublicProfilesProvider source={source}>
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
    </PublicProfilesProvider>,
  );
  return { onRolesChange, onMemberKicked, onMemberBanned, onMuteChanged, onStale, user };
};

// A Switch reports through onValueChange, and act() is what flushes the re-render.
const toggleRole = (name: string, value: boolean) =>
  act(async () => {
    fireEvent(screen.getByLabelText(name), 'valueChange', value);
  });

describe('MembersSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the name of each member instead of their id', async () => {
    await renderSection();

    expect(await screen.findByText('Milton')).toBeOnTheScreen();
  });

  describe('photo and activity status (SCRUM-157 CA1, SCRUM-27)', () => {
    it('shows the photo of the member when there is one', async () => {
      await renderSection({ members: [member('ana')] });

      await screen.findByText('Ana');
      // Decorative, so hidden from the accessibility tree: the name next to it already says who it is.
      expect(screen.getByTestId('member-photo', { includeHiddenElements: true })).toHaveProp('source', {
        uri: 'https://cdn/ana.png',
      });
    });

    it('shows the initial of the name when there is no photo', async () => {
      await renderSection({ members: [member('milton')] });

      await screen.findByText('Milton');
      expect(screen.getByText('M')).toBeOnTheScreen();
      expect(screen.queryByTestId('member-photo', { includeHiddenElements: true })).not.toBeOnTheScreen();
    });

    it.each([
      ['online', 'En línea'],
      ['idle', 'Ausente'],
      ['dnd', 'No molestar'],
    ] as const)('draws the %s status of a member', async (status, label) => {
      await renderSection({ presence: new Map([['milton', status]]) });

      await screen.findByText('Milton');
      expect(screen.getByLabelText(label)).toBeOnTheScreen();
    });

    it('shows a member who is not in the snapshot as disconnected', async () => {
      await renderSection({ presence: new Map() });

      await screen.findByText('Milton');
      expect(screen.getByLabelText('Desconectado')).toBeOnTheScreen();
    });

    it('draws no dot while the status is not known', async () => {
      // Better nothing than a "disconnected" that may be false.
      await renderSection({ presence: null });

      await screen.findByText('Milton');
      expect(screen.queryByLabelText('Desconectado')).not.toBeOnTheScreen();
      expect(screen.queryByLabelText('En línea')).not.toBeOnTheScreen();
    });
  });

  it('counts the members', async () => {
    await renderSection({ members: [member('milton'), member('owner')] });

    expect(screen.getByText(PERMISSION_COPY.membersTitle(2))).toBeOnTheScreen();
  });

  it('names the member by their highest role', async () => {
    // The list arrives ordered by position, so the last one is the highest: it is the one the
    // backend's hierarchy uses to decide who can act on whom.
    await renderSection({ members: [member('milton', [MODERADOR, ADMIN])] });

    expect(await screen.findByText('Admin')).toBeOnTheScreen();
    expect(screen.queryByText('Moderador')).not.toBeOnTheScreen();
  });

  it('hides the edit affordance from whoever cannot manage roles', async () => {
    await renderSection({ canManage: false });
    await screen.findByText('Milton');

    expect(screen.queryByLabelText(PERMISSION_COPY.editMemberRoles('Milton'))).not.toBeOnTheScreen();
  });

  it('does not offer to edit the roles of the owner', async () => {
    // Nobody is above the owner, so the backend refuses it: offering it would only produce a 403.
    await renderSection({ members: [member('owner')] });

    expect(await screen.findByText('Bruno')).toBeOnTheScreen();
    expect(screen.queryByLabelText(PERMISSION_COPY.editMemberRoles('Bruno'))).not.toBeOnTheScreen();
  });

  it('gives a role and reports the new list', async () => {
    jest.mocked(rolesService.assignRole).mockResolvedValue();
    const { user, onRolesChange } = await renderSection();
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));
    await toggleRole('Moderador', true);

    expect(rolesService.assignRole).toHaveBeenCalledWith('srv', 'r1', 'milton');
    expect(onRolesChange).toHaveBeenCalledWith('milton', [MODERADOR]);
  });

  it('takes a role away and keeps the rest', async () => {
    // The effective permission is the OR of every role: removing one must not touch what the
    // others grant.
    jest.mocked(rolesService.removeRole).mockResolvedValue();
    const { user, onRolesChange } = await renderSection({
      members: [member('milton', [MODERADOR, ADMIN])],
    });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));
    await toggleRole('Moderador', false);

    expect(rolesService.removeRole).toHaveBeenCalledWith('srv', 'r1', 'milton');
    expect(onRolesChange).toHaveBeenCalledWith('milton', [ADMIN]);
  });

  it('shows the reason when the backend refuses and changes nothing', async () => {
    jest.mocked(rolesService.assignRole).mockRejectedValue({
      response: {
        data: { detail: 'No podés gestionar un rol que está en tu misma posición o por encima' },
      },
    });
    const { user, onRolesChange } = await renderSection();
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));
    await toggleRole('Admin', true);

    expect(await screen.findByText(/por encima/)).toBeOnTheScreen();
    expect(onRolesChange).not.toHaveBeenCalled();
  });

  it('says what to do when the server has no roles yet', async () => {
    const { user } = await renderSection({ roles: [] });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));

    expect(screen.getByText(PERMISSION_COPY.noRolesYet)).toBeOnTheScreen();
  });
});

describe('MembersSection: el perfil público', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('no ofrece expulsar a quien no tiene KICK_MEMBERS', async () => {
    await renderSection({ canKick: false });
    await screen.findByText('Milton');

    expect(screen.queryByLabelText(PERMISSION_COPY.kickMember('Milton'))).toBeNull();
  });

  it('nunca ofrece expulsar al dueño, que el backend rechaza', async () => {
    // Mostrarlo sería un botón cuyo único resultado posible es un 403.
    await renderSection({ members: [member('owner')], canKick: true });
    await screen.findByText('Bruno');

    expect(screen.queryByLabelText(PERMISSION_COPY.kickMember('Bruno'))).toBeNull();
  });

  it('nunca ofrece expulsarse a uno mismo', async () => {
    await renderSection({ members: [member('me')], canKick: true });

    expect(screen.queryByLabelText(/^Expulsar a /)).toBeNull();
  });

  it('avisa que puede volver con una invitación, igual que la web', async () => {
    const { user } = await renderSection({ canKick: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.kickMember('Milton')));

    expect(
      screen.getByText(PERMISSION_COPY.kickMemberWarning('Milton')),
    ).toBeOnTheScreen();
  });

  it('expulsa y saca al miembro de la lista', async () => {
    (membersService.kickMember as jest.Mock).mockResolvedValue(undefined);
    const { user, onMemberKicked } = await renderSection({ canKick: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.kickMember('Milton')));
    await user.press(screen.getByText(PERMISSION_COPY.kickConfirm));

    expect(membersService.kickMember).toHaveBeenCalledWith('srv', 'milton');
    expect(onMemberKicked).toHaveBeenCalledWith('milton');
  });

  it('muestra por qué el backend se negó a expulsar y deja al miembro en la lista', async () => {
    // La jerarquía es del backend: esta pantalla no conoce los roles de quien
    // expulsa, así que lo único honesto que puede hacer es repetir la negativa.
    (membersService.kickMember as jest.Mock).mockRejectedValue({
      response: {
        data: { detail: 'No podés moderar a un miembro con jerarquía igual o superior a la tuya' },
      },
    });
    const { user, onMemberKicked } = await renderSection({ canKick: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.kickMember('Milton')));
    await user.press(screen.getByText(PERMISSION_COPY.kickConfirm));

    expect(await screen.findByText(/jerarquía igual o superior/)).toBeOnTheScreen();
    expect(onMemberKicked).not.toHaveBeenCalled();
  });

  it('no expulsa si se cancela el diálogo', async () => {
    const { user, onMemberKicked } = await renderSection({ canKick: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.kickMember('Milton')));
    await user.press(screen.getByText(PERMISSION_COPY.kickCancel));

    expect(membersService.kickMember).not.toHaveBeenCalled();
    expect(onMemberKicked).not.toHaveBeenCalled();
  });

  it('no ofrece banear a quien no tiene BAN_MEMBERS', async () => {
    await renderSection({ canBan: false });
    await screen.findByText('Milton');

    expect(screen.queryByLabelText(PERMISSION_COPY.banMember('Milton'))).toBeNull();
  });

  it('nunca ofrece banear al dueño, que el backend rechaza', async () => {
    // Mostrarlo sería un botón cuyo único resultado posible es un 403.
    await renderSection({ members: [member('owner')], canBan: true });
    await screen.findByText('Bruno');

    expect(screen.queryByLabelText(PERMISSION_COPY.banMember('Bruno'))).toBeNull();
  });

  it('nunca ofrece banearse a uno mismo', async () => {
    await renderSection({ members: [member('me')], canBan: true });

    expect(screen.queryByLabelText(/^Banear a /)).toBeNull();
  });

  it('avisa que ninguna invitación lo trae de vuelta, igual que la web', async () => {
    const { user } = await renderSection({ canBan: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.banMember('Milton')));

    expect(
      screen.getByText(PERMISSION_COPY.banMemberWarning('Milton')),
    ).toBeOnTheScreen();
  });

  it('banea con el motivo y saca al miembro de la lista', async () => {
    (membersService.banMember as jest.Mock).mockResolvedValue(undefined);
    const { user, onMemberBanned } = await renderSection({ canBan: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.banMember('Milton')));
    await user.type(screen.getByLabelText(PERMISSION_COPY.banReasonLabel), 'spam');
    await user.press(screen.getByText(PERMISSION_COPY.banConfirm));

    expect(membersService.banMember).toHaveBeenCalledWith('srv', 'milton', 'spam');
    expect(onMemberBanned).toHaveBeenCalledWith('milton');
  });

  it('muestra por qué el backend se negó y deja al miembro en la lista', async () => {
    // La jerarquía es del backend: esta pantalla no conoce los roles de quien
    // banea, así que lo único honesto que puede hacer es repetir la negativa.
    (membersService.banMember as jest.Mock).mockRejectedValue({
      response: {
        data: { detail: 'No podés moderar a un miembro con jerarquía igual o superior a la tuya' },
      },
    });
    const { user, onMemberBanned } = await renderSection({ canBan: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.banMember('Milton')));
    await user.press(screen.getByText(PERMISSION_COPY.banConfirm));

    expect(await screen.findByText(/jerarquía igual o superior/)).toBeOnTheScreen();
    expect(onMemberBanned).not.toHaveBeenCalled();
  });

  it('no se puede cerrar con el botón atrás mientras el baneo está en vuelo', async () => {
    // El equivalente del fondo y la X de la web: `onRequestClose` es el botón
    // atrás de Android y no miraba `banning`. Si se cierra con la request
    // empezada y el backend la rechaza, el error no se ve nunca.
    (membersService.banMember as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { user } = await renderSection({ canBan: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.banMember('Milton')));
    await user.press(screen.getByText(PERMISSION_COPY.banConfirm));
    // `fireEvent` sube por los ancestros buscando el handler, así que
    // disparándolo sobre el título llega al `onRequestClose` del Modal. RNTL 14
    // ya no expone queries por tipo de componente.
    await act(async () => {
      fireEvent(screen.getByText(PERMISSION_COPY.banMemberTitle), 'requestClose');
    });

    expect(screen.getByText(PERMISSION_COPY.banMemberWarning('Milton'))).toBeOnTheScreen();
  });

  it('no banea si se cancela el diálogo', async () => {
    const { user, onMemberBanned } = await renderSection({ canBan: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.banMember('Milton')));
    await user.press(screen.getByText(PERMISSION_COPY.banCancel));

    expect(membersService.banMember).not.toHaveBeenCalled();
    expect(onMemberBanned).not.toHaveBeenCalled();
  });

  it('abre el perfil del miembro que se toca, igual que la web', async () => {
    const { user } = await renderSection();

    await user.press(await screen.findByText('Milton'));

    // The server goes along: the profile reads the status from its presence snapshot.
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/user/[userId]',
      params: { userId: 'milton', serverId: 'srv' },
    });
  });

  it('el nombre abre el perfil también para quien no gestiona roles', async () => {
    // Las dos acciones están separadas: el nombre lleva al perfil y el lápiz a
    // los roles, así que perder MANAGE_ROLES no esconde el perfil.
    const { user } = await renderSection({ canManage: false });

    await user.press(await screen.findByText('Milton'));

    expect(mockPush).toHaveBeenCalled();
  });

  it('draws the extra actions of each row', async () => {
    await renderSection({
      members: [member('milton'), member('owner')],
      renderMemberActions: (m) => <Text>Acción de {m.user_id}</Text>,
    });

    expect(await screen.findByText('Acción de milton')).toBeOnTheScreen();
    expect(screen.getByText('Acción de owner')).toBeOnTheScreen();
  });
});

describe('MembersSection con un rol eliminado (SCRUM-64)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('dice que el rol ya no existe y pide releer las listas', async () => {
    jest.mocked(rolesService.assignRole).mockRejectedValue({
      response: { status: 404, data: { detail: 'Ese rol ya no existe' } },
    });
    const { user, onStale } = await renderSection();
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));
    await toggleRole('Moderador', true);

    expect(await screen.findByText('Ese rol ya no existe')).toBeOnTheScreen();
    expect(onStale).toHaveBeenCalled();
  });

  it('no pide releer con un 403', async () => {
    jest.mocked(rolesService.assignRole).mockRejectedValue({
      response: { status: 403, data: { detail: 'No podés gestionar un rol que está en tu misma posición o por encima' } },
    });
    const { user, onStale } = await renderSection();
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));
    await toggleRole('Admin', true);

    await screen.findByText(/por encima/);
    expect(onStale).not.toHaveBeenCalled();
  });

  describe('according to the hierarchy', () => {
    it('offers to kick someone below, and not the other way around', async () => {
      await renderSection({ members: [member('milton', [MODERADOR])], canKick: true, actor: { ...BOSS, roles: [ADMIN] } });

      expect(await screen.findByLabelText(PERMISSION_COPY.kickMember('Milton'))).toBeOnTheScreen();
    });

    it('offers nothing on someone above', async () => {
      await renderSection({
        members: [member('milton', [ADMIN])],
        canKick: true,
        canBan: true,
        canModerate: true,
        actor: { ...BOSS, roles: [MODERADOR] },
      });
      await screen.findByText('Milton');

      expect(screen.queryByLabelText(PERMISSION_COPY.kickMember('Milton'))).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(PERMISSION_COPY.banMember('Milton'))).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(PERMISSION_COPY.editMemberRoles('Milton'))).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(PERMISSION_COPY.muteMember('Milton'))).not.toBeOnTheScreen();
    });

    it('offers nothing at the same height', async () => {
      await renderSection({
        members: [member('milton', [MODERADOR])],
        canKick: true,
        canBan: true,
        canModerate: true,
        actor: { ...BOSS, roles: [MODERADOR] },
      });
      await screen.findByText('Milton');

      expect(screen.queryByLabelText(PERMISSION_COPY.kickMember('Milton'))).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(PERMISSION_COPY.banMember('Milton'))).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(PERMISSION_COPY.editMemberRoles('Milton'))).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(PERMISSION_COPY.muteMember('Milton'))).not.toBeOnTheScreen();
    });

    it('lets the owner act on everyone else', async () => {
      await renderSection({
        members: [member('milton', [ADMIN])],
        canKick: true,
        canBan: true,
        actor: { ...BOSS, isOwner: true, roles: [] },
      });

      expect(await screen.findByLabelText(PERMISSION_COPY.kickMember('Milton'))).toBeOnTheScreen();
      expect(screen.getByLabelText(PERMISSION_COPY.banMember('Milton'))).toBeOnTheScreen();
      expect(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton'))).toBeOnTheScreen();
    });

    it('shows disabled the roles the editor cannot give, and does not call the API', async () => {
      const { user } = await renderSection({ members: [member('milton', [MODERADOR])], actor: { ...BOSS, roles: [ADMIN] } });
      await screen.findByText('Milton');

      await user.press(screen.getByLabelText(PERMISSION_COPY.editMemberRoles('Milton')));
      await toggleRole('Admin', true);

      expect(screen.getByLabelText('Admin')).toBeDisabled();
      expect(screen.getByLabelText('Moderador')).toBeEnabled();
      expect(rolesService.assignRole).not.toHaveBeenCalled();
    });
  });
});

describe('MembersSection mutes (SCRUM-71)', () => {
  const FUTURE = '2099-01-01T15:30:00Z';
  const PAST = '2020-01-01T15:30:00Z';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('offers the mute button with MODERATE_MEMBERS', async () => {
    await renderSection({ canModerate: true });
    await screen.findByText('Milton');

    expect(screen.getByLabelText('Silenciar a Milton')).toBeOnTheScreen();
  });

  it('offers no mute to whoever lacks MODERATE_MEMBERS', async () => {
    await renderSection({ canModerate: false });
    await screen.findByText('Milton');

    expect(screen.queryByLabelText('Silenciar a Milton')).toBeNull();
  });

  it('never offers to mute the owner or oneself, who the backend refuses', async () => {
    await renderSection({ members: [member('owner'), member('me')], canModerate: true });
    await screen.findByText('Bruno');

    expect(screen.queryByLabelText(/Silenciar a/)).toBeNull();
  });

  it('splits the row in two: name, role and mark above, the buttons below', async () => {
    await renderSection({
      members: [{ ...member('verbose', [MODERADOR]), muted_until: FUTURE }],
      canKick: true,
      canModerate: true,
    });
    const name = await screen.findByText(LONG_NAME);
    const badge = screen.getByText(PERMISSION_COPY.mutedBadge(formatMutedUntil(FUTURE)));

    // The name is the only thing that is cut; the mark is not.
    expect(name).toHaveProp('numberOfLines', 1);
    expect(badge.props.numberOfLines).toBeUndefined();
    // The role shares the name's line; the mark goes under it.
    expect(screen.getByText('Moderador').parent).toBe(name.parent);
    expect(badge.parent).not.toBe(name.parent);
    // The buttons live in their own row (its flex-wrap is a NativeWind class, which Jest does not compile).
    const actions = screen.getByTestId('member-actions-verbose');
    expect(actions).toContainElement(screen.getByLabelText(PERMISSION_COPY.kickMember(LONG_NAME)));
    expect(actions).toContainElement(screen.getByLabelText(PERMISSION_COPY.unmuteMember(LONG_NAME)));
    expect(actions).not.toContainElement(name);
    expect(actions).not.toContainElement(badge);
  });

  it('does not draw the actions row when the member has no buttons', async () => {
    await renderSection({ members: [member('milton')], canManage: false });
    await screen.findByText('Milton');

    expect(screen.queryByTestId('member-actions-milton')).toBeNull();
  });

  it('marks only the member who is muted, with the end of the mute', async () => {
    await renderSection({ members: [{ ...member('milton'), muted_until: FUTURE }, member('owner')] });
    await screen.findByText('Milton');

    expect(screen.getAllByText(/Silenciado hasta/)).toHaveLength(1);
    expect(screen.getByText(PERMISSION_COPY.mutedBadge(formatMutedUntil(FUTURE)))).toBeOnTheScreen();
  });

  it('does not mark a mute that already ended', async () => {
    await renderSection({ members: [{ ...member('milton'), muted_until: PAST }] });
    await screen.findByText('Milton');

    expect(screen.queryByText(/Silenciado hasta/)).toBeNull();
  });

  it('mutes from the row and asks for the list to be read again', async () => {
    jest.mocked(membersService.muteMember).mockResolvedValue({ user_id: 'milton', muted_until: FUTURE, muted_by: 'me' });
    const { user, onMuteChanged } = await renderSection({ canModerate: true });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText('Silenciar a Milton'));
    await user.press(screen.getByText('Silenciar'));

    expect(membersService.muteMember).toHaveBeenCalledWith('srv', 'milton', 60);
    expect(onMuteChanged).toHaveBeenCalled();
  });

  it('lifts the mute of a muted member from the same button', async () => {
    jest.mocked(membersService.unmuteMember).mockResolvedValue(undefined);
    const { user, onMuteChanged } = await renderSection({
      members: [{ ...member('milton'), muted_until: FUTURE }],
      canModerate: true,
    });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText('Levantar el silencio de Milton'));
    await user.press(screen.getByText('Levantar silencio'));

    expect(membersService.unmuteMember).toHaveBeenCalledWith('srv', 'milton');
    expect(onMuteChanged).toHaveBeenCalled();
  });
});
