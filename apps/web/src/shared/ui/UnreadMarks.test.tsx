import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnreadMarks } from './UnreadMarks';

describe('UnreadMarks', () => {
    it('shows the count of mentions, and 99+ from the cap of the server (SCRUM-47)', () => {
        const { rerender } = render(<UnreadMarks mentionCount={7} highlight what="el canal general" />);
        expect(screen.getByRole('img', { name: '7 menciones sin leer en el canal general' })).toHaveTextContent('7');

        rerender(<UnreadMarks mentionCount={100} highlight what="el canal general" />);
        expect(screen.getByRole('img')).toHaveTextContent('99+');
    });

    it('without mentions it is the dot of plain activity', () => {
        render(<UnreadMarks mentionCount={0} highlight={false} what="el canal general" />);
        expect(screen.getByRole('img', { name: 'Mensajes sin leer en el canal general' })).toHaveStyle({ background: '#fff' });
    });

    it('highlighted without mentions (level all) it is a red dot, without a count (SCRUM-78)', () => {
        render(<UnreadMarks mentionCount={0} highlight what="el canal general" />);
        const dot = screen.getByRole('img', { name: 'Mensajes nuevos en el canal general' });
        expect(dot).toHaveStyle({ background: '#ed4245' });
        expect(dot).toHaveTextContent('');
    });
});
