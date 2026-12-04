import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import selfsigned from 'selfsigned';

export function getLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const ifaceList of Object.values(nets)) {
    if (!ifaceList) continue;
    for (const net of ifaceList) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

export async function getOrCreateHttpsCreds(): Promise<{ key: string; cert: string }> {
  const certDir = path.resolve(process.cwd(), 'data', 'certs');
  const keyPath = path.join(certDir, 'key.pem');
  const certPath = path.join(certDir, 'cert.pem');

  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return {
      key: fs.readFileSync(keyPath, 'utf-8'),
      cert: fs.readFileSync(certPath, 'utf-8'),
    };
  }

  fs.mkdirSync(certDir, { recursive: true });
  const lanIps = getLanIps();
  const altNames: Array<{ type: number; value?: string; ip?: string }> = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
  ];
  for (const ip of lanIps) {
    altNames.push({ type: 7, ip });
  }

  const attrs = [{ name: 'commonName', value: 'Fliker QR Local Server' }];
  const pems = await selfsigned.generate(attrs, {
    keySize: 2048,
    days: 365,
    algorithm: 'sha256',
    extensions: [
      {
        name: 'subjectAltName',
        altNames,
      },
    ],
  });

  fs.writeFileSync(keyPath, pems.private, 'utf-8');
  fs.writeFileSync(certPath, pems.cert, 'utf-8');

  return { key: pems.private, cert: pems.cert };
}
