import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import type { AuditEntryView, AuditLog } from '@discordia/core';
import { AuditLogScreen } from './AuditLogScreen';

const entry = (id: string): AuditEntryView => ({
  id,
  icon: 'kick',
  phrase: [
    { kind: 'person', userId: 'ana', person: { status: 'ready', name: 'Ana', avatarUrl: null } },
    { kind: 'text', text: 'expulsó a' },
    { kind: 'person', userId: 'lucia', person: { status: 'ready', name: 'Lucía', avatarUrl: null } },
  ],
  detail: null,
  when: `03/12/2026 15:4${id.length}`,
});

const log = (fields: Partial<AuditLog> = {}): AuditLog => ({
  entries: [],
  loading: false,
  failure: null,
  hasMore: false,
  loadingMore: false,
  loadMoreFailure: null,
  loadMore: jest.fn(),
  refresh: jest.fn(),
  retry: jest.fn(),
  ...fields,
});

describe('AuditLogScreen', () => {
  it('shows a loading state while the first page comes', async () => {
    await render(<AuditLogScreen log={log({ loading: true })} />);

    expect(screen.getByLabelText('Cargando...')).toBeOnTheScreen();
  });

  it('says so when there are no entries', async () => {
    await render(<AuditLogScreen log={log()} />);

    expect(screen.getByText('Todavía no hay acciones de moderación registradas')).toBeOnTheScreen();
  });

  it('lists the entries', async () => {
    await render(<AuditLogScreen log={log({ entries: [entry('b'), entry('a')] })} />);

    expect(screen.getAllByText('expulsó a')).toHaveLength(2);
  });

  it('a failed first page offers to retry', async () => {
    const retry = jest.fn();
    await render(<AuditLogScreen log={log({ failure: 'service', retry })} />);

    expect(screen.getByText('No se pudo cargar el registro. Reintentá')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByText('Reintentar'));
    expect(retry).toHaveBeenCalled();
  });

  it('without permission it says so and has nothing to retry', async () => {
    await render(<AuditLogScreen log={log({ failure: 'forbidden' })} />);

    expect(screen.getByText('No tenés permiso para ver el registro de auditoría')).toBeOnTheScreen();
    expect(screen.queryByText('Reintentar')).toBeNull();
  });

  it('a network failure keeps the entries already loaded', async () => {
    await render(<AuditLogScreen log={log({ failure: 'network', entries: [entry('a')] })} />);

    expect(screen.getByText('No hay conexión. Reintentá')).toBeOnTheScreen();
    expect(screen.getByText('expulsó a')).toBeOnTheScreen();
  });

  it('a failed next page keeps the list and offers to retry at the end', async () => {
    const retry = jest.fn();
    await render(<AuditLogScreen log={log({ entries: [entry('a')], loadMoreFailure: 'network', retry })} />);

    expect(screen.getByText('expulsó a')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByText('Reintentar'));
    expect(retry).toHaveBeenCalled();
  });

  it('reaching the end loads more', async () => {
    const loadMore = jest.fn();
    await render(<AuditLogScreen log={log({ entries: [entry('a')], hasMore: true, loadMore })} />);

    fireEvent(screen.getByTestId('audit-log-list'), 'onEndReached');

    expect(loadMore).toHaveBeenCalled();
  });

  it('keeps the position of whoever scrolled down when entries come in on top', async () => {
    await render(<AuditLogScreen log={log({ entries: [entry('a')] })} />);

    expect(screen.getByTestId('audit-log-list').props.maintainVisibleContentPosition).toEqual({
      minIndexForVisible: 0,
      autoscrollToTopThreshold: 40,
    });
  });
});
