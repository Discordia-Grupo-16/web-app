import { Text, TouchableOpacity, View } from 'react-native';

/** An action more on the right of the header, to the left of the "+". */
export interface SectionHeaderExtra {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}

export function SectionHeader({ title, canManage, onAdd, extra }: {
  title: string; canManage: boolean; onAdd: () => void; extra?: SectionHeaderExtra;
}) {
  return (
    <View className="flex-row items-center justify-between px-1 mt-2">
      <Text className="text-[#8e9297] text-xs font-semibold uppercase tracking-widest">{title}</Text>
      <View className="flex-row items-center gap-4">
        {extra && (
          <TouchableOpacity onPress={extra.onPress} accessibilityRole="button" accessibilityLabel={extra.accessibilityLabel}>
            <Text className="text-[#aab3ff] text-sm font-semibold">{extra.label}</Text>
          </TouchableOpacity>
        )}
        {canManage && (
          <TouchableOpacity onPress={onAdd}>
            <Text className="text-[#8e9297] text-xl leading-5">+</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
