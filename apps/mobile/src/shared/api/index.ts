import {
  createApiClient,
  createAuthService,
  createBannedWordsService,
  createCategoriesService,
  createChannelsService,
  createInvitationsService,
  createMembersService,
  createMfaService,
  createMessagesService,
  createNotificationSettingsService,
  createReadStatesService,
  createReportsService,
  createAuditLogService,
  createOwnershipService,
  createPublicIncidentService,
  createPresenceService,
  createRolesService,
  createServersService,
  createUserService,
  createVoiceService,
} from '@discordia/api';
import type { AuditLogSource, OwnershipTransferSource, ReportSource } from '@discordia/core';
import { API_BASE_URL, API_TIMEOUT_MS } from '@/shared/config/env';
import { mobileAuthStorage } from '@/shared/session/authStorage';
import { sessionExpiry } from '@/shared/session/sessionExpiry';

// Every endpoint is bound here, so any feature can reach any resource without importing another feature.
export const api = createApiClient({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  storage: mobileAuthStorage,
  onSessionExpired: sessionExpiry.notify,
});

export const authService = createAuthService(api);
export const mfaService = createMfaService(api);
export const userService = createUserService(api);
export const serversService = createServersService(api);
export const categoriesService = createCategoriesService(api);
export const channelsService = createChannelsService(api);
export const rolesService = createRolesService(api);
export const membersService = createMembersService(api);
export const bannedWordsService = createBannedWordsService(api);
export const invitationsService = createInvitationsService(api);
export const voiceService = createVoiceService(api);
export const presenceService = createPresenceService(api);
export const readStatesService = createReadStatesService(api);
export const notificationSettingsService = createNotificationSettingsService(api);
export const messagesService = createMessagesService(api);
export const ownershipService = createOwnershipService(api);
export const reportsService = createReportsService(api);
export const auditLogService = createAuditLogService(api);

// What the audit log hook of core needs: the page endpoint of community.
export const auditLogSource: AuditLogSource = auditLogService;

// What the report hooks of core need: the endpoints of community and chat. Creating only needs
// to know it went fine.
export const reportSource: ReportSource = {
  ...reportsService,
  createReport: (serverId, request) => reportsService.createReport(serverId, request).then(() => undefined),
};
export const publicIncidentService = createPublicIncidentService(api);

// What the ownership hooks of core need: the transfer endpoints plus the servers, to tell a deleted
// server apart and to drop the banners of servers the user is no longer in.
export const ownershipSource: OwnershipTransferSource = {
  ...ownershipService,
  getServer: serversService.getServer,
  getServers: () => serversService.getServers(),
};

// The public profile cache belongs to one session: when the server ends it, the cache ends too.
sessionExpiry.subscribe(() => userService.clearPublicProfiles());
