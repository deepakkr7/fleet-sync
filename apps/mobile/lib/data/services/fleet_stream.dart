import 'dart:async';
import 'dart:convert';
import 'dart:io';

class FleetStream {
  final Uri base;
  final String token;
  final void Function() onUnauthorized;
  final void Function(Map<String, dynamic>) onEvent;
  final void Function(String) onState;
  WebSocket? _socket;
  Timer? _retry;
  Timer? _deadline;
  bool _closed = false;
  int _attempt = 0;
  FleetStream(
    this.base,
    this.token,
    this.onEvent,
    this.onState,
    this.onUnauthorized,
  );
  Future<void> connect() async {
    if (_closed) return;
    onState('Connecting');
    try {
      final socket = await WebSocket.connect(
        base
            .replace(
              scheme: base.scheme == 'https' ? 'wss' : 'ws',
              path: '/stream',
            )
            .toString(),
      ).timeout(const Duration(seconds: 10));
      if (_closed) {
        await socket.close();
        return;
      }
      _socket = socket;
      socket.pingInterval = const Duration(seconds: 20);
      _deadline = Timer(const Duration(seconds: 7), () => socket.close());
      socket.listen(
        (raw) {
          try {
            final data = jsonDecode(raw as String) as Map<String, dynamic>;
            if (data['type'] == 'ready') {
              _attempt = 0;
              _deadline?.cancel();
              onState('Connected');
            } else {
              onEvent(data);
            }
          } catch (_) {
            /* Ignore malformed frames; never log credentials. */
          }
        },
        onError: (Object _) {
          socket.close();
        },
        onDone: () {
          _deadline?.cancel();
          if (!_closed && socket.closeCode == 4401) {
            onUnauthorized();
            return;
          }
          _schedule();
        },
      );
      socket.add(jsonEncode({'type': 'auth', 'token': token}));
    } catch (_) {
      _schedule();
    }
  }

  void _schedule() {
    if (_closed) return;
    onState('Reconnecting');
    _retry?.cancel();
    _retry = Timer(Duration(seconds: 1 << (_attempt++).clamp(0, 5)), connect);
  }

  void close() {
    _closed = true;
    _retry?.cancel();
    _deadline?.cancel();
    _socket?.close();
  }
}
