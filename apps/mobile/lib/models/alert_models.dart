class AlertRule {
  final String metric;
  final double threshold;
  final bool enabled;
  const AlertRule(this.metric, this.threshold, this.enabled);
  factory AlertRule.fromJson(Map<String, dynamic> json) => AlertRule(
    json['metric'] as String,
    (json['threshold'] as num).toDouble(),
    json['enabled'] as bool,
  );
}

class ThresholdAlert {
  final String id, metric;
  final double threshold, value;
  final DateTime triggeredAt;
  final DateTime? resolvedAt;
  final String? resolution;
  const ThresholdAlert(
    this.id,
    this.metric,
    this.threshold,
    this.value,
    this.triggeredAt,
    this.resolvedAt,
    this.resolution,
  );
  factory ThresholdAlert.fromJson(Map<String, dynamic> json) => ThresholdAlert(
    json['id'] as String,
    json['metric'] as String,
    (json['threshold'] as num).toDouble(),
    (json['value'] as num).toDouble(),
    DateTime.parse(json['triggered_at'] as String),
    json['resolved_at'] == null
        ? null
        : DateTime.parse(json['resolved_at'] as String),
    json['resolution'] as String?,
  );
}

class AlertSnapshot {
  final List<AlertRule> rules;
  final List<ThresholdAlert> active, history;
  final bool truncated;
  const AlertSnapshot(this.rules, this.active, this.history, this.truncated);
  factory AlertSnapshot.fromJson(Map<String, dynamic> json) => AlertSnapshot(
    List.unmodifiable(
      (json['rules'] as List).map(
        (row) => AlertRule.fromJson(row as Map<String, dynamic>),
      ),
    ),
    List.unmodifiable(
      (json['active'] as List).map(
        (row) => ThresholdAlert.fromJson(row as Map<String, dynamic>),
      ),
    ),
    List.unmodifiable(
      (json['history'] as List).map(
        (row) => ThresholdAlert.fromJson(row as Map<String, dynamic>),
      ),
    ),
    json['truncated'] as bool,
  );
}
