import { useEffect, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity,
  Modal, TextInput, ActivityIndicator, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { serversService } from '@/shared/api';
import type { Server } from '@discordia/api';
import { useMarkAllRead, useServerNotificationSetting, useServerUnread } from '@discordia/core';
import { UnreadMarks } from '@/shared/ui/UnreadMarks';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';
import { getErrorDetail } from '@discordia/api';
import { KeyboardAvoidingView } from '@/shared/ui/keyboard';

// The row of a server, in its own component because the unread hook is per server.
function ServerRow({ server, onOpen }: { server: Server; onOpen: () => void }) {
  const { unread, mentionCount, highlight } = useServerUnread(server.id);
  // A muted server keeps the mark of its news, without a count (SCRUM-77).
  const { muted } = useServerNotificationSetting(server.id);
  return (
    <TouchableOpacity
      onPress={onOpen}
      className="bg-[#2c2f33] rounded-xl px-4 py-4 flex-row items-center justify-between"
    >
      {server.avatar_url ? (
        <Image
          source={{ uri: server.avatar_url }}
          style={{ width: 44, height: 44, borderRadius: 22, marginRight: 12 }}
        />
      ) : (
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#7289da', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
          <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 18 }}>{server.name[0].toUpperCase()}</Text>
        </View>
      )}
      <View className="flex-1 mr-3">
        <Text className={`text-white text-base ${unread ? 'font-black' : 'font-bold'}`}>
          {server.name}
          {muted && <Text accessibilityLabel={`El servidor ${server.name} está silenciado`}> 🔕</Text>}
        </Text>
        {server.description ? (
          <Text className="text-[#99aab5] text-xs mt-0.5" numberOfLines={1}>
            {server.description}
          </Text>
        ) : null}
        <Text className="text-[#72767d] text-xs mt-1">
          {server.channels.length} canal{server.channels.length !== 1 ? 'es' : ''}
        </Text>
      </View>
      {unread && <UnreadMarks mentionCount={mentionCount} highlight={highlight} what={`el servidor ${server.name}`} />}
      <Text className="text-[#7289da] text-lg ml-2">›</Text>
    </TouchableOpacity>
  );
}

export function ServersScreen() {
  const router = useRouter();
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const { anyUnread, markAllRead } = useMarkAllRead();

  useEffect(() => {
    serversService.getServers()
      .then(setServers)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const localChangeRef = useRef(0);
  useLiveRefresh({
    resources: ['servers'],
    refresh: () => {
      const startedAt = localChangeRef.current;
      serversService.getServers()
        .then(list => { if (localChangeRef.current === startedAt) setServers(list); })
        .catch(() => { /* keep the current list; the next tick retries */ });
    },
  });

  return (
    <SafeAreaView className="flex-1 bg-[#23272a]" edges={['bottom']}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3 bg-[#2f3136] border-b border-[#202225]">
        <Text className="text-white font-black text-lg">Mis servidores</Text>
        <TouchableOpacity
          onPress={() => markAllRead().catch(console.error)}
          disabled={!anyUnread}
          accessibilityLabel="Marcar todo como leído"
          style={{ opacity: anyUnread ? 1 : 0.4 }}
        >
          <Text className="text-[#7289da] text-sm font-semibold">Marcar todo como leído</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#7289da" />
        </View>
      ) : (
        <FlatList
          data={servers}
          keyExtractor={s => s.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={
            <View className="items-center mt-16">
              <Text className="text-[#99aab5] text-sm">Todavía no tenés servidores.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <ServerRow server={item} onOpen={() => router.push(`/server/${item.id}`)} />
          )}
        />
      )}

      {/* Botones inferiores */}
      <View className="px-4 pb-4 gap-3">
        <TouchableOpacity
          onPress={() => router.push('/join')}
          className="bg-[#2c2f33] py-3 rounded-xl items-center border border-[#7289da]"
        >
          <Text className="text-[#7289da] font-bold">Unirme a un servidor</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setShowCreate(true)}
          className="bg-[#7289da] py-3 rounded-xl items-center"
        >
          <Text className="text-white font-bold">+ Crear servidor</Text>
        </TouchableOpacity>
      </View>

      <CreateServerModal
        visible={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={server => { localChangeRef.current += 1; setServers(prev => [...prev, server]); setShowCreate(false); }}
      />
    </SafeAreaView>
  );
}

function CreateServerModal({
  visible, onClose, onCreated,
}: { visible: boolean; onClose: () => void; onCreated: (s: Server) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setName(''); setDescription(''); setError(null); };

  const handleCreate = async () => {
    setLoading(true);
    setError(null);
    try {
      const server = await serversService.createServer(name.trim(), description.trim() || undefined);
      reset();
      onCreated(server);
    } catch (err) {
      setError(getErrorDetail(err) || 'Error al crear el servidor');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end bg-black/60">
        <View className="bg-[#36393f] rounded-t-2xl p-6">
          <Text className="text-white font-black text-xl mb-1">Crear servidor</Text>
          <Text className="text-[#99aab5] text-sm mb-5">Dale un nombre a tu comunidad.</Text>

          <Text className="text-[#99aab5] text-xs font-semibold uppercase tracking-wider mb-1">
            Nombre *
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Mi servidor"
            placeholderTextColor="#72767d"
            className="bg-[#23272a] text-white rounded-lg px-4 py-3 mb-3"
          />

          <Text className="text-[#99aab5] text-xs font-semibold uppercase tracking-wider mb-1">
            Descripción (opcional)
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Sobre qué es este servidor…"
            placeholderTextColor="#72767d"
            className="bg-[#23272a] text-white rounded-lg px-4 py-3 mb-4"
          />

          {error ? <Text className="text-[#ed4245] text-sm mb-3">{error}</Text> : null}

          <TouchableOpacity
            onPress={handleCreate}
            disabled={loading || !name.trim()}
            className="bg-[#7289da] py-3 rounded-xl items-center mb-2"
            style={{ opacity: loading || !name.trim() ? 0.6 : 1 }}
          >
            <Text className="text-white font-bold">{loading ? 'Creando…' : 'Crear servidor'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { reset(); onClose(); }} className="py-3 items-center">
            <Text className="text-[#99aab5]">Cancelar</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
