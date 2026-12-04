import { Text, TouchableOpacity, View } from 'react-native';
import { REPORT_TEXTS } from '@discordia/core';

interface Props {
  /** null while unknown. */
  pendingGroups: number | null;
  onOpen: () => void;
}

/** The "Reportes" row of the "Moderación" section, with its counter. Only drawn for moderators. */
export function ReportsSection({ pendingGroups, onOpen }: Props) {
  const count = pendingGroups ?? 0;
  return (
    <View className="mt-1">
      <TouchableOpacity
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `${REPORT_TEXTS.pendingItem}, ${REPORT_TEXTS.pendingBadge(count)}` : REPORT_TEXTS.pendingItem}
        className="flex-row items-center bg-[#2c2f33] rounded-xl px-4"
        style={{ minHeight: 48 }}
      >
        <Text className="text-white text-base flex-1">⚑ {REPORT_TEXTS.pendingItem}</Text>
        {count > 0 && (
          <View className="bg-[#ed4245] rounded-full px-2 mr-2" style={{ minWidth: 22, alignItems: 'center' }}>
            <Text className="text-white text-xs font-bold">{count}</Text>
          </View>
        )}
        <Text className="text-[#8e9297] text-base">›</Text>
      </TouchableOpacity>
    </View>
  );
}
