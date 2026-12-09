import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/alert_models.dart';
import '../view_models/alerts_view_model.dart';

class AlertsPage extends StatelessWidget {
  const AlertsPage({super.key});
  @override
  Widget build(BuildContext context) {
    final model = context.watch<AlertsViewModel>();
    final snapshot = model.snapshot;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Threshold alerts'),
        actions: [
          IconButton(
            onPressed: model.loading || model.saving ? null : model.refresh,
            tooltip: 'Refresh alerts',
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Text(
            'Alerts refresh every 5 seconds. Threshold changes apply to the next newer reading. Equality counts as recovered.',
          ),
          if (model.error != null)
            Text(
              model.error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          if (snapshot == null && model.loading)
            const LinearProgressIndicator(),
          if (snapshot != null) ...[
            for (final metric in ['battery', 'temperature'])
              Builder(
                builder: (context) {
                  final matches = snapshot.rules.where(
                    (rule) => rule.metric == metric,
                  );
                  final rule = matches.isEmpty ? null : matches.first;
                  return Card(
                    child: ListTile(
                      title: Text(
                        metric == 'battery'
                            ? 'Low battery (%)'
                            : 'High temperature (°C)',
                      ),
                      subtitle: Text(
                        rule == null
                            ? 'Not configured'
                            : '${rule.enabled ? 'Enabled' : 'Disabled'} · ${metric == 'battery' ? 'below' : 'above'} ${rule.threshold}',
                      ),
                      trailing: model.isAdmin
                          ? TextButton(
                              onPressed: model.saving
                                  ? null
                                  : () => showDialog<void>(
                                      context: context,
                                      builder: (_) =>
                                          ChangeNotifierProvider.value(
                                            value: model,
                                            child: _RuleDialog(
                                              metric: metric,
                                              rule: rule,
                                            ),
                                          ),
                                    ),
                              child: const Text('Configure'),
                            )
                          : null,
                    ),
                  );
                },
              ),
            if (!model.isAdmin)
              const Text(
                'Viewer access. Only administrators can configure thresholds.',
              ),
            const SizedBox(height: 20),
            Text(
              'Active alerts',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const Text(
              'Active until a newer reading recovers or the rule changes. Going offline does not resolve alerts.',
            ),
            if (snapshot.active.isEmpty) const Text('No active alerts.'),
            ...snapshot.active.map((alert) => _AlertCard(alert: alert)),
            const SizedBox(height: 20),
            Text(
              'Alert history',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            if (snapshot.history.isEmpty) const Text('No resolved alerts yet.'),
            if (snapshot.truncated)
              const Text('Showing the latest 100 resolved alerts.'),
            ...snapshot.history.map((alert) => _AlertCard(alert: alert)),
          ],
        ],
      ),
    );
  }
}

class _AlertCard extends StatelessWidget {
  final ThresholdAlert alert;
  const _AlertCard({required this.alert});
  @override
  Widget build(BuildContext context) => Card(
    child: ListTile(
      leading: Icon(
        alert.resolvedAt == null
            ? Icons.warning_amber
            : Icons.check_circle_outline,
      ),
      title: Text(
        '${alert.metric == 'battery' ? 'Low battery' : 'High temperature'} · ${alert.value}${alert.metric == 'battery' ? '%' : ' °C'}',
      ),
      subtitle: Text(
        'Threshold: ${alert.threshold}\nTriggered: ${alert.triggeredAt.toLocal()}${alert.resolvedAt == null ? '\nActive' : '\n${alert.resolution == 'recovered' ? 'Recovered' : 'Configuration changed'}: ${alert.resolvedAt!.toLocal()}'}',
      ),
    ),
  );
}

class _RuleDialog extends StatefulWidget {
  final String metric;
  final AlertRule? rule;
  const _RuleDialog({required this.metric, this.rule});
  @override
  State<_RuleDialog> createState() => _RuleDialogState();
}

class _RuleDialogState extends State<_RuleDialog> {
  late final threshold = TextEditingController(
    text: (widget.rule?.threshold ?? (widget.metric == 'battery' ? 20 : 35))
        .toString(),
  );
  late bool enabled = widget.rule?.enabled ?? true;
  @override
  void dispose() {
    threshold.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final model = context.watch<AlertsViewModel>();
    return AlertDialog(
      title: Text(
        widget.metric == 'battery'
            ? 'Low battery threshold'
            : 'High temperature threshold',
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: threshold,
              enabled: !model.saving,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
                signed: true,
              ),
              decoration: InputDecoration(
                labelText: widget.metric == 'battery'
                    ? 'Battery (%) · 0–100'
                    : 'Temperature (°C) · -100–200',
              ),
            ),
            SwitchListTile(
              title: const Text('Enabled'),
              value: enabled,
              onChanged: model.saving
                  ? null
                  : (value) => setState(() => enabled = value),
            ),
            if (model.error != null) Text(model.error!),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: model.saving ? null : () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: model.saving
              ? null
              : () async {
                  final saved = await model.save(
                    widget.metric,
                    threshold.text,
                    enabled,
                  );
                  if (saved && context.mounted) Navigator.pop(context);
                },
          child: Text(model.saving ? 'Saving…' : 'Save'),
        ),
      ],
    );
  }
}
