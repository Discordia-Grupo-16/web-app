import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ManualPresence } from '@discordia/api';

// `chat` has no endpoint to read the manual status back (SCRUM-27), so the phone remembers it.
const key = (userId: string) => `discordia.presence.${userId}`;

export const readManualPresence = async (userId: string): Promise<ManualPresence> => {
  try {
    const saved = await AsyncStorage.getItem(key(userId));
    return saved === 'dnd' || saved === 'invisible' ? saved : null;
  } catch {
    return null;
  }
};

export const saveManualPresence = async (userId: string, manual: ManualPresence): Promise<void> => {
  try {
    if (manual) await AsyncStorage.setItem(key(userId), manual);
    else await AsyncStorage.removeItem(key(userId));
  } catch {
    // It only feeds the selector: losing it falls back to "En línea" without breaking anything.
  }
};
