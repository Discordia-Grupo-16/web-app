import { useCallback, useEffect, useState } from 'react';
import { isCancel } from 'axios';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { getApiErrorMessage, type Incident, type IncidentType } from '@discordia/api';
import { useServerEvents } from '@discordia/core';
import { publicIncidentService } from '@/shared/api';

const INCIDENT_LABELS: Record<IncidentType, string> = {
  degraded: 'Rendimiento degradado',
  maintenance: 'Mantenimiento',
  outage: 'Interrupción del servicio',
  info: 'Información',
};

interface PlatformStatusModalProps {
  visible: boolean;
  onClose: () => void;
}

const fetchActiveIncidents = async (signal: AbortSignal): Promise<Incident[]> => {
  const incidents: Incident[] = [];
  let offset = 0;
  let total: number;

  do {
    const page = await publicIncidentService.listOpenIncidents({ limit: 100, offset }, signal);
    incidents.push(...page.data);
    offset += page.data.length;
    total = page.meta.total;
    if (page.data.length === 0) break;
  } while (offset < total);

  return incidents.filter((incident) => !incident.resolved);
};

export function PlatformStatusModal({ visible, onClose }: PlatformStatusModalProps) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const closeModal = () => {
    setLoading(true);
    setError(null);
    setIncidents([]);
    onClose();
  };

  const refresh = useCallback(() => {
    if (!visible) return;
    const controller = new AbortController();
    fetchActiveIncidents(controller.signal)
      .then((activeIncidents) => {
        setIncidents(activeIncidents);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!isCancel(cause)) setError(getApiErrorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [visible]);

  useEffect(() => refresh(), [refresh]);
  useServerEvents({ resources: ['incidents'], onInvalidate: () => { void refresh(); }, enabled: visible });

  const status = incidents.some(({ type }) => type === 'degraded' || type === 'outage')
    ? { label: 'Degradado', color: '#ed4245' }
    : incidents.some(({ type }) => type === 'maintenance')
      ? { label: 'En mantenimiento', color: '#7289da' }
      : { label: 'Operativo', color: '#43b581' };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={closeModal}>
      <View className="flex-1 justify-center bg-black/70 p-4">
        <View className="max-h-[90%] overflow-hidden rounded-2xl bg-[#2c2f33]">
          <View className="flex-row items-start justify-between gap-4 border-b border-white/10 p-5">
            <View className="flex-1">
              <Text className="text-xl font-black text-white">Estado de la plataforma</Text>
              {!loading && !error && (
                <Text accessibilityLiveRegion="polite" className="mt-2 text-sm font-bold" style={{ color: status.color }}>
                  ● {status.label}
                </Text>
              )}
            </View>
            <TouchableOpacity accessibilityRole="button" onPress={closeModal} className="rounded bg-white/10 px-3 py-2">
              <Text className="text-sm font-semibold text-white">Cerrar</Text>
            </TouchableOpacity>
          </View>
          <ScrollView className="p-5">
            <Text className="mb-3 text-xs font-bold uppercase tracking-wider text-[#99aab5]">Incidentes activos</Text>
            {loading ? (
              <Text className="text-sm text-[#dcddde]">Cargando estado…</Text>
            ) : error ? (
              <Text accessibilityRole="alert" className="text-sm text-red-400">{error}</Text>
            ) : incidents.length === 0 ? (
              <Text className="text-sm text-[#dcddde]">No hay incidentes activos.</Text>
            ) : (
              <View className="gap-3">
                {incidents.map((incident) => (
                  <View key={incident.id} className="rounded-xl bg-[#23272a] p-4">
                    <Text className="text-xs font-bold uppercase text-[#99aab5]">{INCIDENT_LABELS[incident.type]}</Text>
                    <Text className="mt-1 text-base font-bold text-white">{incident.title}</Text>
                    <Text className="mt-2 whitespace-pre-wrap text-sm text-[#dcddde]">{incident.description}</Text>
                    <Text className="mt-4 text-xs font-bold uppercase text-[#99aab5]">Servicios afectados</Text>
                    {incident.affected_services.length > 0 ? (
                      <View className="mt-2 flex-row flex-wrap gap-2">
                        {incident.affected_services.map((service) => (
                          <Text key={service} className="rounded bg-white/10 px-2 py-1 text-xs text-white">{service}</Text>
                        ))}
                      </View>
                    ) : <Text className="mt-2 text-sm text-[#99aab5]">Sin servicios especificados.</Text>}
                    <Text className="mt-4 text-xs text-[#99aab5]">Creado: {new Date(incident.created_at).toLocaleString('es-AR')}</Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
