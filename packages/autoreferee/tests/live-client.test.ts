import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveBanchoIrcClient } from '../src/irc/live-client.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Local stand-in for irc.ppy.sh: answers the login and records every line. */
async function bancho(login: '001' | '464' = '001') {
  const lines: string[] = [];
  const sockets: net.Socket[] = [];
  const server = net.createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      for (const line of String(chunk).split('\r\n').filter(Boolean)) {
        lines.push(line);
        if (line.startsWith('USER ')) socket.write(`:cho.ppy.sh ${login} ref :hello\r\n`);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  const client = new LiveBanchoIrcClient({ username: 'ref', password: 'pw', host: '127.0.0.1', port });
  close = async () => {
    await client.disconnect();
    for (const socket of sockets) socket.destroy();
    server.close();
  };
  return {
    client, lines, sockets,
    say: (from: string, to: string, text: string) => sockets.at(-1)!.write(`:${from}!cho@ppy.sh PRIVMSG ${to} :${text}\r\n`),
    sent: () => lines.filter((line) => line.startsWith('PRIVMSG')),
  };
}

let close: () => Promise<void>;
afterEach(() => close());

describe('LiveBanchoIrcClient', () => {
  it('is connected only once the login is accepted', async () => {
    const { client } = await bancho();
    await client.connect();
    expect(client.connected).toBe(true);
  });

  it('refuses a wrong password and does not keep trying', async () => {
    const { client, sockets } = await bancho('464');
    await expect(client.connect()).rejects.toThrow('bancho_auth_failed');
    await wait(1_200);
    expect(sockets).toHaveLength(1);
  });

  it('keeps within the limit of messages and never splits one in two commands', async () => {
    const { client, sent } = await bancho();
    await client.connect();
    for (let i = 0; i < 12; i++) await client.sendMessage('#mp_1', `m${i}\r\nQUIT`);
    await wait(200);
    expect(sent()).toHaveLength(9);
    expect(sent()[0]).toBe('PRIVMSG #mp_1 :m0 QUIT');
  });

  it('invites by id or by name as Bancho expects', async () => {
    const { client, sent } = await bancho();
    await client.connect();
    await client.invitePlayer('#mp_1', '123');
    await client.invitePlayer('#mp_1', 'Red Cap');
    await wait(100);
    expect(sent()).toEqual(['PRIVMSG #mp_1 :!mp invite #123', 'PRIVMSG #mp_1 :!mp invite Red_Cap']);
  });

  it('only believes BanchoBot about the lobby', async () => {
    const { client, say } = await bancho();
    const left: string[] = [];
    let finished = 0;
    client.onPlayerLeft((event) => { left.push(event.osuId); });
    client.onMatchFinished(() => { finished += 1; });
    await client.connect();
    const created = client.createMultiLobby('T');
    say('Player', 'ref', 'look at https://osu.ppy.sh/mp/666');
    say('Player', '#mp_1', 'Rival left the game.');
    say('Player', '#mp_1', 'The match has finished!');
    say('BanchoBot', 'ref', 'Created the tournament match https://osu.ppy.sh/mp/77 T');
    expect(await created).toMatchObject({ mpId: '77' });
    expect(left).toEqual([]);
    expect(finished).toBe(0);
    say('BanchoBot', '#mp_1', 'Rival left the game.');
    await wait(100);
    expect(left).toEqual(['Rival']);
  });

  it('holds the messages of a dropped connection and sends them when it is back', async () => {
    const { client, sockets, lines } = await bancho();
    await client.connect();
    await client.joinChannel('#mp_1');
    sockets[0]!.destroy();
    await wait(100);
    expect(client.connected).toBe(false);
    await client.sendMessage('#mp_1', 'still here');
    await wait(1_500);
    expect(client.connected).toBe(true);
    expect(lines.slice(-2)).toEqual(['JOIN #mp_1', 'PRIVMSG #mp_1 :still here']);
  });
});
