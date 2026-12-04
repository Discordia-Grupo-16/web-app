import {
    DndContext,
    KeyboardSensor,
    PointerSensor,
    closestCenter,
    useSensor,
    useSensors,
    type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, X } from 'lucide-react';
import { ROLE_REORDER_TEXTS, roleColor, roleReorderErrorText, type RoleReorderState } from '@discordia/core';
import { LockIcon, ShieldIcon } from '@discordia/ui';
import type { Role } from '@discordia/api';

interface ReorderRolesModalProps {
    state: Extract<RoleReorderState, { stage: 'opening' | 'editing' }>;
    onMove: (fromIndex: number, toIndex: number) => boolean;
    onSave: () => void;
    onRetry: () => void;
    onCancel: () => void;
}

interface RoleRowProps {
    role: Role;
    locked: boolean;
    disabled: boolean;
}

/** One role of the window: with a handle when it can be moved, with a lock when it cannot. */
const RoleRow = ({ role, locked, disabled }: RoleRowProps) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: role.id,
        disabled: locked || disabled,
    });

    return (
        <li
            ref={setNodeRef}
            data-role-id={role.id}
            className="flex items-center gap-3 rounded px-3 py-2"
            style={{
                background: locked ? 'transparent' : '#2c2f33',
                border: locked ? '1px dashed #4f545c' : '1px solid transparent',
                transform: CSS.Transform.toString(transform),
                transition,
                zIndex: isDragging ? 1 : undefined,
                boxShadow: isDragging ? '0 8px 24px rgba(0,0,0,0.45)' : undefined,
            }}
        >
            {locked ? (
                <span role="img" aria-label={ROLE_REORDER_TEXTS.locked} title={ROLE_REORDER_TEXTS.locked} className="flex p-1" style={{ color: '#b9bbbe' }}>
                    <LockIcon size={14} />
                </span>
            ) : (
                <button
                    type="button"
                    {...attributes}
                    {...listeners}
                    aria-label={`Mover ${role.name}`}
                    className="flex p-1 rounded cursor-grab"
                    style={{ color: '#8e9297', touchAction: 'none' }}
                >
                    <GripVertical size={16} />
                </button>
            )}
            <span className="flex shrink-0">
                <ShieldIcon size={14} color={roleColor(role)} />
            </span>
            <span className="text-sm truncate" style={{ color: locked ? '#8e9297' : '#dcddde' }}>
                {role.name}
            </span>
        </li>
    );
};

/**
 * "Reordenar roles" on web (SCRUM-65): the list with the highest role first, dragged with the mouse
 * or with the keyboard (space, arrows, space). It only paints the state of useRoleReorder, which
 * decides what can move and what the backend answered.
 */
export const ReorderRolesModal = ({ state, onMove, onSave, onRetry, onCancel }: ReorderRolesModalProps) => {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const editing = state.stage === 'editing' ? state : null;
    const saving = editing?.saving ?? false;
    const error = state.error;
    const retryable = error?.kind === 'network' || error?.kind === 'service';
    const gone = error?.kind === 'server-gone';

    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        if (!editing || !over || active.id === over.id) return;
        const from = editing.draft.findIndex(role => role.id === active.id);
        const to = editing.draft.findIndex(role => role.id === over.id);
        // When the hook refuses, the draft does not change and the role is drawn where it was.
        onMove(from, to);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.7)' }}
            onClick={saving ? undefined : onCancel}
        >
            <div
                role="dialog"
                aria-label={ROLE_REORDER_TEXTS.title}
                className="relative w-full max-w-md rounded-2xl p-8 shadow-2xl"
                style={{ background: '#36393f' }}
                onClick={e => e.stopPropagation()}
            >
                <button
                    onClick={onCancel}
                    disabled={saving}
                    className="absolute top-4 right-4 transition-colors"
                    style={{ color: '#99aab5' }}
                    aria-label={ROLE_REORDER_TEXTS.close}
                >
                    <X size={20} />
                </button>

                <h2 className="text-xl font-black text-white mb-1" style={{ fontFamily: 'Nunito, sans-serif' }}>
                    {ROLE_REORDER_TEXTS.title}
                </h2>
                <p className="text-sm mb-6" style={{ color: '#99aab5' }}>
                    {ROLE_REORDER_TEXTS.subtitleWeb}
                </p>

                {editing ? (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                        <SortableContext items={editing.draft.map(role => role.id)} strategy={verticalListSortingStrategy}>
                            <ul className="space-y-1 max-h-80 overflow-y-auto">
                                {editing.draft.map((role, index) => (
                                    <RoleRow key={role.id} role={role} locked={index < editing.lockedCount} disabled={saving} />
                                ))}
                            </ul>
                        </SortableContext>
                    </DndContext>
                ) : (
                    !error && (
                        <p className="text-sm py-6 text-center" style={{ color: '#99aab5' }}>
                            {ROLE_REORDER_TEXTS.loading}
                        </p>
                    )
                )}

                {editing?.dropRejected && (
                    <p role="status" className="text-sm mt-4" style={{ color: '#faa61a' }}>
                        {ROLE_REORDER_TEXTS.dropRejected}
                    </p>
                )}

                {error && (
                    <p role="alert" className="text-sm mt-4" style={{ color: '#ed4245' }}>
                        {roleReorderErrorText(error)}
                    </p>
                )}

                <div className="flex justify-end gap-3 mt-6">
                    {gone ? (
                        <button onClick={onCancel} className="text-sm font-semibold px-4 py-2 rounded text-white" style={{ background: '#4f545c' }}>
                            {ROLE_REORDER_TEXTS.close}
                        </button>
                    ) : (
                        <>
                            <button onClick={onCancel} disabled={saving} className="text-sm px-4 py-2 rounded" style={{ color: '#b9bbbe' }}>
                                {ROLE_REORDER_TEXTS.cancel}
                            </button>
                            {retryable ? (
                                <button
                                    onClick={onRetry}
                                    className="text-sm font-semibold px-4 py-2 rounded text-white"
                                    style={{ background: '#5865f2' }}
                                >
                                    {ROLE_REORDER_TEXTS.retry}
                                </button>
                            ) : (
                                <button
                                    onClick={onSave}
                                    disabled={!editing?.dirty || saving}
                                    className="text-sm font-semibold px-4 py-2 rounded text-white"
                                    style={{ background: '#5865f2', opacity: !editing?.dirty || saving ? 0.5 : 1 }}
                                >
                                    {saving ? ROLE_REORDER_TEXTS.saving : ROLE_REORDER_TEXTS.save}
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};
