import AsyncStorage from '@react-native-async-storage/async-storage';
import { readManualPresence, saveManualPresence } from './manualPresence';

describe('manualPresence (mobile)', () => {
  afterEach(() => AsyncStorage.clear());

  it('has no manual status for a user who never chose one', async () => {
    await expect(readManualPresence('u1')).resolves.toBeNull();
  });

  it.each(['dnd', 'invisible'] as const)('remembers %s for the user', async (manual) => {
    await saveManualPresence('u1', manual);

    await expect(readManualPresence('u1')).resolves.toBe(manual);
  });

  it('keeps each user apart', async () => {
    await saveManualPresence('u1', 'dnd');

    await expect(readManualPresence('u2')).resolves.toBeNull();
  });

  it('forgets it when the user goes back to the automatic status', async () => {
    await saveManualPresence('u1', 'dnd');

    await saveManualPresence('u1', null);

    await expect(readManualPresence('u1')).resolves.toBeNull();
    await expect(AsyncStorage.getAllKeys()).resolves.toEqual([]);
  });

  it('ignores a value it does not know', async () => {
    await AsyncStorage.setItem('discordia.presence.u1', 'banana');

    await expect(readManualPresence('u1')).resolves.toBeNull();
  });

  it('does not break when the storage fails', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk'));

    await expect(readManualPresence('u1')).resolves.toBeNull();
    await expect(saveManualPresence('u1', 'dnd')).resolves.toBeUndefined();
  });
});
