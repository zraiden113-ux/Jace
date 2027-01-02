/** Uma conexão entre duas páginas da mesma sala. */
export interface Link {
  /** Garantido e em ordem. */
  send(message: object): void;
  /** Mais rápido, mas pode se perder ou chegar fora de ordem. */
  sendFast(bytes: Uint8Array): void;
  onMessage: (message: unknown) => void;
  onFast: (bytes: Uint8Array) => void;
  /** Acabou sem que este lado pedisse. */
  onClose: () => void;
  close(): void;
}
export type NetErrorReason = 'code-taken' | 'no-room' | 'offline' | 'unsupported' | 'full' | 'old' | 'kicked' | 'host-left';
export class NetError extends Error {
  constructor(readonly reason: NetErrorReason) { super(reason); }
}
export const NET_TEXT: Record<NetErrorReason, string> = {
  'code-taken': 'Esse código já está em uso. Tente de novo.',
  'no-room': 'Não achei essa sala. Confira o código com quem criou.',
  offline: 'Não consegui conectar. Confira sua internet e tente de novo.',
  unsupported: 'Este navegador não permite jogar em sala. Tente no Chrome, Edge ou Firefox.',
  full: 'A sala está cheia.',
  old: 'Vocês estão em versões diferentes do jogo. Recarregue a página dos dois lados.',
  kicked: 'Você foi removido da sala.',
  'host-left': 'Quem criou a sala saiu, então ela fechou.',
};
