// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Role, VersionedRoles } from '@discordia/api';
import { KICK_MEMBERS, MANAGE_ROLES, NONE } from '../permissions/permissions';
import { ROLE_REORDER_TEXTS, roleReorderErrorText } from './reorderTexts';
import type { HierarchyActor, RoleReorderSource, RoleReorderState } from './types';
import { useRoleReorder } from './useRoleReorder';

// From the bottom up: everyone, X, Y, Z and W. The actor has Z with MANAGE_ROLES, so Z and W are
// locked for them, and everyone, X and Y can be moved.

const SERVER = 'srv';

const role = (id: string, position: number, permissions = NONE): Role => ({
    id,
    server_id: SERVER,
    name: id,
    is_default: id === 'everyone',
    permissions,
    permission_names: [],
    position,
    created_at: '2026-10-01T00:00:00Z',
});

const everyone = role('everyone', 0);
const x = role('x', 1);
const y = role('y', 2);
const z = role('z', 3, MANAGE_ROLES);
const w = role('w', 4);
const listed = [everyone, x, y, z, w];
const swapped = [role('everyone', 0), role('y', 1), role('x', 2), role('z', 3, MANAGE_ROLES), role('w', 4)];
const actor: HierarchyActor = { isOwner: false, permissions: MANAGE_ROLES, roles: [everyone, z] };

const httpError = (status: number, detail?: string) => ({
    isAxiosError: true,
    response: { status, data: detail ? { detail } : {} },
});
const networkError = { isAxiosError: true, response: undefined };

const versioned = (roles: Role[], etag: string): VersionedRoles => ({ roles, etag });

const fakeSource = (overrides: Partial<RoleReorderSource> = {}): RoleReorderSource => ({
    listRolesVersioned: vi.fn(async () => versioned(listed, '"v1"')),
    reorderRoles: vi.fn(async () => versioned(swapped, '"v2"')),
    ...overrides,
});

const render = (source: RoleReorderSource, who: HierarchyActor = actor, roles: Role[] = listed) => {
    const onReordered = vi.fn();
    const onRolesReloaded = vi.fn();
    const onServerGone = vi.fn();
    const hook = renderHook(
        (props: { roles: Role[]; actor: HierarchyActor }) =>
            useRoleReorder({
                source,
                serverId: SERVER,
                actor: props.actor,
                roles: props.roles,
                onReordered,
                onRolesReloaded,
                onServerGone,
            }),
        { initialProps: { roles, actor: who } },
    );
    return { ...hook, onReordered, onRolesReloaded, onServerGone };
};

type Editing = Extract<RoleReorderState, { stage: 'editing' }>;
const editing = (state: RoleReorderState): Editing => {
    if (state.stage !== 'editing') throw new Error(`expected editing, got ${state.stage}`);
    return state;
};
const ids = (roles: readonly Role[]) => roles.map(r => r.id);

const opened = async (source = fakeSource(), who: HierarchyActor = actor) => {
    const rendered = render(source, who);
    act(() => rendered.result.current.open());
    await waitFor(() => expect(rendered.result.current.state.stage).toBe('editing'));
    return rendered;
};

describe('useRoleReorder', () => {
    describe('opening', () => {
        it('reads the list with its ETag and shows it with the highest first', async () => {
            const source = fakeSource();
            const { result, onRolesReloaded } = render(source);

            act(() => result.current.open());

            expect(result.current.state).toEqual({ stage: 'opening', error: null });
            await waitFor(() => expect(result.current.state.stage).toBe('editing'));
            const state = editing(result.current.state);
            expect(source.listRolesVersioned).toHaveBeenCalledWith(SERVER);
            expect(ids(state.draft)).toEqual(['w', 'z', 'y', 'x', 'everyone']);
            expect(state).toMatchObject({ etag: '"v1"', lockedCount: 2, dirty: false, saving: false, error: null, dropRejected: false });
            expect(onRolesReloaded).toHaveBeenCalledWith(listed);
        });

        it('shows the failure of the load and retries it', async () => {
            const listRolesVersioned = vi
                .fn<RoleReorderSource['listRolesVersioned']>()
                .mockRejectedValueOnce(networkError)
                .mockResolvedValueOnce(versioned(listed, '"v1"'));
            const { result } = render(fakeSource({ listRolesVersioned }));

            act(() => result.current.open());
            await waitFor(() => expect(result.current.state).toEqual({ stage: 'opening', error: { kind: 'network' } }));

            act(() => result.current.retry());

            await waitFor(() => expect(result.current.state.stage).toBe('editing'));
        });

        it('is offered with MANAGE_ROLES and two roles the actor can move', () => {
            expect(render(fakeSource()).result.current.canOpen).toBe(true);
            expect(render(fakeSource(), { ...actor, permissions: KICK_MEMBERS }).result.current.canOpen).toBe(false);
        });
    });

    describe('moving', () => {
        it('is not dirty until a role moves', async () => {
            const { result } = await opened();

            let moved = false;
            act(() => {
                moved = result.current.move(3, 2);
            });

            expect(moved).toBe(true);
            expect(ids(editing(result.current.state).draft)).toEqual(['w', 'z', 'x', 'y', 'everyone']);
            expect(editing(result.current.state).dirty).toBe(true);
        });

        it('puts back a role dropped in the locked zone and warns about it', async () => {
            const { result } = await opened();

            let moved = true;
            act(() => {
                moved = result.current.move(3, 1);
            });

            expect(moved).toBe(false);
            const state = editing(result.current.state);
            expect(ids(state.draft)).toEqual(['w', 'z', 'y', 'x', 'everyone']);
            expect(state.dropRejected).toBe(true);
            expect(state.dirty).toBe(false);
        });

        it('clears the warning with the next valid move', async () => {
            const { result } = await opened();
            act(() => {
                result.current.move(3, 1);
            });

            act(() => {
                result.current.move(3, 2);
            });

            expect(editing(result.current.state).dropRejected).toBe(false);
        });

        it('clears the warning when saving', async () => {
            const { result } = await opened(fakeSource({ reorderRoles: vi.fn(() => new Promise<VersionedRoles>(() => {})) }));
            act(() => {
                result.current.move(3, 2);
            });
            act(() => {
                result.current.move(3, 1);
            });

            act(() => {
                void result.current.save();
            });

            expect(editing(result.current.state)).toMatchObject({ saving: true, dropRejected: false });
        });

        it('discards everything on cancel without calling the API', async () => {
            const source = fakeSource();
            const { result } = await opened(source);
            act(() => {
                result.current.move(3, 1);
            });

            act(() => result.current.cancel());

            expect(result.current.state).toEqual({ stage: 'closed' });
            expect(source.reorderRoles).not.toHaveBeenCalled();
        });
    });

    describe('saving', () => {
        it('sends the order lowest first with the version it was built on, and closes', async () => {
            const source = fakeSource();
            const { result, onReordered } = await opened(source);
            act(() => {
                result.current.move(3, 2);
            });

            await act(async () => {
                await result.current.save();
            });

            expect(source.reorderRoles).toHaveBeenCalledWith(SERVER, ['everyone', 'y', 'x', 'z', 'w'], '"v1"');
            expect(onReordered).toHaveBeenCalledWith(swapped);
            expect(result.current.state).toEqual({ stage: 'closed' });
        });

        it.each([
            ['the list changed (412)', httpError(412, 'La lista cambió'), { kind: 'conflict', message: 'La lista cambió' }],
            ['a 412 without detail', httpError(412), { kind: 'conflict', message: ROLE_REORDER_TEXTS.conflict }],
            ['the hierarchy changed (403)', httpError(403, 'No podés subir'), { kind: 'rejected', message: 'No podés subir' }],
            ['a 403 without detail', httpError(403), { kind: 'rejected', message: ROLE_REORDER_TEXTS.rejectedFallback }],
        ])('on %s, shows why and switches to the real order', async (_name, failure, error) => {
            const listRolesVersioned = vi
                .fn<RoleReorderSource['listRolesVersioned']>()
                .mockResolvedValueOnce(versioned(listed, '"v1"'))
                .mockResolvedValueOnce(versioned(swapped, '"v3"'));
            const source = fakeSource({ listRolesVersioned, reorderRoles: vi.fn(async () => Promise.reject(failure)) });
            const { result, onRolesReloaded } = await opened(source);
            act(() => {
                result.current.move(4, 2);
            });

            await act(async () => {
                await result.current.save();
            });

            const state = editing(result.current.state);
            expect(state.error).toEqual(error);
            expect(state.etag).toBe('"v3"');
            expect(ids(state.draft)).toEqual(['w', 'z', 'x', 'y', 'everyone']);
            expect(ids(state.base)).toEqual(ids(state.draft));
            expect(state).toMatchObject({ dirty: false, saving: false });
            expect(onRolesReloaded).toHaveBeenLastCalledWith(swapped);
        });

        it('closes without a message when reading again says the actor is no longer a member', async () => {
            const listRolesVersioned = vi
                .fn<RoleReorderSource['listRolesVersioned']>()
                .mockResolvedValueOnce(versioned(listed, '"v1"'))
                .mockRejectedValueOnce(httpError(403));
            const { result } = await opened(
                fakeSource({ listRolesVersioned, reorderRoles: vi.fn(async () => Promise.reject(httpError(403))) }),
            );
            act(() => {
                result.current.move(3, 2);
            });

            await act(async () => {
                await result.current.save();
            });

            expect(result.current.state).toEqual({ stage: 'closed' });
        });

        it('says the server no longer exists, and closing goes back home', async () => {
            const { result, onServerGone } = await opened(
                fakeSource({ reorderRoles: vi.fn(async () => Promise.reject(httpError(404))) }),
            );
            act(() => {
                result.current.move(3, 2);
            });

            await act(async () => {
                await result.current.save();
            });
            expect(editing(result.current.state).error).toEqual({ kind: 'server-gone' });

            act(() => result.current.cancel());

            expect(onServerGone).toHaveBeenCalledOnce();
            expect(result.current.state).toEqual({ stage: 'closed' });
        });

        it.each([
            ['no connection', networkError, 'network'],
            ['the service failing', httpError(503), 'service'],
        ])('on %s, keeps the draft and repeats the same PUT', async (_name, failure, kind) => {
            const reorderRoles = vi
                .fn<RoleReorderSource['reorderRoles']>()
                .mockRejectedValueOnce(failure)
                .mockResolvedValueOnce(versioned(swapped, '"v2"'));
            const { result, onReordered } = await opened(fakeSource({ reorderRoles }));
            act(() => {
                result.current.move(3, 2);
            });

            await act(async () => {
                await result.current.save();
            });
            const state = editing(result.current.state);
            expect(state.error).toEqual({ kind });
            expect(ids(state.draft)).toEqual(['w', 'z', 'x', 'y', 'everyone']);
            expect(state.etag).toBe('"v1"');

            act(() => result.current.retry());

            await waitFor(() => expect(result.current.state).toEqual({ stage: 'closed' }));
            expect(reorderRoles).toHaveBeenNthCalledWith(2, SERVER, ['everyone', 'y', 'x', 'z', 'w'], '"v1"');
            expect(onReordered).toHaveBeenCalledWith(swapped);
        });
    });

    describe('while the window is open', () => {
        it('closes without saving when the actor can no longer reorder', async () => {
            const source = fakeSource();
            const { result, rerender } = await opened(source);
            act(() => {
                result.current.move(3, 2);
            });

            rerender({ roles: listed, actor: { ...actor, permissions: KICK_MEMBERS } });

            expect(result.current.state).toEqual({ stage: 'closed' });
            expect(source.reorderRoles).not.toHaveBeenCalled();
        });

        it('takes the new list and its version when nothing was moved', async () => {
            const listRolesVersioned = vi
                .fn<RoleReorderSource['listRolesVersioned']>()
                .mockResolvedValueOnce(versioned(listed, '"v1"'))
                .mockResolvedValueOnce(versioned(swapped, '"v2"'));
            const { result, rerender } = await opened(fakeSource({ listRolesVersioned }));

            rerender({ roles: swapped, actor });

            await waitFor(() => expect(editing(result.current.state).etag).toBe('"v2"'));
            expect(ids(editing(result.current.state).draft)).toEqual(['w', 'z', 'x', 'y', 'everyone']);
            expect(listRolesVersioned).toHaveBeenCalledTimes(2);
        });

        it('keeps what was built when something was moved', async () => {
            const source = fakeSource();
            const { result, rerender } = await opened(source);
            act(() => {
                result.current.move(4, 2);
            });

            rerender({ roles: swapped, actor });

            expect(source.listRolesVersioned).toHaveBeenCalledTimes(1);
            expect(editing(result.current.state)).toMatchObject({ etag: '"v1"', dirty: true });
        });
    });
});

describe('roleReorderErrorText', () => {
    it('says each failure in the words of the spec', () => {
        expect(roleReorderErrorText({ kind: 'rejected', message: 'No podés' })).toBe('No podés');
        expect(roleReorderErrorText({ kind: 'conflict', message: 'Cambió' })).toBe('Cambió');
        expect(roleReorderErrorText({ kind: 'server-gone' })).toBe(ROLE_REORDER_TEXTS.serverGone);
        expect(roleReorderErrorText({ kind: 'network' })).toBe(ROLE_REORDER_TEXTS.network);
        expect(roleReorderErrorText({ kind: 'service' })).toBe(ROLE_REORDER_TEXTS.service);
    });
});
