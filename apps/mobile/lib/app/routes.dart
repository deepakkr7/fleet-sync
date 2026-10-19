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

/// Route-scoped providers own and dispose their view models.
abstract final class AppRoutes {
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
