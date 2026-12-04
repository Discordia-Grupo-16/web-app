import { useEffect, useState } from 'react';
import { isCancel } from 'axios';
import { getApiErrorMessage, type CreateIncidentRequest, type Incident, type IncidentType, type PaginationMeta } from '@discordia/api';
import { Pagination } from '@/shared/ui/Pagination';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { incidentService } from '@/shared/api';
import { IncidentCreateModal } from './IncidentCreateModal';

const PAGE_SIZE = 20;
const TYPE_LABELS: Record<IncidentType, string> = {
    degraded: 'Rendimiento degradado', maintenance: 'Mantenimiento', outage: 'Interrupción', info: 'Información',
};
const TYPE_TONES: Record<IncidentType, string> = {
    degraded: 'text-yellow-300', maintenance: 'text-blue-300', outage: 'text-red-400', info: 'text-green-300',
};

const IncidentTable = ({ incidents, onResolve, resolvingId }: { incidents: Incident[]; onResolve: (incident: Incident) => void; resolvingId: string | null }) => (
    <div className="overflow-x-auto rounded-xl bg-discord-card">
        <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-discord-muted">
                <tr>
                    <th className="px-4 py-3">Título</th>
                    <th className="px-4 py-3">Descripción</th>
                    <th className="px-4 py-3">Servicios afectados</th>
                    <th className="px-4 py-3">Fecha de creación</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Acciones</th>
                </tr>
            </thead>
            <tbody className="text-white">
                {incidents.map((incident) => (
                    <tr key={incident.id} className="border-t border-white/5 align-top">
                        <td className="px-4 py-3">
                            <p className="font-semibold">{incident.title}</p>
                            <span className={`mt-1 inline-block text-xs ${TYPE_TONES[incident.type]}`}>{TYPE_LABELS[incident.type]}</span>
                        </td>
                        <td className="max-w-sm whitespace-pre-wrap px-4 py-3 text-discord-muted">{incident.description}</td>
                        <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                                {incident.affected_services.map((service) => <span key={service} className="rounded bg-white/5 px-2 py-1 text-xs text-discord-muted">{service}</span>)}
                            </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-discord-muted">{new Date(incident.created_at).toLocaleString('es-AR')}</td>
                        <td className="px-4 py-3">
                            <span className={`rounded-full px-2 py-0.5 text-xs ${incident.resolved ? 'bg-white/10 text-discord-muted' : 'bg-green-500/10 text-green-300'}`}>
                                {incident.resolved ? 'Resuelto' : 'Abierto'}
                            </span>
                        </td>
                        <td className="px-4 py-3">
                            {incident.resolved ? <span className="text-discord-muted">—</span> : <button type="button" disabled={resolvingId !== null} onClick={() => onResolve(incident)}
                                className="whitespace-nowrap rounded-lg bg-blurple px-3 py-1.5 text-xs font-semibold text-white hover:bg-blurple-dark disabled:opacity-40">
                                {resolvingId === incident.id ? 'Resolviendo…' : 'Marcar resuelto'}
                            </button>}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

export const IncidentsPage = () => {
    const [offset, setOffset] = useState(0);
    const [reloads, setReloads] = useState(0);
    const [outcome, setOutcome] = useState<{ key: string; incidents: Incident[]; meta: PaginationMeta | null; error: unknown } | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [incidentToResolve, setIncidentToResolve] = useState<Incident | null>(null);
    const [resolvingId, setResolvingId] = useState<string | null>(null);
    const [resolveError, setResolveError] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<string | null>(null);

    const key = JSON.stringify([offset, reloads]);
    useEffect(() => {
        const controller = new AbortController();
        incidentService.listIncidents({ limit: PAGE_SIZE, offset }, controller.signal)
            .then(({ data, meta }) => {
                setOutcome({ key, incidents: data, meta, error: null });
                if (data.length === 0 && offset > 0) setOffset((current) => current === offset ? Math.max(0, offset - PAGE_SIZE) : current);
            })
            .catch((error: unknown) => {
                if (!isCancel(error)) setOutcome({ key, incidents: [], meta: null, error });
            });
        return () => controller.abort();
    }, [key, offset]);

    const current = outcome?.key === key ? outcome : null;
    const reload = () => setReloads((value) => value + 1);
    const createIncident = async (input: CreateIncidentRequest) => {
        setSubmitting(true); setFormError(null); setFeedback(null);
        try {
            await incidentService.createIncident(input);
            setShowForm(false); setOffset(0); setFeedback('Incidente creado correctamente.'); reload();
        } catch (error) {
            setFormError(getApiErrorMessage(error, 'No se pudo crear el incidente.'));
        } finally { setSubmitting(false); }
    };
    const resolveIncident = async () => {
        if (!incidentToResolve) return;
        const incident = incidentToResolve;
        setResolvingId(incident.id); setFeedback(null);
        setResolveError(null);
        try {
            await incidentService.resolveIncident(incident.id);
            setIncidentToResolve(null); setFeedback('Incidente marcado como resuelto.'); reload();
        } catch (error) {
            setResolveError(getApiErrorMessage(error, 'No se pudo resolver el incidente.'));
        } finally { setResolvingId(null); }
    };

    return <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-black text-white font-display">Incidentes</h1>
            <button type="button" onClick={() => { setShowForm((value) => !value); setFormError(null); }}
                className="rounded-lg bg-blurple px-4 py-2 text-sm font-semibold text-white hover:bg-blurple-dark">
                {showForm ? 'Cancelar' : 'Crear incidente'}
            </button>
        </div>
        {showForm && <IncidentCreateModal onCreate={createIncident} onClose={() => setShowForm(false)} submitting={submitting} error={formError} />}
        {feedback && <p role="status" className="mt-5 text-sm font-semibold text-green-400">{feedback}</p>}
        <div className="mt-6">
            {!current ? <p className="text-sm text-discord-muted">Cargando incidentes…</p> : current.error ? <div role="alert" className="space-y-3">
                <p className="text-sm text-red-400">{getApiErrorMessage(current.error, 'No se pudieron cargar los incidentes.')}</p>
                <button type="button" onClick={reload} className="rounded-lg bg-blurple px-3 py-2 text-sm font-semibold text-white hover:bg-blurple-dark">Reintentar</button>
            </div> : current.incidents.length === 0 ? <p className="text-sm text-discord-muted">Todavía no hay incidentes.</p> : <IncidentTable incidents={current.incidents} onResolve={(incident) => { setIncidentToResolve(incident); setResolveError(null); }} resolvingId={resolvingId} />}
        </div>
        {current?.meta && <Pagination total={current.meta.total} limit={PAGE_SIZE} offset={offset} onPageChange={setOffset} />}
        <ConfirmDialog
            open={incidentToResolve !== null}
            title="Resolver incidente"
            description={incidentToResolve ? `El incidente '${incidentToResolve.title}' se marcará como resuelto y no será visible para los usuarios de la app.` : ''}
            confirmLabel="Marcar como resuelto"
            tone="default"
            isSubmitting={resolvingId !== null}
            error={resolveError}
            onConfirm={resolveIncident}
            onCancel={() => { setIncidentToResolve(null); setResolveError(null); }}
        />
    </div>;
};
