import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VersionedRoles } from '@discordia/api';
import { byHierarchy } from './hierarchy';
import { canOfferReorder, lockedRoleCount, moveRole, sameOrder, toRoleIds } from './reorder';
import { classifyRoleReorderError } from './reorderErrors';
import { ROLE_REORDER_TEXTS } from './reorderTexts';
import type { HierarchyActor, RoleReorder, RoleReorderError, RoleReorderState, UseRoleReorderOptions } from './types';

type Editing = Extract<RoleReorderState, { stage: 'editing' }>;

// What reading the list again says about the server.
type Reread = { kind: 'ok'; list: VersionedRoles } | { kind: 'server-gone' } | { kind: 'not-member' } | { kind: 'failed'; error: unknown };

const reread = async (source: UseRoleReorderOptions['source'], serverId: string): Promise<Reread> => {
    try {
        return { kind: 'ok', list: await source.listRolesVersioned(serverId) };
    } catch (error) {
        const status = (error as { response?: { status?: number } } | null)?.response?.status;
        if (status === 404) return { kind: 'server-gone' };
        if (status === 403) return { kind: 'not-member' };
        return { kind: 'failed', error };
    }
};

const detailOf = (error: unknown): string | undefined => {
    const detail = (error as { response?: { data?: { detail?: unknown } } } | null)?.response?.data?.detail;
    return typeof detail === 'string' && detail ? detail : undefined;
};

const CLOSED: RoleReorderState = { stage: 'closed' };

/** The window on a list just read: nothing moved yet. */
const editingOn = (list: VersionedRoles, actor: HierarchyActor, error: RoleReorderError | null = null): Editing => {
    const base = byHierarchy(list.roles);
    return {
        stage: 'editing',
        draft: base,
        base,
        etag: list.etag,
        lockedCount: lockedRoleCount(base, actor),
        dirty: false,
        saving: false,
        error,
        dropRejected: false,
    };
};

const failureOf = (error: unknown): RoleReorderError => {
    switch (classifyRoleReorderError(error)) {
        case 'rejected':
            return { kind: 'rejected', message: detailOf(error) ?? ROLE_REORDER_TEXTS.rejectedFallback };
        case 'conflict':
            return { kind: 'conflict', message: detailOf(error) ?? ROLE_REORDER_TEXTS.conflict };
        case 'server-gone':
            return { kind: 'server-gone' };
        case 'network':
            return { kind: 'network' };
        case 'service':
            return { kind: 'service' };
    }
};

/**
 * "Reordenar roles", from opening the window to saving the order (SCRUM-65, Reordenar jerarquía de
 * roles).
 *
 * The window reads the list again on opening, so the order and its ETag are from the same moment.
 * Saving sends the whole order with that ETag: if someone changed the list meanwhile the backend
 * answers 412, and on a 403 or a 412 the window switches to the real order and says why. A network
 * or service failure keeps what was built and repeats the same PUT: if the first one had been
 * applied, the backend answers 200 without changes.
 */
export const useRoleReorder = ({
    source,
    serverId,
    actor,
    roles,
    onReordered,
    onRolesReloaded,
    onServerGone,
}: UseRoleReorderOptions): RoleReorder => {
    const [state, setState] = useState<RoleReorderState>(CLOSED);
    const stateRef = useRef(state);
    stateRef.current = state;
    const actorRef = useRef(actor);
    actorRef.current = actor;
    const rereading = useRef(false);

    const update = useCallback((next: RoleReorderState) => {
        stateRef.current = next;
        setState(next);
    }, []);

    const canOpen = useMemo(() => canOfferReorder(roles, actor), [roles, actor]);

    const load = useCallback(async () => {
        if (!serverId) return;
        try {
            const list = await source.listRolesVersioned(serverId);
            if (stateRef.current.stage !== 'opening') return;
            onRolesReloaded(list.roles);
            update(editingOn(list, actorRef.current));
        } catch (error) {
            if (stateRef.current.stage !== 'opening') return;
            const failure = failureOf(error);
            // A 403 on reading the list: not a member any more, nothing to show.
            update(failure.kind === 'rejected' ? CLOSED : { stage: 'opening', error: failure });
        }
    }, [serverId, source, onRolesReloaded, update]);

    const open = useCallback(() => {
        if (!serverId || !canOpen || stateRef.current.stage !== 'closed') return;
        update({ stage: 'opening', error: null });
        void load();
    }, [serverId, canOpen, load, update]);

    const move = useCallback(
        (fromIndex: number, toIndex: number): boolean => {
            const current = stateRef.current;
            if (current.stage !== 'editing' || current.saving) return false;
            const draft = moveRole(current.draft, fromIndex, toIndex, current.lockedCount);
            if (!draft) {
                update({ ...current, dropRejected: true });
                return false;
            }
            update({ ...current, draft, dirty: !sameOrder(draft, current.base), dropRejected: false });
            return true;
        },
        [update],
    );

    const save = useCallback(async () => {
        const current = stateRef.current;
        if (!serverId || current.stage !== 'editing' || current.saving || !current.dirty) return;
        const saving: Editing = { ...current, saving: true, error: null, dropRejected: false };
        update(saving);

        try {
            const saved = await source.reorderRoles(serverId, toRoleIds(current.draft), current.etag);
            onReordered(saved.roles);
            update(CLOSED);
        } catch (error) {
            const failure = failureOf(error);
            if (failure.kind !== 'rejected' && failure.kind !== 'conflict') {
                // The draft and its ETag stay, so "Reintentar" repeats the same PUT.
                update({ ...saving, saving: false, error: failure });
                return;
            }
            // The order shown is no longer valid: switch to the real one and say why.
            const after = await reread(source, serverId);
            if (after.kind === 'ok') {
                onRolesReloaded(after.list.roles);
                update(editingOn(after.list, actorRef.current, failure));
            } else if (after.kind === 'server-gone') {
                update({ ...saving, saving: false, error: { kind: 'server-gone' } });
            } else if (after.kind === 'not-member') {
                update(CLOSED);
            } else {
                update({ ...saving, saving: false, error: failure });
            }
        }
    }, [serverId, source, onReordered, onRolesReloaded, update]);

    const retry = useCallback(() => {
        const current = stateRef.current;
        if (current.stage === 'opening' && current.error) {
            update({ stage: 'opening', error: null });
            void load();
        } else if (current.stage === 'editing' && (current.error?.kind === 'network' || current.error?.kind === 'service')) {
            void save();
        }
    }, [load, save, update]);

    const cancel = useCallback(() => {
        const current = stateRef.current;
        if (current.stage === 'editing' && current.saving) return;
        update(CLOSED);
        if (current.stage !== 'closed' && current.error?.kind === 'server-gone') onServerGone();
    }, [onServerGone, update]);

    // The actor lost MANAGE_ROLES, or has nothing left to move: the window closes without saving.
    useEffect(() => {
        if (state.stage === 'closed' || canOpen) return;
        if (state.stage === 'editing' && state.saving) return;
        update(CLOSED);
    }, [canOpen, state, update]);

    // The list changed while the window was open. With nothing moved, read it again so the order
    // and its ETag are the real ones; with changes, keep them and let the backend decide on saving.
    useEffect(() => {
        const current = stateRef.current;
        if (!serverId || current.stage !== 'editing' || current.dirty || current.saving || current.error) return;
        if (sameOrder(byHierarchy(roles), current.base) || rereading.current) return;
        rereading.current = true;
        void reread(source, serverId).then(after => {
            rereading.current = false;
            const now = stateRef.current;
            if (now.stage !== 'editing' || now.dirty || now.saving) return;
            if (after.kind === 'ok') {
                update(editingOn(after.list, actorRef.current));
            } else if (after.kind === 'server-gone') {
                update({ ...now, error: { kind: 'server-gone' } });
            } else if (after.kind === 'not-member') {
                update(CLOSED);
            }
        });
    }, [roles, serverId, source, update]);

    return { state, canOpen, open, move, save, retry, cancel };
};
