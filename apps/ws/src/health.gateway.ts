import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { wsPingSchema } from '@osutourney/contracts';
import { loadWsEnv } from '@osutourney/config';

/**
 * Shares the Socket.IO server with DomainGateway (CORS / allowRequest live there).
 */
@WebSocketGateway()
export class HealthGateway {
  private readonly env = loadWsEnv();

  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('ping')
  handlePing(
    @MessageBody() body: unknown,
    @ConnectedSocket() client: Socket,
  ) {
    const parsed = wsPingSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'invalid_payload' };
    }

    const payload = {
      ok: true,
      echo: parsed.data.message,
      region: this.env.REGION,
      socketId: client.id,
    };
    client.emit('pong', payload);
    return payload;
  }
}
