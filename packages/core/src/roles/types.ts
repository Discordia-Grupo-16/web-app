import type { Role, VersionedRoles } from '@discordia/api';

/** Why "Eliminar" shows a message instead of the confirmation. */
export type RoleDeletionBlocker = 'default-role' | 'sole-admin';

/** Who acts on roles and members, with what the app already has loaded. */
export interface HierarchyActor {
    isOwner: boolean;
    /** `my_permissions` of the server; NONE while it has not loaded. */
    permissions: number;
    /** Their roles, from their row in the member list. Empty while it has not loaded. */
    roles: readonly Role[];
}

/** Who deletes a role (SCRUM-64). The same actor as every hierarchy rule. */
export type RoleDeletionActor = HierarchyActor;

/** Whom an action that depends on the hierarchy is applied to. */
export interface HierarchyTarget {
    isOwner: boolean;
    /** true when it is whoever acts: nobody acts on themselves. */
    isSelf: boolean;
    roles: readonly Role[];
}

/** What the classifier returns. `gone` is finished by the hook, which reads the list again. */
export type RoleDeletionFailure = 'rejected' | 'gone' | 'network' | 'service';

/** What the user sees. */
export type RoleDeletionError =
    /** 403 or 409: the backend's `detail`, or the fallback text when it did not come. */
    | { kind: 'rejected'; message: string }
    | { kind: 'server-gone' }
    | { kind: 'network' }
    | { kind: 'service' };

export type RoleDeletionState =
    | { stage: 'idle' }
    | { stage: 'blocked'; role: Role; blocker: RoleDeletionBlocker }
    | { stage: 'confirming'; role: Role; deleting: boolean; error: RoleDeletionError | null };

/** What the hook needs from the API. The app passes its `rolesService`. */
export interface RoleDeletionSource {
    deleteRole: (serverId: string, roleId: string) => Promise<void>;
    listRoles: (serverId: string) => Promise<Role[]>;
}

export interface UseRoleDeletionOptions {
    source: RoleDeletionSource;
    /** undefined outside a server: `request` does nothing. */
    serverId: string | undefined;
    actor: RoleDeletionActor;
    /** The list the app shows. If the role in progress leaves it, the hook goes back to `idle`. */
    roles: readonly Role[];
    /** The role no longer exists: 204, or 404 with the server alive. */
    onDeleted: (roleId: string) => void;
    /** The list read again after a rejection or a failure: it is the real state. */
    onRolesReloaded: (roles: Role[]) => void;
    /** "Cerrar" on "El servidor ya no existe". */
    onServerGone: () => void;
}

export interface RoleDeletion {
    state: RoleDeletionState;
    /** "Eliminar" on a role: opens the confirmation or the blocking message. */
    request: (role: Role) => void;
    confirm: () => Promise<void>;
    /** Repeats the DELETE that failed because of the network or the service. */
    retry: () => void;
    /** Cancel or close. On `server-gone` it calls `onServerGone`. */
    close: () => void;
}

export type RoleReorderFailure = 'rejected' | 'conflict' | 'server-gone' | 'network' | 'service';

export type RoleReorderError =
    /** 403: the backend's `detail`, or the fallback text when it did not come. */
    | { kind: 'rejected'; message: string }
    /** 412: the list changed while it was being ordered. */
    | { kind: 'conflict'; message: string }
    | { kind: 'server-gone' }
    | { kind: 'network' }
    | { kind: 'service' };

export type RoleReorderState =
    | { stage: 'closed' }
    | { stage: 'opening'; error: RoleReorderError | null }
    | {
          stage: 'editing';
          /** The order being built, highest first. */
          draft: readonly Role[];
          /** The order `etag` names, highest first. */
          base: readonly Role[];
          /** The ETag of `base`, which goes in If-Match. */
          etag: string;
          /** How many roles at the top are locked for the actor. 0 for the owner. */
          lockedCount: number;
          /** The draft differs from the base: enables "Guardar". */
          dirty: boolean;
          saving: boolean;
          error: RoleReorderError | null;
          /** The last move was dropped in the locked zone: the app shows the warning. */
          dropRejected: boolean;
      };

/** What the hook needs from the API. The app passes its `rolesService`. */
export interface RoleReorderSource {
    listRolesVersioned: (serverId: string) => Promise<VersionedRoles>;
    reorderRoles: (serverId: string, roleIds: readonly string[], etag: string) => Promise<VersionedRoles>;
}

export interface UseRoleReorderOptions {
    source: RoleReorderSource;
    /** undefined outside a server: `open` does nothing. */
    serverId: string | undefined;
    actor: HierarchyActor;
    /** The list the app shows, in the GET order. If it changes while the draft has no changes, the hook reads it again. */
    roles: readonly Role[];
    /** 200: the list in the new order, lowest to highest. */
    onReordered: (roles: Role[]) => void;
    /** The list read again on opening or after a rejection: it is the real state. */
    onRolesReloaded: (roles: Role[]) => void;
    /** "Cerrar" on "El servidor ya no existe". */
    onServerGone: () => void;
}

export interface RoleReorder {
    state: RoleReorderState;
    /** Whether "Reordenar" is offered. */
    canOpen: boolean;
    open: () => void;
    /** Moves a role in the draft. false when it falls in the locked zone: the app puts it back and shows the warning. */
    move: (fromIndex: number, toIndex: number) => boolean;
    save: () => Promise<void>;
    /** Repeats what failed because of the network or the service: the load of `opening` or the PUT. */
    retry: () => void;
    /** Cancel or close. On `server-gone` it calls `onServerGone`. */
    cancel: () => void;
}
