import 'package:flutter/material.dart';
import '../models/fleet_models.dart';
import 'package:provider/provider.dart';
import '../app/routes.dart';
import '../view_models/auth_view_model.dart';
import '../view_models/fleet_view_model.dart';

class FleetPage extends StatefulWidget {
  const FleetPage({super.key});
  @override
  State<FleetPage> createState() => _FleetPageState();
}

class _FleetPageState extends State<FleetPage> {
  FleetViewModel get model => context.read<FleetViewModel>();
  List<Device> get devices => model.devices;
  String get state => model.state;
  String? get error => model.error;
  bool get loading => model.loading;
  Future<void> refresh() => model.refresh();
  @override
  Widget build(BuildContext context) {
    context.watch<FleetViewModel>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('FleetSync'),
        actions: [
          IconButton(
            onPressed: refresh,
            tooltip: 'Refresh fleet',
            icon: const Icon(Icons.refresh),
          ),
          IconButton(
            onPressed: context.read<AuthViewModel>().logout,
            tooltip: 'Sign out',
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      floatingActionButton: model.isAdmin
          ? FloatingActionButton.extended(
              onPressed: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => AppRoutes.provision(context),
                  ),
                );
                if (mounted) refresh();
              },
              icon: const Icon(Icons.bluetooth_searching),
              label: const Text('Add device'),
            )
          : null,
      body: RefreshIndicator(
        onRefresh: refresh,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(
              'Your connected fleet',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            Text(
              '$state · ${devices.where((d) => d.status == 'online').length} online / ${devices.length} devices',
            ),
            const SizedBox(height: 20),
            if (loading) const LinearProgressIndicator(),
            if (error != null)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(error!),
                ),
              ),
            if (!loading && devices.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  'No devices yet. Administrators can add a device over Bluetooth.',
                ),
              ),
            ...devices.map(
              (device) => Card(
                child: ListTile(
                  contentPadding: const EdgeInsets.all(16),
                  leading: Icon(
                    Icons.sensors,
                    color: device.status == 'online'
                        ? Colors.teal
                        : Colors.grey,
                  ),
                  title: Text(device.name),
                  subtitle: Text(
                    '${device.status} · ${device.lastSeen?.toLocal().toString() ?? 'Never connected'}',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => AppRoutes.device(context, device),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 80),
          ],
        ),
      ),
    );
  }
}
