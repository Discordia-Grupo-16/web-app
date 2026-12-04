import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Role, ServerMember } from '@discordia/api';
import { authorView, splitMentions, useAuth, useMentionDirectory, usePublicProfiles, useSearchMessages } from '@discordia/core';
import { membersService, messagesService } from '@/shared/api';
import { MessageContent } from './MessageContent';

interface SearchScreenProps {
  serverId: string;
  onClose: () => void;
  /** The members and roles of the server: the names of the mention marks in the results (SCRUM-47). */
  members?: ServerMember[];
  roles?: Role[];
}

const NO_MEMBERS: ServerMember[] = [];
const NO_ROLES: Role[] = [];

const AVATAR_COLORS = ['#7289da', '#43b581', '#faa61a', '#f47fff', '#f04747', '#00b0f4', '#747f8d', '#e67e22'];

const avatarColor = (id: string): string => {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

export const SearchScreen = ({ serverId, onClose, members = NO_MEMBERS, roles = NO_ROLES }: SearchScreenProps) => {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [authorFilter, setAuthorFilter] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [pickerVisible, setPickerVisible] = useState(false);
  const { state, search, loadMore, clear } = useSearchMessages(serverId, messagesService);

  useEffect(() => {
    membersService.listMembers(serverId)
      .then(list => setMemberIds(list.map(m => m.user_id)))
      .catch(() => {});
  }, [serverId]);

  const profileIds = useMemo(
    () => [...new Set([...memberIds, ...state.results.map(r => r.authorId)])].filter(id => id !== user?.id),
    [memberIds, state.results, user?.id],
  );
  const profiles = usePublicProfiles(profileIds);

  // A result can mention someone who is no longer a member: their name is asked for too.
  const mentionedIds = useMemo(
    () => [
      ...new Set(
        state.results.flatMap((m) => splitMentions(m.content, m.mentions).flatMap((s) => (s.kind === 'user' ? [s.id] : []))),
      ),
    ],
    [state.results],
  );
  const { names } = useMentionDirectory(members, roles, user, mentionedIds);

  const handleSearch = () => {
    if (!query.trim() && !authorFilter) return;
    search(query.trim(), authorFilter);
  };

  const handleClose = () => {
    clear();
    onClose();
  };

  const selectedName = authorFilter === user?.id
    ? (user?.name ?? 'Yo')
    : (authorFilter ? (profiles.get(authorFilter)?.name ?? authorFilter) : '');

  const hasSearched = state.activeQuery !== '' || state.activeAuthorId !== '';

  return (
    <SafeAreaView className="flex-1 bg-[#36393f]" edges={['bottom']}>
      <View className="px-3 py-2" style={{ borderBottomWidth: 1, borderBottomColor: '#202225' }}>
        <View className="flex-row gap-2 items-center">
          <TextInput
            autoFocus
            className="flex-1 bg-[#40444b] text-white rounded px-3 py-2 text-sm"
            placeholder="Buscar mensajes…"
            placeholderTextColor="#72767d"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
          <TouchableOpacity
            onPress={handleSearch}
            className="px-3 py-2 rounded bg-[#5865f2] justify-center"
          >
            <Text className="text-white text-sm font-medium">Buscar</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleClose} className="p-2" accessibilityLabel="Cerrar búsqueda">
            <Text style={{ color: '#72767d', fontSize: 18 }}>✕</Text>
          </TouchableOpacity>
        </View>
        <View className="flex-row items-center gap-2 mt-2">
          <TouchableOpacity
            onPress={() => setPickerVisible(true)}
            className="flex-1 px-3 py-1.5 rounded flex-row items-center justify-between"
            style={{ backgroundColor: '#40444b' }}
          >
            <Text style={{ color: authorFilter ? '#ffffff' : '#72767d', fontSize: 12 }}>
              {authorFilter ? selectedName : 'Filtrar por autor…'}
            </Text>
            <Text style={{ color: '#72767d', fontSize: 10 }}>▼</Text>
          </TouchableOpacity>
          {authorFilter !== '' && (
            <TouchableOpacity
              onPress={() => setAuthorFilter('')}
              className="px-2 py-1.5 rounded"
              style={{ backgroundColor: '#2f3136' }}
            >
              <Text style={{ color: '#b9bbbe', fontSize: 12 }}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Member picker modal */}
      <Modal visible={pickerVisible} transparent animationType="slide">
        <Pressable
          className="flex-1"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
          onPress={() => setPickerVisible(false)}
        >
          <View
            className="absolute bottom-0 left-0 right-0 rounded-t-2xl"
            style={{ backgroundColor: '#2f3136', maxHeight: '60%' }}
          >
            <Pressable>
              <View className="px-4 pt-4 pb-2 flex-row justify-between items-center">
                <Text className="text-white font-bold text-base">Filtrar por autor</Text>
                <TouchableOpacity onPress={() => setPickerVisible(false)}>
                  <Text style={{ color: '#72767d' }}>✕</Text>
                </TouchableOpacity>
              </View>
              <ScrollView>
                <TouchableOpacity
                  className="px-4 py-3 flex-row items-center"
                  style={{ backgroundColor: authorFilter === '' ? '#40444b' : 'transparent' }}
                  onPress={() => { setAuthorFilter(''); setPickerVisible(false); }}
                >
                  <Text className="text-white text-sm">Cualquier autor</Text>
                </TouchableOpacity>
                {user && (
                  <TouchableOpacity
                    className="px-4 py-3 flex-row items-center"
                    style={{ backgroundColor: authorFilter === user.id ? '#40444b' : 'transparent' }}
                    onPress={() => { setAuthorFilter(user.id); setPickerVisible(false); }}
                  >
                    <Text className="text-white text-sm">{user.name} (yo)</Text>
                  </TouchableOpacity>
                )}
                {memberIds
                  .filter(id => id !== user?.id)
                  .map(id => {
                    const name = profiles.get(id)?.name ?? id;
                    return (
                      <TouchableOpacity
                        key={id}
                        className="px-4 py-3 flex-row items-center"
                        style={{ backgroundColor: authorFilter === id ? '#40444b' : 'transparent' }}
                        onPress={() => { setAuthorFilter(id); setPickerVisible(false); }}
                      >
                        <Text className="text-white text-sm">{name}</Text>
                      </TouchableOpacity>
                    );
                  })
                }
              </ScrollView>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {state.loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#7289da" />
        </View>
      ) : state.error ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-sm text-center" style={{ color: '#ed4245' }}>
            Error al buscar. Intentá de nuevo.
          </Text>
        </View>
      ) : !hasSearched ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-sm text-center" style={{ color: '#72767d' }}>
            Ingresá un texto o filtrá por autor y presioná Buscar.
          </Text>
        </View>
      ) : state.results.length === 0 ? (
        <View className="flex-1 items-center justify-center">
          <Text className="text-sm" style={{ color: '#72767d' }}>Sin resultados.</Text>
        </View>
      ) : (
        <FlatList
          data={state.results}
          keyExtractor={item => item.messageId}
          onEndReached={() => { if (state.hasMore && !state.loadingMore) loadMore(); }}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            state.loadingMore
              ? <View className="py-4"><ActivityIndicator color="#7289da" /></View>
              : state.loadMoreError
                ? (
                    <TouchableOpacity onPress={loadMore} className="items-center py-4">
                      <Text className="text-sm" style={{ color: '#ed4245' }}>
                        Error al cargar más. Reintentar
                      </Text>
                    </TouchableOpacity>
                  )
                : null
          }
          renderItem={({ item: msg }) => {
            const { name, avatarUrl } = authorView(msg.authorId, user ?? null, profiles.get(msg.authorId));
            const color = avatarColor(msg.authorId);
            const time = new Date(msg.createdAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
            return (
              <View className="flex-row px-4 py-2">
                <View
                  className="w-9 h-9 rounded-full items-center justify-center overflow-hidden mr-3 shrink-0"
                  style={{ backgroundColor: avatarUrl ? 'transparent' : color }}
                >
                  {avatarUrl
                    ? <Image source={{ uri: avatarUrl }} className="w-full h-full" />
                    : <Text className="text-white font-bold">{(name[0] ?? '?').toUpperCase()}</Text>
                  }
                </View>
                <View className="flex-1">
                  <View className="flex-row items-baseline flex-wrap">
                    <Text className="text-white font-bold text-sm mr-2">{name}</Text>
                    <Text className="text-xs" style={{ color: '#72767d' }}>{time}</Text>
                    {msg.editedAt && (
                      <Text className="text-xs ml-1" style={{ color: '#72767d' }}> (editado)</Text>
                    )}
                  </View>
                  <Text className="text-sm text-[#dcddde]">
                    <MessageContent content={msg.content} mentions={msg.mentions} names={names} />
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
};
