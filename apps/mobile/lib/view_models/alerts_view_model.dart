import 'dart:async';
import '../data/repositories/alerts_repository.dart';
import '../models/alert_models.dart';
import 'base_view_model.dart';

class AlertsViewModel extends BaseViewModel {
  final AlertsRepository repository;
  final String deviceId;
  AlertsViewModel(this.repository, this.deviceId);
  AlertSnapshot? snapshot;
  String? error;
  bool loading = false, saving = false;
  bool get isAdmin => repository.isAdmin;
  Timer? _timer;
  int _revision = 0;
  void start() {
    if (!active || _timer != null) return;
    refresh();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => refresh());
  }

  Future<void> refresh() async {
    if (!active || loading || saving || !repository.authenticated) return;
    final revision = _revision;
    update(() => loading = true);
    try {
      final result = await repository.load(deviceId);
      if (revision == _revision) {
        update(() {
          snapshot = result;
          error = null;
        });
      }
    } catch (e) {
      if (revision == _revision) update(() => error = e.toString());
    } finally {
      update(() => loading = false);
    }
  }

  Future<bool> save(String metric, String text, bool enabled) async {
    if (!active || saving || !isAdmin) return false;
    final threshold = double.tryParse(text);
    final minimum = metric == 'battery' ? 0 : -100;
    final maximum = metric == 'battery' ? 100 : 200;
    if (!['battery', 'temperature'].contains(metric) ||
        threshold == null ||
        !threshold.isFinite ||
        threshold < minimum ||
        threshold > maximum) {
      update(
        () =>
            error = 'Choose a $metric threshold between $minimum and $maximum.',
      );
      return false;
    }
    _revision++;
    update(() {
      saving = true;
      error = null;
    });
    try {
      await repository.configure(deviceId, metric, threshold, enabled);
      final result = await repository.load(deviceId);
      update(() => snapshot = result);
      return true;
    } catch (e) {
      update(
        () => error =
            '$e Retry saving the same settings if delivery is uncertain.',
      );
      return false;
    } finally {
      update(() => saving = false);
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}
