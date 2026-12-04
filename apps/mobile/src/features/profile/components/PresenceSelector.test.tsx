import { render, screen, userEvent } from '@testing-library/react-native';
import type { ManualPresenceState } from '@discordia/core';
import { PresenceSelector } from './PresenceSelector';

const state = (overrides: Partial<ManualPresenceState> = {}): ManualPresenceState => ({
  manual: null,
  status: 'online',
  saving: false,
  failed: false,
  choose: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('PresenceSelector', () => {
  it('offers online, do not disturb and invisible, with the hint of the last one', async () => {
    await render(<PresenceSelector presence={state()} />);

    expect(screen.getByLabelText('En línea')).toBeOnTheScreen();
    expect(screen.getByLabelText('No molestar')).toBeOnTheScreen();
    expect(screen.getByLabelText('Invisible')).toBeOnTheScreen();
    expect(screen.getByText('Aparecés como desconectado')).toBeOnTheScreen();
  });

  it.each([
    [null, 'En línea'],
    ['dnd', 'No molestar'],
    ['invisible', 'Invisible'],
  ] as const)('marks the option of the manual status %s', async (manual, label) => {
    await render(<PresenceSelector presence={state({ manual })} />);

    // Exactly one option is marked: the one of the manual status.
    for (const radio of screen.getAllByRole('radio')) {
      if (radio.props.accessibilityLabel === label) expect(radio).toBeChecked();
      else expect(radio).not.toBeChecked();
    }
  });

  it('chooses do not disturb', async () => {
    const presence = state();
    const user = userEvent.setup();
    await render(<PresenceSelector presence={presence} />);

    await user.press(screen.getByLabelText('No molestar'));

    expect(presence.choose).toHaveBeenCalledWith('dnd');
  });

  it('goes back to the automatic status with "En línea"', async () => {
    const presence = state({ manual: 'dnd', status: 'dnd' });
    const user = userEvent.setup();
    await render(<PresenceSelector presence={presence} />);

    await user.press(screen.getByLabelText('En línea'));

    expect(presence.choose).toHaveBeenCalledWith(null);
  });

  it('chooses invisible', async () => {
    const presence = state();
    const user = userEvent.setup();
    await render(<PresenceSelector presence={presence} />);

    await user.press(screen.getByLabelText('Invisible'));

    expect(presence.choose).toHaveBeenCalledWith('invisible');
  });

  it('does not let a second choice go out while one is being saved', async () => {
    const presence = state({ saving: true });
    const user = userEvent.setup();
    await render(<PresenceSelector presence={presence} />);

    await user.press(screen.getByLabelText('No molestar'));

    expect(presence.choose).not.toHaveBeenCalled();
  });

  it('says it when the change could not be saved', async () => {
    await render(<PresenceSelector presence={state({ failed: true })} />);

    expect(screen.getByText('No pudimos cambiar tu estado. Probá de nuevo.')).toBeOnTheScreen();
  });

  it('shows no error when everything went well', async () => {
    await render(<PresenceSelector presence={state()} />);

    expect(screen.queryByText(/No pudimos cambiar/)).not.toBeOnTheScreen();
  });
});
