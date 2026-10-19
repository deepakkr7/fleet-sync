export function connectStream(url: string, getToken: () => Promise<string>, options?: {
  onEvent?: (event: any) => void;
  onState?: (state: string) => void;
  WebSocketImpl?: typeof WebSocket;
  retryDelay?: (attempt: number) => number;
}): { close(): void };
