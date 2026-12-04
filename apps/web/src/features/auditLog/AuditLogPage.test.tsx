import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AuditEntryView, AuditLog } from '@discordia/core';
import { AuditLogPage } from './AuditLogPage';

const entry = (id: string): AuditEntryView => ({
    id,
    icon: 'kick',
    phrase: [
        { kind: 'person', userId: 'ana', person: { status: 'ready', name: 'Ana', avatarUrl: null } },
        { kind: 'text', text: 'expulsó a' },
        { kind: 'person', userId: 'lucia', person: { status: 'ready', name: 'Lucía', avatarUrl: null } },
    ],
    detail: null,
    when: '03/12/2026 15:40',
});

const log = (fields: Partial<AuditLog> = {}): AuditLog => ({
    entries: [],
    loading: false,
    failure: null,
    hasMore: false,
    loadingMore: false,
    loadMoreFailure: null,
    loadMore: vi.fn(),
    refresh: vi.fn(),
    retry: vi.fn(),
    ...fields,
});

describe('AuditLogPage', () => {
    it('shows its title and a loading state while the first page comes', () => {
        render(<AuditLogPage log={log({ loading: true })} />);

        expect(screen.getByRole('heading', { name: 'Registro de auditoría' })).toBeInTheDocument();
        expect(screen.getByText('Cargando...')).toBeInTheDocument();
    });

    it('says so when there are no entries', () => {
        render(<AuditLogPage log={log()} />);

        expect(screen.getByText('Todavía no hay acciones de moderación registradas')).toBeInTheDocument();
    });

    it('lists the entries', () => {
        render(<AuditLogPage log={log({ entries: [entry('b'), entry('a')] })} />);

        expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });

    it('a failed first page offers to retry', async () => {
        const retry = vi.fn();
        render(<AuditLogPage log={log({ failure: 'service', retry })} />);

        expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar el registro. Reintentá');
        await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
        expect(retry).toHaveBeenCalled();
    });

    it('a network failure keeps the entries already loaded', () => {
        render(<AuditLogPage log={log({ failure: 'network', entries: [entry('a')] })} />);

        expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión. Reintentá');
        expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });

    it('without permission it says so and has nothing to retry', () => {
        render(<AuditLogPage log={log({ failure: 'forbidden' })} />);

        expect(screen.getByRole('alert')).toHaveTextContent('No tenés permiso para ver el registro de auditoría');
        expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    });

    it('a failed next page keeps the list and offers to retry at the end', async () => {
        const retry = vi.fn();
        render(<AuditLogPage log={log({ entries: [entry('a')], loadMoreFailure: 'network', retry })} />);

        expect(screen.getAllByRole('listitem')).toHaveLength(1);
        await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
        expect(retry).toHaveBeenCalled();
    });

    it('reaching the end loads more', () => {
        const loadMore = vi.fn();
        render(<AuditLogPage log={log({ entries: [entry('a')], hasMore: true, loadMore })} />);
        const scroller = screen.getByTestId('audit-log-scroller');
        Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 500 });
        Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 400 });
        scroller.scrollTop = 60;

        scroller.dispatchEvent(new Event('scroll'));

        expect(loadMore).toHaveBeenCalled();
    });

    it('new entries on top do not move the list of whoever is reading below', () => {
        const { rerender } = render(<AuditLogPage log={log({ entries: [entry('b'), entry('a')] })} />);
        const scroller = screen.getByTestId('audit-log-scroller');
        let height = 1000;
        Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => height });
        rerender(<AuditLogPage log={log({ entries: [entry('b'), entry('a')] })} />);
        scroller.scrollTop = 300;

        height = 1120;
        rerender(<AuditLogPage log={log({ entries: [entry('d'), entry('c'), entry('b'), entry('a')] })} />);

        expect(scroller.scrollTop).toBe(420);
    });

    it('whoever is at the top sees the new entries appear', () => {
        const { rerender } = render(<AuditLogPage log={log({ entries: [entry('a')] })} />);
        const scroller = screen.getByTestId('audit-log-scroller');
        let height = 1000;
        Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => height });
        rerender(<AuditLogPage log={log({ entries: [entry('a')] })} />);
        scroller.scrollTop = 0;

        height = 1060;
        rerender(<AuditLogPage log={log({ entries: [entry('b'), entry('a')] })} />);

        expect(scroller.scrollTop).toBe(0);
    });
});
