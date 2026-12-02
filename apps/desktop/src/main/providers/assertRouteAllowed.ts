import type { RoutingMode } from '@humaniser/core';
import { RouteBlockedError } from './types.js';

export function assertRouteAllowed(
  providerKind: 'cloud' | 'local',
  routingMode: RoutingMode,
  localOnly: boolean,
): void {
  if ((localOnly || routingMode === 'local_only') && providerKind === 'cloud') {
    throw new RouteBlockedError(providerKind, routingMode, localOnly);
  }
}
