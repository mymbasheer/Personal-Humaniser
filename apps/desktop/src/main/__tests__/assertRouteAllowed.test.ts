import { describe, expect, it } from 'vitest';
import { assertRouteAllowed } from '../providers/assertRouteAllowed.js';
import { RouteBlockedError } from '../providers/types.js';

describe('assertRouteAllowed', () => {
  it('blocks cloud providers when localOnly is true', () => {
    expect(() => {
      assertRouteAllowed('cloud', 'cloud_first', true);
    }).toThrow(RouteBlockedError);
    expect(() => {
      assertRouteAllowed('cloud', 'local_first', true);
    }).toThrow(RouteBlockedError);
  });

  it('blocks cloud providers when routingMode is local_only', () => {
    expect(() => {
      assertRouteAllowed('cloud', 'local_only', false);
    }).toThrow(RouteBlockedError);
  });

  it('allows local providers when localOnly is true or routingMode is local_only', () => {
    expect(() => {
      assertRouteAllowed('local', 'local_only', true);
    }).not.toThrow();
    expect(() => {
      assertRouteAllowed('local', 'local_only', false);
    }).not.toThrow();
    expect(() => {
      assertRouteAllowed('local', 'cloud_first', true);
    }).not.toThrow();
  });

  it('allows cloud providers when localOnly is false and routingMode is not local_only', () => {
    expect(() => {
      assertRouteAllowed('cloud', 'cloud_first', false);
    }).not.toThrow();
    expect(() => {
      assertRouteAllowed('cloud', 'local_first', false);
    }).not.toThrow();
    expect(() => {
      assertRouteAllowed('cloud', 'cloud_only', false);
    }).not.toThrow();
  });
});
