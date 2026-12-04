import { Text, TouchableOpacity, View } from 'react-native';
import { mentionLabel, type MentionPick } from '@discordia/core';

interface MentionSuggestionsProps {
  suggestions: MentionPick[];
  onPick: (pick: MentionPick) => void;
}

const keyOf = (pick: MentionPick) => (pick.kind === 'everyone' ? 'everyone' : `${pick.kind}:${pick.id}`);

const HINTS: Record<MentionPick['kind'], string> = {
  user: '',
  role: 'Rol',
  everyone: 'Avisa a todos los que ven el canal',
};

// The list that opens above the composer after an `@` (SCRUM-47). It lives inside the composer, so
// it moves with the keyboard like the input does, and it is not a Modal, which would take the focus
// away from the TextInput.
export const MentionSuggestions = ({ suggestions, onPick }: MentionSuggestionsProps) => {
  if (suggestions.length === 0) return null;
  return (
    <View accessibilityLabel="Sugerencias de menciones" className="mb-2 rounded-md bg-[#2f3136] py-1">
      {suggestions.map((pick) => (
        <TouchableOpacity
          key={keyOf(pick)}
          accessibilityRole="button"
          accessibilityLabel={mentionLabel(pick)}
          onPress={() => onPick(pick)}
          className="flex-row items-baseline px-3 py-2"
        >
          <Text className="text-sm font-semibold text-[#dcddde]">{mentionLabel(pick)}</Text>
          {HINTS[pick.kind] !== '' && <Text className="ml-2 text-xs text-[#99aab5]">{HINTS[pick.kind]}</Text>}
        </TouchableOpacity>
      ))}
    </View>
  );
};
