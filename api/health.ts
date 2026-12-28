import { setSecurityHeaders, type VercelReq, type VercelRes } from './_shared.js';

export default function handler(req: VercelReq, res: VercelRes): void {
  setSecurityHeaders(res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  res.status(200).json({
    ok: true,
    service: 'lectiva-api',
    timestamp: new Date().toISOString(),
  });
}
