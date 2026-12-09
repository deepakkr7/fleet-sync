import 'package:flutter/material.dart';
import '../models/fleet_models.dart';
import 'package:provider/provider.dart';
import '../data/repositories/fleet_repository.dart';
import '../data/repositories/provisioning_repository.dart';
import '../data/services/ble_provisioner.dart';
import '../view_models/device_view_model.dart';
import '../view_models/provision_view_model.dart';
import '../views/device_page.dart';
import '../views/provision_page.dart';
import '../data/repositories/alerts_repository.dart';
import '../view_models/alerts_view_model.dart';
import '../views/alerts_page.dart';

/// Route-scoped providers own and dispose their view models.
abstract final class AppRoutes {
  static Widget alerts(BuildContext context, String deviceId) {
    final auth = context.read<FleetRepository>().auth;
    return ChangeNotifierProvider(
      create: (_) => AlertsViewModel(AlertsRepository(auth), deviceId)..start(),
      child: const AlertsPage(),
    );
  }

  static Widget device(BuildContext context, Device device) {
    final repository = context.read<FleetRepository>();
    return ChangeNotifierProvider(
      create: (_) =>
          DeviceViewModel(repository, device, repository.events)..start(),
      child: const DevicePage(),
    );
  }

  static Widget provision(BuildContext context) {
    final repository = context.read<FleetRepository>();
    return ChangeNotifierProvider(
      create: (_) => ProvisionViewModel(
        repository,
        BleProvisioningRepository(BleProvisioner()),
      ),
      child: const ProvisionPage(),
    );
  }
}
