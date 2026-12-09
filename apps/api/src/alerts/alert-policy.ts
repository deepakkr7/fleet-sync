import { BadRequestException } from '@nestjs/common';
import { IsBoolean, IsNumber } from 'class-validator';

export type AlertMetric = 'battery' | 'temperature';
export class AlertRuleInput {
  @IsNumber() threshold!: number;
  @IsBoolean() enabled!: boolean;
}
export function validateThreshold(metric: string, threshold: number): asserts metric is AlertMetric {
  const bounds = metric === 'battery' ? [0, 100] : metric === 'temperature' ? [-100, 200] : undefined;
  if (!bounds || !Number.isFinite(threshold) || threshold < bounds[0] || threshold > bounds[1]) {
    throw new BadRequestException('Use battery 0–100 or temperature -100–200');
  }
}
export function breached(metric: AlertMetric, value: number, threshold: number) {
  return metric === 'battery' ? value < threshold : value > threshold;
}
