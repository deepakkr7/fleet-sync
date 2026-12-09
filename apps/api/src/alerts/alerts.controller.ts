import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthRequest } from '../auth.guard';
import { AlertRuleInput } from './alert-policy';
import { AlertsService } from './alerts.service';

@Controller('devices/:id/alerts')
@UseGuards(AuthGuard)
export class AlertsController {
  constructor(private readonly service: AlertsService) {}
  @Get()
  snapshot(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.snapshot(req.user.id, id);
  }
  @Put('rules/:metric')
  configure(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('metric') metric: string, @Body() input: AlertRuleInput) {
    return this.service.configure(req.user, id, metric, input);
  }
}
