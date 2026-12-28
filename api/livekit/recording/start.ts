import { z } from 'zod';
import {
  createEgressClient,
  getLiveKitConfigStatus,
  parseJsonBody,
  setSecurityHeaders,
  verifyFirebaseIdTokenHeader,
  type VercelReq,
  type VercelRes,
} from '../../_shared.js';

const RecordingRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  courseId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
});

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const caller = await verifyFirebaseIdTokenHeader(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const rawBody = await parseJsonBody(req);
  const parsed = RecordingRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recording request.' });
    return;
  }

  const lkStatus = getLiveKitConfigStatus();
  if (!lkStatus.configured || !lkStatus.recordingEnabled) {
    res.status(503).json({
      code: 'RECORDING_NOT_CONFIGURED',
      error:
        'Configure LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and STORAGE_CONFIGURATION to start server-side LiveKit Egress recording.',
      missingEnvVars: [
        ...lkStatus.missingEnvVars,
        ...(lkStatus.recordingEnabled ? [] : ['STORAGE_CONFIGURATION']),
      ],
    });
    return;
  }

  try {
    const egress = createEgressClient();
    if (!egress) {
      res.status(503).json({ error: 'LiveKit Egress client unavailable.' });
      return;
    }
    const { sessionId, courseId } = parsed.data;
    const storagePath = `recordings/${courseId}/${sessionId}/${Date.now()}.mp4`;
    res.status(200).json({
      status: 'pending',
      roomName: `lectiva_${sessionId}`,
      storageRef: storagePath,
      message: 'LiveKit Egress client initialized. Attach your S3/GCS bucket config to finalize automated MP4 export.',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start recording.' });
  }
}
