import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_REORDER_TEXTS, roleColor, type RoleReorderState } from '@discordia/core';
import type { Role } from '@discordia/api';
import { ReorderRolesModal } from './ReorderRolesModal';

const role = (id: string, position: number): Role => ({
    id,
    server_id: 'srv',
    name: id,
    is_default: id === 'everyone',
    permissions: 0,
    permission_names: [],
    position,
    created_at: '2026-10-01T00:00:00Z',
});

// Highest first, as the window shows them. W and Z are locked for whoever reorders.
const draft = [role('W', 4), role('Z', 3), role('Y', 2), role('X', 1), role('everyone', 0)];

type Editing = Extract<RoleReorderState, { stage: 'editing' }>;
const editing = (overrides: Partial<Editing> = {}): Editing => ({
    stage: 'editing',
    draft,
    base: draft,
    etag: '"v1"',
    lockedCount: 2,
    dirty: false,
    saving: false,
    error: null,
    dropRejected: false,
    ...overrides,
});

const renderModal = (state: Extract<RoleReorderState, { stage: 'opening' | 'editing' }> = editing()) => {
    const handlers = { onMove: vi.fn(() => true), onSave: vi.fn(), onRetry: vi.fn(), onCancel: vi.fn() };
    render(<ReorderRolesModal state={state} {...handlers} />);
    return { ...handlers, user: userEvent.setup() };
};

// jsdom lays nothing out: each row gets a 40px slot, so the keyboard sensor of dnd-kit can find
// the row above.
const originalRect = Element.prototype.getBoundingClientRect;
beforeEach(() => {
    Element.prototype.getBoundingClientRect = function (this: Element) {
        const row = this.closest('[data-role-id]');
        if (!row?.parentElement) return originalRect.call(this);
        const index = Array.from(row.parentElement.children).indexOf(row);
        return { x: 0, y: index * 40, top: index * 40, left: 0, bottom: index * 40 + 40, right: 300, width: 300, height: 40, toJSON: () => ({}) } as DOMRect;
    };
});
afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
});

const shieldOf = (id: string) => document.querySelector(`[data-role-id="${id}"] svg[data-icon="shield"]`);

describe('ReorderRolesModal', () => {
    it('explains the order and draws each role with the shield of its color', () => {
        renderModal();

        expect(screen.getByText(ROLE_REORDER_TEXTS.subtitleWeb)).toBeInTheDocument();
        for (const r of draft) expect(shieldOf(r.id)).toHaveAttribute('fill', roleColor(r));
    });

    it('moves a free role up with the keyboard', async () => {
        const { user, onMove } = renderModal();

        screen.getByRole('button', { name: 'Mover X' }).focus();
        await user.keyboard(' ');
        await user.keyboard('{ArrowUp}');
        await user.keyboard(' ');

        expect(onMove).toHaveBeenCalledWith(3, 2);
    });

    it('draws a lock and no handle on the roles that cannot be moved', () => {
        renderModal();

        expect(screen.queryByRole('button', { name: 'Mover Z' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Mover W' })).not.toBeInTheDocument();
        expect(screen.getAllByRole('img', { name: ROLE_REORDER_TEXTS.locked })).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Mover Y' })).toBeInTheDocument();
    });

    it('warns when a role was dropped where it cannot go', () => {
        renderModal(editing({ dropRejected: true }));

        expect(screen.getByText(ROLE_REORDER_TEXTS.dropRejected)).toBeInTheDocument();
    });

    it('does not warn otherwise', () => {
        renderModal();

        expect(screen.queryByText(ROLE_REORDER_TEXTS.dropRejected)).not.toBeInTheDocument();
    });

    it('does not let save without changes', () => {
        renderModal();

        expect(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.save })).toBeDisabled();
    });

    it('saves once something moved', async () => {
        const { user, onSave } = renderModal(editing({ dirty: true }));

        await user.click(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.save }));

        expect(onSave).toHaveBeenCalledOnce();
    });

    it('shows the loading state while the list is read', () => {
        renderModal({ stage: 'opening', error: null });

        expect(screen.getByText(ROLE_REORDER_TEXTS.loading)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.save })).toBeDisabled();
    });

    it('disables both buttons while saving', () => {
        renderModal(editing({ dirty: true, saving: true }));

        expect(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.saving })).toBeDisabled();
        expect(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.cancel })).toBeDisabled();
    });

    it('offers to retry when the connection failed', async () => {
        const { user, onRetry } = renderModal(editing({ dirty: true, error: { kind: 'network' } }));

        expect(screen.getByRole('alert')).toHaveTextContent(ROLE_REORDER_TEXTS.network);
        await user.click(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.retry }));

        expect(onRetry).toHaveBeenCalledOnce();
    });

    it('shows a rejection without offering to retry', () => {
        renderModal(editing({ error: { kind: 'rejected', message: 'No podés subir un rol hasta tu altura o por encima' } }));

        expect(screen.getByRole('alert')).toHaveTextContent('No podés subir un rol hasta tu altura o por encima');
        expect(screen.queryByRole('button', { name: ROLE_REORDER_TEXTS.retry })).not.toBeInTheDocument();
    });

    it('only offers to close when the server no longer exists', async () => {
        const { user, onCancel } = renderModal(editing({ error: { kind: 'server-gone' } }));

        expect(screen.getByRole('alert')).toHaveTextContent(ROLE_REORDER_TEXTS.serverGone);
        expect(screen.queryByRole('button', { name: ROLE_REORDER_TEXTS.save })).not.toBeInTheDocument();
        await user.click(screen.getAllByRole('button', { name: ROLE_REORDER_TEXTS.close })[1]);

        expect(onCancel).toHaveBeenCalledOnce();
    });
});
