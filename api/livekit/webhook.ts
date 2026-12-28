import {
  createWebhookReceiver,
  getAuthHeader,
  readRawBody,
  setSecurityHeaders,
  type VercelReq,
  type VercelRes,
} from '../_shared.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const receiver = createWebhookReceiver();
  if (!receiver) {
    res.status(503).json({ error: 'LiveKit webhook receiver not configured.' });
    return;
  }

  try {
    const body = await readRawBody(req);
    const authHeader = getAuthHeader(req);
    await receiver.receive(body, authHeader);
    res.status(200).json({ received: true });
  } catch {
    res.status(401).json({ error: 'Invalid LiveKit webhook signature.' });
  }
}
