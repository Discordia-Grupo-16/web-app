import { render, screen } from '@testing-library/react-native';
import { PRESENCE_LABELS } from '@discordia/core';
import type { PresenceStatus } from '@discordia/api';
import { PresenceDot } from './PresenceDot';

describe('PresenceDot', () => {
  it.each(['online', 'idle', 'dnd', 'offline'] as PresenceStatus[])(
    'says the %s status with its label, not only with a color',
    async (status) => {
      await render(<PresenceDot status={status} ring="#2c2f33" />);

      expect(screen.getByLabelText(PRESENCE_LABELS[status])).toBeOnTheScreen();
    },
  );

  it('uses a different color for each status', async () => {
    const colorOf = async (status: PresenceStatus) => {
      const { unmount } = await render(<PresenceDot status={status} ring="#2c2f33" />);
      const color = screen.getByLabelText(PRESENCE_LABELS[status]).props.style.backgroundColor;
      await unmount();
      return color;
    };

    const colors = [await colorOf('online'), await colorOf('idle'), await colorOf('dnd'), await colorOf('offline')];

    expect(new Set(colors).size).toBe(4);
  });

  it('is bigger on a big avatar', async () => {
    await render(<PresenceDot status="online" ring="#18191c" size="lg" />);

    expect(screen.getByLabelText('En línea').props.style.width).toBeGreaterThan(12);
  });
});
