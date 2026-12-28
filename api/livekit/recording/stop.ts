import { z } from 'zod';
import {
  createEgressClient,
  parseJsonBody,
  setSecurityHeaders,
  verifyFirebaseIdTokenHeader,
  type VercelReq,
  type VercelRes,
} from '../../_shared.js';

const StopRecordingSchema = z.object({
  sessionId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  courseId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  egressId: z.string().min(1).max(200),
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
  const parsed = StopRecordingSchema.safeParse(rawBody);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid stop recording request.' });
    return;
  }

  const egress = createEgressClient();
  if (!egress) {
    res.status(503).json({ error: 'LiveKit Egress not configured.' });
    return;
  }

  try {
    await egress.stopEgress(parsed.data.egressId);
    res.status(200).json({ status: 'processing', egressId: parsed.data.egressId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to stop recording.' });
  }
}
