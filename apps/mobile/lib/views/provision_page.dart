import 'dart:convert';
import '../models/fleet_models.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/nearby_device.dart';
import '../view_models/provision_view_model.dart';

class ProvisionPage extends StatefulWidget {
  const ProvisionPage({super.key});
  @override
  State<ProvisionPage> createState() => _ProvisionPageState();
}

class _ProvisionPageState extends State<ProvisionPage> {
  late final ProvisionViewModel _observed;
  @override
  void initState() {
    super.initState();
    _observed = context.read<ProvisionViewModel>()
      ..addListener(_clearAcceptedSecrets);
  }

  void _clearAcceptedSecrets() {
    if (_observed.settingsAccepted) {
      password.clear();
      setupKey.clear();
    }
  }

  ProvisionViewModel get model => context.read<ProvisionViewModel>();
  final form = GlobalKey<FormState>();
  final name = TextEditingController(),
      ssid = TextEditingController(),
      password = TextEditingController(),
      setupKey = TextEditingController();
  Map<String, NearbyDevice> get devices => model.devices;
  DeviceRegistration? get registered => model.registered;
  String? get selected => model.selected;
  String? get error => model.error;
  String get status => model.status;
  bool get busy => model.busy;
  bool get scanning => model.scanning;
  bool get allowLeave => model.allowLeave;
  Future<void> startScan() => model.startScan();
  Future<void> provision() async {
    if (!form.currentState!.validate()) return;
    final current = model;
    await current.provision(
      name: name.text,
      ssid: ssid.text,
      password: password.text,
      setupKey: setupKey.text,
    );
    if (mounted && current.settingsAccepted) {
      password.clear();
      setupKey.clear();
    }
  }

  @override
  void dispose() {
    _observed.removeListener(_clearAcceptedSecrets);
    name.dispose();
    ssid.dispose();
    password.dispose();
    setupKey.dispose();
    super.dispose();
  }

  Future<void> leave() async {
    if (busy) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Leave setup?'),
        content: const Text(
          'Save the registered device ID and token before leaving. The token cannot be retrieved later. Delete unused registrations from the dashboard.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep setting up'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Leave'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      model.confirmLeave();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) Navigator.pop(context);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    context.watch<ProvisionViewModel>();
    return PopScope(
      canPop: allowLeave || (!busy && registered == null),
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop && !busy) leave();
      },
      child: Scaffold(
        appBar: AppBar(title: const Text('Add a device')),
        body: Form(
          key: form,
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const Text(
                'Put the device into setup mode. Have its printed setup key and Wi-Fi credentials ready.',
              ),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: busy || scanning ? null : startScan,
                icon: const Icon(Icons.bluetooth_searching),
                label: Text(scanning ? 'Scanning…' : 'Scan nearby devices'),
              ),
              ...devices.values.map(
                (device) => ListTile(
                  leading: Icon(
                    selected == device.id
                        ? Icons.radio_button_checked
                        : Icons.radio_button_off,
                  ),
                  title: Text(
                    device.name.isEmpty ? 'FleetSync device' : device.name,
                  ),
                  subtitle: Text('${device.id} · ${device.rssi} dBm'),
                  onTap: busy ? null : () => model.select(device.id),
                ),
              ),
              if (!scanning && devices.isEmpty)
                const Text(
                  'No devices found yet. Check permissions and setup mode.',
                ),
              const SizedBox(height: 20),
              TextFormField(
                controller: name,
                enabled: !busy && registered == null,
                maxLength: 100,
                decoration: const InputDecoration(labelText: 'Device name'),
                validator: (v) =>
                    (v ?? '').trim().isEmpty ? 'Enter a name' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: ssid,
                enabled: !busy,
                decoration: const InputDecoration(
                  labelText: 'Wi-Fi name (SSID)',
                ),
                validator: (v) =>
                    (v ?? '').isEmpty || utf8.encode(v!).length > 32
                    ? 'Use an SSID of 1–32 bytes'
                    : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: password,
                enabled: !busy,
                obscureText: true,
                enableSuggestions: false,
                autocorrect: false,
                maxLength: 63,
                decoration: const InputDecoration(labelText: 'Wi-Fi password'),
                validator: (v) => (v ?? '').length < 8
                    ? 'Use a WPA2/WPA3 password of 8–63 characters'
                    : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: setupKey,
                enabled: !busy,
                obscureText: true,
                enableSuggestions: false,
                autocorrect: false,
                decoration: const InputDecoration(
                  labelText: 'Printed setup key',
                ),
                validator: (v) =>
                    RegExp(r'^[a-fA-F0-9]{64}$').hasMatch((v ?? '').trim())
                    ? null
                    : 'Enter the 64-character setup key',
              ),
              const SizedBox(height: 20),
              if (error != null)
                Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              Text(status),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: busy || selected == null || allowLeave
                    ? null
                    : provision,
                child: Text(
                  busy
                      ? 'Setting up…'
                      : registered == null
                      ? 'Connect and provision'
                      : 'Retry provisioning',
                ),
              ),
              if (registered != null)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Recovery credentials — save before leaving',
                        ),
                        SelectableText('Device: ${registered!.id}'),
                        SelectableText('Token: ${registered!.token}'),
                      ],
                    ),
                  ),
                ),
              if (allowLeave)
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Done'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
