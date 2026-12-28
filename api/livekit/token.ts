import { z } from 'zod';
import {
  createLiveKitRoomToken,
  getLiveKitConfigStatus,
  parseJsonBody,
  setSecurityHeaders,
  verifyFirebaseIdTokenHeader,
  type VercelReq,
  type VercelRes,
} from '../_shared.js';

const TokenRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  classroomId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  displayName: z.string().min(1).max(120).optional(),
  role: z.enum(['teacher', 'moderator', 'student', 'institution_admin', 'super_admin']).optional(),
  mode: z.enum(['lecture', 'discussion', 'qa', 'break']).optional(),
  canPublish: z.boolean().optional(),
});

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const caller = await verifyFirebaseIdTokenHeader(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required. Please sign in to join a live classroom.' });
    return;
  }

  const rawBody = await parseJsonBody(req);
  const parsed = TokenRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid classroom join payload.' });
    return;
  }

  const lkStatus = getLiveKitConfigStatus();
  if (!lkStatus.configured) {
    res.status(503).json({
      code: 'LIVEKIT_NOT_CONFIGURED',
      error: 'LiveKit server credentials are not configured yet.',
      missingEnvVars: lkStatus.missingEnvVars,
    });
    return;
  }

  const { sessionId, displayName, role, mode, canPublish } = parsed.data;
  const isHost = role === 'teacher' || role === 'super_admin';
  const effectiveCanPublish = isHost ? true : mode === 'break' ? false : Boolean(canPublish);

  try {
    const issued = await createLiveKitRoomToken({
      roomName: `lectiva_${sessionId}`,
      participantIdentity: caller.uid,
      participantName: displayName || caller.name,
      canPublish: effectiveCanPublish,
      canPublishData: true,
      roomAdmin: isHost,
      roomRecord: isHost,
      metadata: {
        role: role ?? 'student',
        uid: caller.uid,
      },
    });
    res.status(200).json(issued);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to generate LiveKit token.',
    });
  }
}
