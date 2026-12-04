import * as Crypto from 'expo-crypto';

// A UUID v4 generated in the client: the clientMessageId of a message and the clientReportId of a
// report, so a retry is recognized as the same submission.
// Hermes has no crypto.randomUUID(), so ids come from expo-crypto.
export const newClientId = (): string => Crypto.randomUUID();
