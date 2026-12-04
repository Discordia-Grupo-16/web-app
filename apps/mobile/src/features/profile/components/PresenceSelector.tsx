import { Text, TouchableOpacity, View } from 'react-native';
import type { ManualPresence } from '@discordia/api';
import { PRESENCE_LABELS, type ManualPresenceState } from '@discordia/core';

const OPTIONS: { value: ManualPresence; label: string; hint?: string }[] = [
  { value: null, label: PRESENCE_LABELS.online },
  { value: 'dnd', label: PRESENCE_LABELS.dnd },
  { value: 'invisible', label: 'Invisible', hint: 'Aparecés como desconectado' },
];

// The status the user sets by hand (SCRUM-27, CA3). "En línea" goes back to the automatic one, so
// the user can still show as idle. Same options and texts as the web.
export function PresenceSelector({ presence }: { presence: ManualPresenceState }) {
  return (
    <View accessibilityRole="radiogroup">
      <Text className="text-[#72767d] text-xs font-bold uppercase tracking-wider mb-1">Estado</Text>
      {OPTIONS.map(({ value, label, hint }) => {
        const checked = presence.manual === value;
        return (
          <TouchableOpacity
            key={label}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked, disabled: presence.saving }}
            disabled={presence.saving}
            onPress={() => void presence.choose(value)}
            className="flex-row items-start py-2"
            style={{ opacity: presence.saving ? 0.6 : 1 }}
          >
            <View
              className="w-5 h-5 mt-0.5 mr-3 rounded-full items-center justify-center"
              style={{ borderWidth: 2, borderColor: checked ? '#7289da' : '#72767d' }}
            >
              {checked && <View className="w-2.5 h-2.5 rounded-full bg-[#7289da]" />}
            </View>
            <View className="flex-1">
              <Text className="text-[#dcddde] text-sm">{label}</Text>
              {hint && <Text className="text-[#99aab5] text-xs">{hint}</Text>}
            </View>
          </TouchableOpacity>
        );
      })}
      {presence.failed && (
        <Text accessibilityRole="alert" className="text-[#ed4245] text-xs mt-1">
          No pudimos cambiar tu estado. Probá de nuevo.
        </Text>
      )}
    </View>
  );
}
