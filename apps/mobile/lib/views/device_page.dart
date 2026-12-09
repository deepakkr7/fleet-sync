import 'package:flutter/material.dart';
import '../models/fleet_models.dart';
import 'package:provider/provider.dart';
import '../view_models/device_view_model.dart';
import '../app/routes.dart';

class DevicePage extends StatefulWidget {
  const DevicePage({super.key});
  @override
  State<DevicePage> createState() => _DevicePageState();
}

class _DevicePageState extends State<DevicePage> {
  DeviceViewModel get model => context.read<DeviceViewModel>();
  final interval = TextEditingController(text: '5');
  Reading? get latest => model.latest;
  List<DeviceCommand> get commands => model.commands;
  String? get error => model.error;
  bool get busy => model.busy;
  bool get truncated => model.truncated;
  Future<void> refresh() => model.refresh();
  Future<void> send(String type) => model.send(type, interval: interval.text);
  @override
  void dispose() {
    interval.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    context.watch<DeviceViewModel>();
    return Scaffold(
      appBar: AppBar(
        title: Text(model.device.name),
        actions: [
          IconButton(
            onPressed: refresh,
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 16),
              child: Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Latest reading',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    latest == null
                        ? 'Awaiting telemetry'
                        : '${latest!.temperature} °C',
                    style: Theme.of(context).textTheme.headlineLarge,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    latest == null
                        ? 'No readings in the last hour.'
                        : '${latest!.battery}% battery · ${latest!.status}',
                  ),
                  if (latest != null)
                    Text(latest!.timestamp.toLocal().toString()),
                  if (truncated)
                    const Text(
                      'History is truncated; the latest reading will appear when live telemetry arrives.',
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
          OutlinedButton.icon(
            onPressed: () {
              final page = AppRoutes.alerts(context, model.device.id);
              Navigator.of(
                context,
              ).push(MaterialPageRoute<void>(builder: (_) => page));
            },
            icon: const Icon(Icons.notifications_outlined),
            label: const Text('Threshold alerts'),
          ),
          Text(
            'Device commands',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 12),
          if (model.isAdmin) ...[
            OutlinedButton.icon(
              onPressed: busy ? null : () => send('ping'),
              icon: const Icon(Icons.network_ping),
              label: const Text('Send ping'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: interval,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Telemetry interval (seconds)',
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: busy ? null : () => send('set_interval'),
              child: Text(busy ? 'Sending…' : 'Set reporting interval'),
            ),
          ] else
            const Text('Viewer access. Only administrators can send commands.'),
          const SizedBox(height: 20),
          const Text(
            'Status refreshes every 5 seconds. Delivery is retried up to 3 times; unacknowledged commands time out.',
          ),
          if (commands.isEmpty)
            const Padding(
              padding: EdgeInsets.all(20),
              child: Text('No commands yet.'),
            ),
          ...commands.map(
            (command) => Card(
              child: ListTile(
                title: Text(command.type),
                subtitle: Text(
                  '${command.status} · ${command.attempts} delivery attempts',
                ),
                trailing: Icon(
                  command.status == 'acked'
                      ? Icons.check_circle_outline
                      : Icons.schedule,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
