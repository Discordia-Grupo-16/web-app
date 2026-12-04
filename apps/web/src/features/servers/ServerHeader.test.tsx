import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ServerHeader } from './ServerHeader';

describe('ServerHeader', () => {
    it('shows the counter next to the title when it is above 0', () => {
        render(<ServerHeader title="Club de lectura" badge={2} badgeLabel="2 reportes pendientes" />);

        expect(screen.getByLabelText('2 reportes pendientes')).toHaveTextContent('2');
    });

    it.each([0, null, undefined])('shows no counter for %s', badge => {
        render(<ServerHeader title="Club de lectura" badge={badge} badgeLabel="reportes" />);

        expect(screen.queryByLabelText('reportes')).not.toBeInTheDocument();
    });
});
