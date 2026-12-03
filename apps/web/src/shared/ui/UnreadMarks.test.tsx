import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnreadMarks } from './UnreadMarks';

describe('UnreadMarks', () => {
    it('shows the count of mentions, and 99+ from the cap of the server (SCRUM-47)', () => {
        const { rerender } = render(<UnreadMarks mentionCount={7} what="el canal general" />);
        expect(screen.getByRole('img', { name: '7 menciones sin leer en el canal general' })).toHaveTextContent('7');

        rerender(<UnreadMarks mentionCount={100} what="el canal general" />);
        expect(screen.getByRole('img')).toHaveTextContent('99+');
    });

    it('without mentions it is the dot of plain activity', () => {
        render(<UnreadMarks mentionCount={0} what="el canal general" />);
        expect(screen.getByRole('img', { name: 'Mensajes sin leer en el canal general' })).toHaveTextContent('');
    });
});
