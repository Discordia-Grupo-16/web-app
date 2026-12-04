import { useState } from 'react';
import { ActivityIndicator, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getErrorDetail } from '@discordia/api';
import { serversService } from '@/shared/api';

interface Props {
  serverId: string;
  serverName: string;
  onClose: () => void;
}

export function DeleteServerModal({ serverId, serverName, onClose }: Props) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = input.trim() === serverName;

  const handleDelete = async () => {
    setLoading(true);
    setError(null);
    try {
      await serversService.deleteServer(serverId);
      onClose();
      router.back();
    } catch (err) {
      setError(getErrorDetail(err) ?? 'Error al eliminar el servidor');
      setLoading(false);
    }
  };

  return (
    <Modal testID="delete-server-modal" visible transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 justify-center items-center bg-black/70 p-4">
        <View className="w-full max-w-sm bg-[#36393f] rounded-2xl p-6">
          <Text className="text-white font-black text-lg mb-2">Eliminar servidor</Text>
          <Text className="text-[#99aab5] text-sm mb-4">
            Esta acción es irreversible. Se borrarán todos los canales, mensajes y configuraciones del servidor.
          </Text>
          <Text className="text-[#99aab5] text-sm mb-2">
            Escribí <Text className="text-white font-semibold">{serverName}</Text> para confirmar.
          </Text>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={serverName}
            placeholderTextColor="#72767d"
            editable={!loading}
            autoComplete="off"
            autoCorrect={false}
            accessibilityLabel="Nombre del servidor para confirmar"
            className="bg-[#23272a] text-white rounded-lg px-4 py-3 mb-4"
          />
          {error ? <Text className="text-[#ed4245] text-sm mb-4">{error}</Text> : null}
          <TouchableOpacity
            testID="delete-server-button"
            onPress={handleDelete}
            disabled={loading || !matches}
            className="bg-[#ed4245] py-3 rounded-xl items-center mb-2"
            style={{ opacity: loading || !matches ? 0.4 : 1 }}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text className="text-white font-bold">Eliminar servidor</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} disabled={loading} className="py-3 items-center">
            <Text className="text-[#99aab5]">Cancelar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
