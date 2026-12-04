import { render, screen, userEvent, within } from '@testing-library/react-native';
import {
  MANAGE_ROLES,
  PERMISSION_COPY,
  ROLE_REORDER_TEXTS,
  roleColor,
  PublicProfilesProvider,
  type PublicProfileSource,
  type RoleDeletionActor,
} from '@discordia/core';
import type { PublicProfiles, Role, ServerMember } from '@discordia/api';
import { rolesService } from '@/shared/api';
import { RolesSection } from './RolesSection';

jest.useFakeTimers();
jest.mock('@/shared/api', () => ({
  rolesService: {
    createRole: jest.fn(),
    updateRolePermissions: jest.fn(),
    setDefaultRole: jest.fn(),
    deleteRole: jest.fn(),
    listRoles: jest.fn(),
    listRolesVersioned: jest.fn(),
    reorderRoles: jest.fn(),
  },
}));
jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
  useAuth: () => ({ user: { id: 'me', name: 'Felipe', avatarUrl: null } }),
}));

const role = (id: string, name: string): Role => ({
  id,
  server_id: 'srv',
  name,
  is_default: false,
  permissions: 0,
  permission_names: [],
  position: 0,
  created_at: '2026-10-01T00:00:00Z',
});

const MODERADOR = role('r2', 'Moderador');
const EVERYONE = role('r1', 'everyone');

const member = (userId: string, roles: Role[] = []): ServerMember => ({
  user_id: userId,
  joined_at: '2026-10-01T00:00:00Z',
  muted_until: null,
  roles,
});

const profiles: PublicProfiles = new Map([
  ['milton', { id: 'milton', name: 'Milton', avatarUrl: null, bio: null }],
  ['owner', { id: 'owner', name: 'Bruno', avatarUrl: null, bio: null }],
]);

interface Options {
  roles?: Role[];
  members?: ServerMember[];
  canManage?: boolean;
  actor?: RoleDeletionActor;
}

const renderSection = async ({
  roles = [MODERADOR],
  members = [],
  canManage = true,
  actor,
}: Options = {}) => {
  const onRoleDeleted = jest.fn();
  const source: PublicProfileSource = {
    getPublicProfiles: async () => profiles,
    peekPublicProfile: () => undefined,
  };
  const user = userEvent.setup();
  await render(
    <PublicProfilesProvider source={source}>
      <RolesSection
        serverId="srv"
        roles={roles}
        members={members}
        ownerId="owner"
        canManage={canManage}
        onRoleCreated={jest.fn()}
        onRoleUpdated={jest.fn()}
        actor={actor}
        onRoleDeleted={onRoleDeleted}
      />
    </PublicProfilesProvider>,
  );
  return { user, onRoleDeleted };
};

const openMembersOf = (roleName: string) =>
  screen.getByLabelText(PERMISSION_COPY.viewRoleMembers(roleName));

describe('RolesSection: ver quién tiene un rol (SCRUM-67)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lista solo a los miembros que tienen el rol que se pidió', async () => {
    const { user } = await renderSection({
      roles: [EVERYONE, MODERADOR],
      members: [member('milton', [MODERADOR]), member('owner', [EVERYONE])],
    });

    await user.press(openMembersOf('Moderador'));

    expect(await screen.findByText('Milton')).toBeOnTheScreen();
    expect(screen.queryByText('Bruno')).toBeNull();
  });

  it('cuenta cuántos lo tienen, que es de lo que se trata la auditoría', async () => {
    const { user } = await renderSection({
      members: [member('milton', [MODERADOR]), member('owner', [MODERADOR])],
    });

    await user.press(openMembersOf('Moderador'));

    expect(screen.getByText(new RegExp(PERMISSION_COPY.membersTitle(2)))).toBeOnTheScreen();
  });

  it('dice que el rol está vacío en vez de mostrar una lista en blanco', async () => {
    // Un rol se crea sin nadie, así que es un estado normal y no un error: el
    // texto tiene que decir cómo se asigna.
    const { user } = await renderSection({ members: [member('milton')] });

    await user.press(openMembersOf('Moderador'));

    expect(screen.getByText(PERMISSION_COPY.noMembersWithRole)).toBeOnTheScreen();
  });

  it('marca al dueño, que tiene todos los roles por ser el dueño', async () => {
    const { user } = await renderSection({ members: [member('owner', [MODERADOR])] });

    await user.press(openMembersOf('Moderador'));

    expect(await screen.findByLabelText(PERMISSION_COPY.ownerMark)).toBeOnTheScreen();
  });

  it('no le ofrece la lista a quien no gestiona roles', async () => {
    await renderSection({ canManage: false });

    expect(screen.queryByLabelText(PERMISSION_COPY.viewRoleMembers('Moderador'))).toBeNull();
  });

  it('las dos acciones de la fila son distintas: miembros y permisos', async () => {
    // Antes el nombre entero abría los permisos. Si volviera a ser así, la
    // acción de miembros quedaría tapada por la de permisos.
    const { user } = await renderSection();

    await user.press(openMembersOf('Moderador'));

    expect(screen.getByText(PERMISSION_COPY.roleMembersTitle)).toBeOnTheScreen();
    expect(screen.queryByText(PERMISSION_COPY.rolePermissionsTitle)).toBeNull();
  });
});

describe('RolesSection: eliminar un rol (SCRUM-64)', () => {
  const mine = { ...role('mine', 'Admin'), position: 5 };
  const below = { ...role('x', 'Moderador'), position: 2 };
  const everyone = { ...role('everyone', 'everyone'), is_default: true };
  const manager: RoleDeletionActor = { isOwner: false, permissions: MANAGE_ROLES, roles: [mine] };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('no lo ofrece sin MANAGE_ROLES', async () => {
    await renderSection({ roles: [mine, below], actor: { ...manager, permissions: 0 } });

    expect(screen.queryByLabelText('Eliminar el rol Moderador')).not.toBeOnTheScreen();
  });

  it('no lo ofrece en un rol a la altura de quien elimina', async () => {
    await renderSection({ roles: [mine, below], actor: manager });

    expect(screen.queryByLabelText('Eliminar el rol Admin')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Eliminar el rol Moderador')).toBeOnTheScreen();
  });

  it('explica el rol por defecto sin pedir confirmación', async () => {
    const { user } = await renderSection({ roles: [mine, everyone], actor: manager });

    await user.press(screen.getByLabelText('Eliminar el rol everyone'));

    expect(
      screen.getByText('Es el rol por defecto. Elegí otro rol por defecto antes de eliminarlo'),
    ).toBeOnTheScreen();
    expect(rolesService.deleteRole).not.toHaveBeenCalled();
  });

  it('elimina el rol después de confirmar y le avisa a la app', async () => {
    jest.mocked(rolesService.deleteRole).mockResolvedValue(undefined);
    const { user, onRoleDeleted } = await renderSection({ roles: [mine, below], actor: manager });

    await user.press(screen.getByLabelText('Eliminar el rol Moderador'));
    expect(screen.getByText('¿Eliminar el rol Moderador? Esta acción no se puede deshacer.')).toBeOnTheScreen();
    await user.press(screen.getByText('Eliminar'));

    expect(rolesService.deleteRole).toHaveBeenCalledWith('srv', 'x');
    expect(onRoleDeleted).toHaveBeenCalledWith('x');
  });

  it('ofrece reintentar cuando se corta la conexión', async () => {
    jest.mocked(rolesService.deleteRole).mockRejectedValue({ isAxiosError: true, response: undefined });
    jest.mocked(rolesService.listRoles).mockRejectedValue({ isAxiosError: true, response: undefined });
    const { user } = await renderSection({ roles: [mine, below], actor: manager });

    await user.press(screen.getByLabelText('Eliminar el rol Moderador'));
    await user.press(screen.getByText('Eliminar'));

    expect(await screen.findByText('Reintentar')).toBeOnTheScreen();
    expect(screen.getByText('No hay conexión.')).toBeOnTheScreen();
  });
});

describe('RolesSection: reordenar roles (SCRUM-65)', () => {
  const at = (id: string, name: string, position: number, permissions = 0): Role => ({ ...role(id, name), position, permissions });
  const top = at('w', 'Fundador', 4);
  const mine = at('z', 'Admin', 3, MANAGE_ROLES);
  const y = at('y', 'Moderador', 2);
  const x = at('x', 'Escritor', 1);
  const everyone = { ...at('everyone', 'everyone', 0), is_default: true };
  const listed = [everyone, x, y, mine, top];
  const manager: RoleDeletionActor = { isOwner: false, permissions: MANAGE_ROLES, roles: [everyone, mine] };
  const reorderButton = () => screen.queryByLabelText(ROLE_REORDER_TEXTS.title);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('muestra primero el rol más alto, cada uno con el escudo de su color y sin candado', async () => {
    await renderSection({ roles: listed, actor: manager });

    // The default role carries its badge in the same text, so only the start is matched.
    const names = screen
      .getAllByText(/^(Fundador|Admin|Moderador|Escritor|everyone)/)
      .map(e => [e.props.children].flat()[0]);
    expect(names).toEqual(['Fundador', 'Admin', 'Moderador', 'Escritor', 'everyone']);
    expect(screen.getAllByTestId('shield-icon').map(icon => icon.props.fill)).toEqual(
      [top, mine, y, x, everyone].map(roleColor),
    );
    expect(screen.queryByTestId('lock-icon')).toBeNull();
  });

  it('ofrece "Reordenar" con MANAGE_ROLES y dos roles que se pueden mover', async () => {
    await renderSection({ roles: listed, actor: manager });

    expect(reorderButton()).toBeOnTheScreen();
  });

  it('no lo ofrece sin MANAGE_ROLES', async () => {
    await renderSection({ roles: listed, actor: { ...manager, permissions: 0 } });

    expect(reorderButton()).toBeNull();
  });

  it('no lo ofrece con un solo rol que se pueda mover', async () => {
    await renderSection({ roles: listed, actor: { ...manager, roles: [everyone, x] } });

    expect(reorderButton()).toBeNull();
  });

  it('no ofrece editar los permisos del rol más alto de quien mira ni de los de arriba', async () => {
    await renderSection({ roles: listed, actor: manager });

    expect(screen.queryByLabelText(PERMISSION_COPY.editRolePermissions('Admin'))).toBeNull();
    expect(screen.queryByLabelText(PERMISSION_COPY.editRolePermissions('Fundador'))).toBeNull();
    expect(screen.getByLabelText(PERMISSION_COPY.editRolePermissions('Moderador'))).toBeOnTheScreen();
  });

  it('abre la ventana al tocar "Reordenar"', async () => {
    jest.mocked(rolesService.listRolesVersioned).mockResolvedValue({ roles: listed, etag: '"v1"' });
    const { user } = await renderSection({ roles: listed, actor: manager });

    await user.press(reorderButton()!);

    expect(await screen.findByText(ROLE_REORDER_TEXTS.subtitleMobile)).toBeOnTheScreen();
    expect(await screen.findByTestId('handle-y')).toBeOnTheScreen();
    expect(within(screen.getByTestId('role-row-z')).getByTestId('lock-icon')).toBeOnTheScreen();
    expect(rolesService.listRolesVersioned).toHaveBeenCalledWith('srv');
  });
});

