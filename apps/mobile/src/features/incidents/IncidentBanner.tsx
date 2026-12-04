import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { isCancel } from 'axios';
import type { Incident, IncidentType } from '@discordia/api';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { publicIncidentService } from '@/shared/api';
import { useAppActiveRefresh } from '@/shared/hooks/useAppActiveRefresh';
import { BACKUP_POLL_INTERVAL_MS, useServerEvents } from '@discordia/core';

const INCIDENT_STYLES: Record<IncidentType, { background: string; label: string }> = {
  degraded: { background: '#a16207', label: 'Rendimiento degradado' },
  maintenance: { background: '#1d4ed8', label: 'Mantenimiento' },
  outage: { background: '#b91c1c', label: 'Interrupción del servicio' },
  info: { background: '#15803d', label: 'Información' },
};

export function IncidentBanner() {
  const { top } = useSafeAreaInsets();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const refresh = useCallback(() => {
    const controller = new AbortController();
    publicIncidentService.listOpenIncidents({ limit: 2 }, controller.signal)
      .then(({ data }) => setIncidents(data.filter((incident) => !incident.resolved).slice(0, 2)))
      .catch((error: unknown) => { if (!isCancel(error)) console.error('Failed to refresh incidents', error); });
    return () => controller.abort();
  }, []);

  useEffect(() => refresh(), [refresh]);
  useServerEvents({ resources: ['incidents'], onInvalidate: () => { void refresh(); } });
  useAppActiveRefresh(() => { void refresh(); }, BACKUP_POLL_INTERVAL_MS);

  const visibleIncidents = incidents.filter((incident) => !dismissedIds.includes(incident.id));
  if (visibleIncidents.length === 0 && !selectedIncident) return null;

  return (
    <View style={{ paddingTop: top }}>
      {visibleIncidents.map((incident) => (
        <View key={incident.id} accessibilityRole="summary" className="flex-row items-center gap-2 px-4 py-2" style={{ backgroundColor: INCIDENT_STYLES[incident.type].background }}>
          <Text className="flex-1 text-white text-sm font-bold">{incident.title}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => setSelectedIncident(incident)} className="rounded px-3 py-2 bg-white/20">
            <Text className="text-white text-sm font-semibold">Ver más</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Cerrar aviso: ${incident.title}`} onPress={() => setDismissedIds((ids) => [...ids, incident.id])} className="rounded px-3 py-2 bg-white/20">
            <Text className="text-white text-sm font-semibold">Cerrar</Text>
          </TouchableOpacity>
        </View>
      ))}
      <Modal visible={selectedIncident !== null} transparent animationType="fade" onRequestClose={() => setSelectedIncident(null)}>
        {selectedIncident && (
          <View className="flex-1 justify-center bg-black/70 p-5">
            <Pressable accessibilityLabel="Cerrar detalle" className="absolute inset-0" onPress={() => setSelectedIncident(null)} />
            <View accessibilityRole="summary" className="rounded-2xl p-5" style={{ backgroundColor: '#36393f' }}>
              <Text className="text-xs font-bold uppercase" style={{ color: '#99aab5' }}>{INCIDENT_STYLES[selectedIncident.type].label}</Text>
              <Text className="mt-1 text-xl font-bold text-white">{selectedIncident.title}</Text>
              <Text className="mt-4 text-sm text-[#dcddde]">{selectedIncident.description}</Text>
              <Text className="mt-5 text-xs font-bold uppercase text-[#99aab5]">Servicios afectados</Text>
              {selectedIncident.affected_services.length > 0 ? (
                <View className="mt-2 flex-row flex-wrap gap-2">
                  {selectedIncident.affected_services.map((service) => <Text key={service} className="rounded px-2 py-1 text-xs text-white bg-white/10">{service}</Text>)}
                </View>
              ) : <Text className="mt-2 text-sm text-[#99aab5]">Sin servicios especificados.</Text>}
              <Text className="mt-5 text-xs text-[#99aab5]">Creado: {new Date(selectedIncident.created_at).toLocaleString('es-AR')}</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => setSelectedIncident(null)} className="mt-5 self-end rounded px-4 py-2 bg-white/10">
                <Text className="text-sm font-semibold text-white">Cerrar</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
}
