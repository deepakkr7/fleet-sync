import '../data/repositories/auth_repository.dart';
import 'base_view_model.dart';

typedef AuthRepositoryFactory = AuthRepository Function(String address);

class AuthViewModel extends BaseViewModel {
  final AuthRepositoryFactory _create;
  AuthViewModel({AuthRepositoryFactory? create})
    : _create = create ?? AuthRepository.new;
  AuthRepository? _session;
  AuthRepository? _pending;
  AuthRepository? get session => _session;
  bool get authenticated => _session?.authenticated == true;
  bool busy = false;
  String? error;
  void _changed() => update(() {});
  Future<void> login(String address, String email, String password) async {
    if (!active || busy) return;
    update(() {
      busy = true;
      error = null;
    });
    AuthRepository? candidate;
    try {
      candidate = _pending = _create(address.trim());
      await candidate.login(email.trim(), password);
      if (!active) {
        candidate.dispose();
        return;
      }
      _session?.removeListener(_changed);
      _session?.dispose();
      _session = candidate..addListener(_changed);
    } catch (e) {
      candidate?.dispose();
      update(() => error = e.toString());
    } finally {
      _pending = null;
      update(() => busy = false);
    }
  }

  void logout() => _session?.logout();
  @override
  void dispose() {
    _pending?.dispose();
    _session?.removeListener(_changed);
    _session?.dispose();
    super.dispose();
  }
}
