import { createServer, type Server } from 'node:http';
import type { IrcSessionStats } from '@osutourney/contracts/bancho-irc';

export type BanchoHealthSnapshot = {
  ok: true;
  role: string;
  workerId: string;
  fake: boolean;
  liveLobbies: number;
  sessions: IrcSessionStats[];
  osuFetcher: boolean;
};

export function startBanchoHealthServer(input: {
  port: number;
  getSnapshot: () => BanchoHealthSnapshot;
}): Server {
  const server = createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/health' || req.url?.startsWith('/health?'))) {
      const body = JSON.stringify(input.getSnapshot());
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
      });
      res.end(body);
      return;
    }
    res.writeHead(404).end();
  });
  server.listen(input.port);
  return server;
}
