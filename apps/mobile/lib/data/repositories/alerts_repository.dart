import '../../models/alert_models.dart';
import 'auth_repository.dart';

class AlertsRepository {
  final AuthRepository auth;
  AlertsRepository(this.auth);
  bool get isAdmin => auth.role == 'admin';
  bool get authenticated => auth.authenticated;
  Future<AlertSnapshot> load(String device) async => AlertSnapshot.fromJson(
    await auth.call('/devices/$device/alerts') as Map<String, dynamic>,
  );
  Future<void> configure(
    String device,
    String metric,
    double threshold,
    bool enabled,
  ) async {
    await auth.call(
      '/devices/$device/alerts/rules/$metric',
      method: 'PUT',
      body: {'threshold': threshold, 'enabled': enabled},
    );
  }
}
