import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native';
import { ROLE_REORDER_TEXTS, roleColor, type RoleReorderState } from '@discordia/core';
import type { Role } from '@discordia/api';
import { ReorderRolesModal } from './ReorderRolesModal';

jest.useFakeTimers();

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

const renderModal = async (state: Extract<RoleReorderState, { stage: 'opening' | 'editing' }> = editing()) => {
  const handlers = { onMove: jest.fn(() => true), onSave: jest.fn(), onRetry: jest.fn(), onCancel: jest.fn() };
  const user = userEvent.setup();
  await render(<ReorderRolesModal state={state} {...handlers} />);
  return { ...handlers, user };
};

const shieldColorOf = (id: string) => within(screen.getByTestId(`role-row-${id}`)).getByTestId('shield-icon').props.fill;

// Before any layout, a row plus the gap between rows measures 56 points.
const ROW = 56;
const touch = (pageY: number) => ({ nativeEvent: { pageY } });

describe('ReorderRolesModal', () => {
  it('explains the order and draws each role with the shield of its color', async () => {
    await renderModal();

    expect(screen.getByText(ROLE_REORDER_TEXTS.subtitleMobile)).toBeOnTheScreen();
    for (const r of draft) expect(shieldColorOf(r.id)).toBe(roleColor(r));
  });

  it('moves a role dragged by holding its handle', async () => {
    const { onMove } = await renderModal();
    const handle = screen.getByTestId('handle-X');

    await fireEvent(handle, 'responderGrant', touch(300));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    await fireEvent(handle, 'responderMove', touch(300 - ROW));
    await fireEvent(handle, 'responderRelease', touch(300 - ROW));

    expect(onMove).toHaveBeenCalledWith(3, 2);
  });

  it('moves nothing on a short tap of the handle', async () => {
    const { onMove } = await renderModal();
    const handle = screen.getByTestId('handle-X');

    await fireEvent(handle, 'responderGrant', touch(300));
    await fireEvent(handle, 'responderMove', touch(300 - ROW));
    await fireEvent(handle, 'responderRelease', touch(300 - ROW));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });

    expect(onMove).not.toHaveBeenCalled();
  });

  it('moves a free role up with the "Subir" accessibility action', async () => {
    const { onMove } = await renderModal();

    await fireEvent(screen.getByTestId('role-row-X'), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } });

    expect(onMove).toHaveBeenCalledWith(3, 2);
  });

  it('offers "Subir" and "Bajar" on the roles that can be moved', async () => {
    await renderModal();

    expect(screen.getByTestId('role-row-X').props.accessibilityActions).toEqual([
      { name: 'moveUp', label: ROLE_REORDER_TEXTS.moveUp },
      { name: 'moveDown', label: ROLE_REORDER_TEXTS.moveDown },
    ]);
  });

  it('draws a lock and no handle nor actions on the roles that cannot be moved', async () => {
    await renderModal();

    expect(screen.getByTestId('lock-Z')).toBeOnTheScreen();
    expect(screen.queryByTestId('handle-Z')).not.toBeOnTheScreen();
    expect(screen.getByTestId('role-row-Z').props.accessibilityActions).toBeUndefined();
    expect(screen.getByLabelText(`Z. ${ROLE_REORDER_TEXTS.locked}`)).toBeOnTheScreen();
    expect(screen.getByTestId('handle-Y')).toBeOnTheScreen();
  });

  it('warns when a role was dropped where it cannot go', async () => {
    await renderModal(editing({ dropRejected: true }));

    expect(screen.getByText(ROLE_REORDER_TEXTS.dropRejected)).toBeOnTheScreen();
  });

  it('does not let save without changes', async () => {
    const { onSave, user } = await renderModal();

    await user.press(screen.getByText(ROLE_REORDER_TEXTS.save));

    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves once something moved', async () => {
    const { onSave, user } = await renderModal(editing({ dirty: true }));

    await user.press(screen.getByText(ROLE_REORDER_TEXTS.save));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('shows the loading state while the list is read, without saving', async () => {
    const { onSave, user } = await renderModal({ stage: 'opening', error: null });

    expect(screen.getByText(ROLE_REORDER_TEXTS.loading)).toBeOnTheScreen();
    await user.press(screen.getByText(ROLE_REORDER_TEXTS.save));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('says "Guardando..." while saving and does not save twice', async () => {
    const { onSave, user } = await renderModal(editing({ dirty: true, saving: true }));

    await user.press(screen.getByText(ROLE_REORDER_TEXTS.saving));

    expect(onSave).not.toHaveBeenCalled();
  });

  it('offers to retry when the connection failed', async () => {
    const { onRetry, user } = await renderModal(editing({ dirty: true, error: { kind: 'network' } }));

    expect(screen.getByText(ROLE_REORDER_TEXTS.network)).toBeOnTheScreen();
    await user.press(screen.getByText(ROLE_REORDER_TEXTS.retry));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows a rejection without offering to retry', async () => {
    await renderModal(editing({ error: { kind: 'rejected', message: 'No podés subir un rol hasta tu altura o por encima' } }));

    expect(screen.getByText('No podés subir un rol hasta tu altura o por encima')).toBeOnTheScreen();
    expect(screen.queryByText(ROLE_REORDER_TEXTS.retry)).not.toBeOnTheScreen();
  });

  it('closes when the server no longer exists', async () => {
    const { onCancel, user } = await renderModal(editing({ error: { kind: 'server-gone' } }));

    await user.press(screen.getByText(ROLE_REORDER_TEXTS.close));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
