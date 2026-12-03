import { render, screen } from '@testing-library/react-native';
import type { Server } from '@discordia/api';
import {
  BAN_MEMBERS,
  KICK_MEMBERS,
  MODERATE_MEMBERS,
  VIEW_AUDIT_LOG,
  VIEW_CHANNEL,
  useAuditLog,
  type AuditLog,
  type UseAuditLogOptions,
} from '@discordia/core';
import { useServerDetails } from '@/features/servers';
import AuditLogRoute from '../app/(app)/server/[serverId]/audit-log';

const mockRouter = { replace: jest.fn() };

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ serverId: 'srv' }),
  useRouter: () => mockRouter,
}));
jest.mock('@/shared/api', () => ({ auditLogSource: { getAuditLog: jest.fn() } }));
jest.mock('@/shared/hooks/useLiveRefresh', () => ({ useLiveRefresh: jest.fn() }));
jest.mock('@/features/servers', () => ({ useServerDetails: jest.fn() }));
jest.mock('@discordia/core', () => ({ ...jest.requireActual('@discordia/core'), useAuditLog: jest.fn() }));

const emptyLog: AuditLog = {
  entries: [],
  loading: false,
  failure: null,
  hasMore: false,
  loadingMore: false,
  loadMoreFailure: null,
  loadMore: jest.fn(),
  refresh: jest.fn(),
  retry: jest.fn(),
};

const server = (myPermissions: number): Server => ({
  id: 'srv',
  name: 'Discordia',
  description: null,
  owner_id: 'owner',
  avatar_url: null,
  banner_url: null,
  created_at: '2026-10-01T00:00:00Z',
  my_permissions: myPermissions,
  my_permission_names: [],
  my_muted_until: null,
  channels: [],
  categories: [],
});

const reload = jest.fn();

const withServer = (myPermissions: number) =>
  jest
    .mocked(useServerDetails)
    .mockReturnValue({ server: server(myPermissions), reload } as unknown as ReturnType<typeof useServerDetails>);

const lastOptions = (): UseAuditLogOptions => jest.mocked(useAuditLog).mock.calls.at(-1)![0];

describe('la ruta del registro de auditoría', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAuditLog).mockReturnValue(emptyLog);
  });

  it('con VIEW_AUDIT_LOG muestra el registro del servidor', async () => {
    withServer(VIEW_CHANNEL | VIEW_AUDIT_LOG);

    await render(<AuditLogRoute />);

    expect(screen.getByText('Todavía no hay acciones de moderación registradas')).toBeOnTheScreen();
    expect(lastOptions()).toMatchObject({ serverId: 'srv', enabled: true });
  });

  it('sin el bit lo dice y no pide nada, aunque tenga los otros bits de moderación', async () => {
    withServer(VIEW_CHANNEL | KICK_MEMBERS | BAN_MEMBERS | MODERATE_MEMBERS);

    await render(<AuditLogRoute />);

    expect(screen.getByText('No tenés permiso para ver el registro de auditoría')).toBeOnTheScreen();
    expect(lastOptions().enabled).toBe(false);
  });

  it('perder el bit con la pantalla abierta la reemplaza por ese texto', async () => {
    withServer(VIEW_CHANNEL | VIEW_AUDIT_LOG);
    const view = await render(<AuditLogRoute />);

    withServer(VIEW_CHANNEL);
    await view.rerender(<AuditLogRoute />);

    expect(screen.getByText('No tenés permiso para ver el registro de auditoría')).toBeOnTheScreen();
  });

  it('un 403 relee el servidor', async () => {
    withServer(VIEW_CHANNEL | VIEW_AUDIT_LOG);
    await render(<AuditLogRoute />);

    lastOptions().onAccessLost?.();

    expect(reload).toHaveBeenCalled();
  });

  it('un servidor que ya no existe vuelve al inicio', async () => {
    withServer(VIEW_CHANNEL | VIEW_AUDIT_LOG);
    await render(<AuditLogRoute />);

    lastOptions().onServerGone?.();

    expect(mockRouter.replace).toHaveBeenCalledWith('/(app)');
  });
});
