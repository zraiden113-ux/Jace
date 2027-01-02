/**
 * A parte do JACE que roda no servidor do VeyVox: abre a sala e diz quem manda nela. A corrida é calculada nas páginas
 * dos jogadores e passa pelo canal de tempo real. Nada aqui usa rede, relógio de página ou Node.
 */
const MAX_PLAYERS = 8;
/** Cada página dá sinal a cada 4 s. Um navegador pode segurar uma página escondida por mais tempo. */
const SILENCE = 90_000;
/** Silêncio mínimo para aceitar o aviso de que a pessoa caiu. */
const DOUBT = 7_000;
const OPENING = 60_000;

export function createGamePlugin(host, now = Date.now) {
  const rooms = new Map();
  const find = (roomId, channelId) => {
    const room = rooms.get(roomId);
    if (!room || room.channelId !== channelId) throw new Error('game_room_not_found');
    return room;
  };
  const nameOf = (channelId, userId) => {
    const space = host.getChannelSpaceId(channelId), p = space ? host.getProfiles(space, [userId])[userId] : null;
    return p ? p.nickname ?? p.displayName ?? p.username : null;
  };
  const changed = (room) => host.notifyChannel(room.channelId, room.id, true);
  const view = (room) => ({ hostId: room.hostId, phase: room.phase });
  function drop(room, userId) {
    if (!room.seen.delete(userId)) return;
    const next = room.seen.keys().next().value;
    if (next === undefined) rooms.delete(room.id);
    else if (room.hostId === userId) { room.hostId = next; room.hostName = nameOf(room.channelId, next); room.phase = 'lobby'; }
    changed(room);
  }

  return {
    createRoom(channelId, userId) {
      const room = { id: crypto.randomUUID(), channelId, hostId: userId, hostName: nameOf(channelId, userId), phase: 'lobby', seen: new Map([[userId, now() + OPENING]]) };
      // No futuro, de propósito: quem abriu ainda está carregando a página, e ninguém pode dizer que caiu.
      rooms.set(room.id, room);
      return { roomId: room.id, result: view(room) };
    },
    getState(roomId, channelId, userId) {
      const room = find(roomId, channelId), fresh = !room.seen.has(userId);
      room.seen.set(userId, now());
      if (fresh) changed(room);
      return view(room);
    },
    handleCommand(roomId, channelId, userId, body) {
      const room = find(roomId, channelId);
      if (body?.type === 'leave') drop(room, userId);
      else if (body?.type === 'lost') { if (now() - (room.seen.get(room.hostId) ?? 0) > DOUBT) drop(room, room.hostId); }
      else if (body?.type === 'phase' && userId === room.hostId && (body.phase === 'lobby' || body.phase === 'playing')) { if (room.phase !== body.phase) { room.phase = body.phase; changed(room); } }
      else throw new Error('invalid_body');
      return view(room);
    },
    listRooms(channelId) {
      return [...rooms.values()].filter((r) => r.channelId === channelId).map((r) => ({
        roomId: r.id, gameId: host.gameId, version: host.version, phase: r.phase, playerCount: Math.min(MAX_PLAYERS, r.seen.size), maxPlayers: MAX_PLAYERS, hostId: r.hostId, hostName: r.hostName,
      }));
    },
    hasActiveRooms: () => rooms.size > 0,
    tick() {
      for (const room of [...rooms.values()]) for (const [id, at] of [...room.seen]) if (now() - at > SILENCE || !host.isUserInVoice(room.channelId, id)) drop(room, id);
    },
    dispose() { rooms.clear(); },
  };
}
