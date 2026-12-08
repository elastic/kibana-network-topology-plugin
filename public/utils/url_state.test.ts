/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import {
  isSameViewport,
  roundViewport,
  sanitizeAppState,
  sanitizeConnectionsState,
  sanitizeDevicesState,
  sanitizeGlobalState,
  sanitizeTopologyState,
  sanitizeManagementState,
} from './url_state';

describe('url_state sanitizers', () => {
  it.each([undefined, null, 'junk', 42, [], { unrelated: true }])(
    'falls back to defaults for %p',
    (raw) => {
      expect(sanitizeGlobalState(raw)).toEqual({
        time: { from: 'now-15m', to: 'now' },
        refreshInterval: { pause: false, value: 30000 },
      });
      expect(sanitizeAppState(raw)).toEqual({ tab: 'overview', site: undefined, cidr: undefined });
      expect(sanitizeTopologyState(raw)).toEqual({
        hiddenTypes: [],
        selectedDeviceId: null,
        viewport: null,
      });
    }
  );

  it('keeps a valid global state and rejects bad fields individually', () => {
    expect(
      sanitizeGlobalState({
        time: { from: 'now-1h', to: 5 },
        refreshInterval: { pause: 'yes', value: 10 },
      })
    ).toEqual({
      time: { from: 'now-1h', to: 'now' },
      // Too-fast intervals are clamped rather than trusted.
      refreshInterval: { pause: false, value: 1000 },
    });
  });

  it('only accepts known tabs', () => {
    expect(sanitizeAppState({ tab: 'connections', site: 'HQ' })).toMatchObject({
      tab: 'connections',
      site: 'HQ',
    });
    expect(sanitizeAppState({ tab: 'nope' }).tab).toBe('overview');
  });

  it('accepts the management tab and only known management sections', () => {
    expect(sanitizeAppState({ tab: 'management' }).tab).toBe('management');
    expect(sanitizeManagementState({ section: 'locations' }).section).toBe('locations');
    expect(sanitizeManagementState({ section: 'nope' }).section).toBe('locations');
    expect(sanitizeManagementState(undefined).section).toBe('locations');
  });

  it('rejects malformed viewports', () => {
    expect(sanitizeTopologyState({ viewport: { x: 1, y: 2, zoom: 0 } }).viewport).toBeNull();
    expect(sanitizeTopologyState({ viewport: { x: 'a', y: 2, zoom: 1 } }).viewport).toBeNull();
    expect(sanitizeTopologyState({ viewport: { x: 1, y: 2, zoom: 1.5 } }).viewport).toEqual({
      x: 1,
      y: 2,
      zoom: 1.5,
    });
  });

  it('applies Connections defaults and drops invalid values', () => {
    const state = sanitizeConnectionsState({
      srcField: '',
      maxSources: -4,
      minSessions: 'x',
      hiddenNodes: ['a', 3, 'b'],
      filters: [{ meta: {} }, 'bad', null],
    });

    expect(state).toMatchObject({
      srcField: 'source.ip',
      dstField: 'destination.ip',
      maxSources: 1,
      minSessions: 1,
      hiddenNodes: ['a', 'b'],
      showLabels: true,
    });
    expect(state.filters).toHaveLength(1);
  });

  it('limits the device page size to the offered options', () => {
    expect(sanitizeDevicesState({ pageSize: 7, page: -2 })).toMatchObject({
      pageSize: 25,
      page: 0,
    });
    expect(sanitizeDevicesState({ pageSize: 50, page: 3 })).toMatchObject({
      pageSize: 50,
      page: 3,
    });
  });

  it('treats sub-pixel viewport differences as the same', () => {
    const a = { x: 10, y: 20, zoom: 1 };
    expect(isSameViewport(a, { x: 10.4, y: 19.6, zoom: 1.004 })).toBe(true);
    expect(isSameViewport(a, { x: 12, y: 20, zoom: 1 })).toBe(false);
    expect(roundViewport({ x: 10.6, y: -3.2, zoom: 1.2345 })).toEqual({ x: 11, y: -3, zoom: 1.23 });
  });
});
