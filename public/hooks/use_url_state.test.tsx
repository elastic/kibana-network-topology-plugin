/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { createBrowserHistory, type History } from 'history';
import { createKbnUrlStateStorage } from '@kbn/kibana-utils-plugin/public';
import { UrlStateProvider, useUrlState } from './use_url_state';
import { sanitizeAppState, sanitizeTopologyState } from '../utils/url_state';

const setup = () => {
  const history: History = createBrowserHistory();
  history.replace('/');
  const storage = createKbnUrlStateStorage({ history, useHash: false, useHashQuery: false });
  const wrapper: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
    <UrlStateProvider storage={storage}>{children}</UrlStateProvider>
  );
  return { history, storage, wrapper };
};

// The storage batches writes into one history change; let it land.
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));

describe('useUrlState', () => {
  it('reads initial state from the URL', () => {
    const { history, wrapper } = setup();
    history.replace('/?_a=(tab:topology,site:HQ)');

    const { result } = renderHook(() => useUrlState('_a', sanitizeAppState), { wrapper });

    expect(result.current[0]).toMatchObject({ tab: 'topology', site: 'HQ' });
  });

  it('updates local state at once and writes the URL, leaving defaults out', async () => {
    const { history, wrapper } = setup();
    const { result } = renderHook(() => useUrlState('_a', sanitizeAppState), { wrapper });

    act(() => result.current[1]({ tab: 'devices', site: 'HQ' }));
    expect(result.current[0].tab).toBe('devices');
    await flush();
    expect(history.location.search).toContain('tab:devices');

    act(() => result.current[1]({ tab: 'overview' }));
    await flush();
    expect(history.location.search).not.toContain('tab:');
  });

  it('follows back and forward', async () => {
    const { history, wrapper } = setup();
    const { result } = renderHook(() => useUrlState('_a', sanitizeAppState), { wrapper });

    act(() => result.current[1]({ tab: 'topology' }));
    await flush();
    act(() => result.current[1]({ tab: 'connections' }));
    await flush();
    expect(history.length).toBeGreaterThan(2);

    act(() => history.goBack());
    await flush();
    expect(result.current[0].tab).toBe('topology');

    act(() => history.goForward());
    await flush();
    expect(result.current[0].tab).toBe('connections');
  });

  it('does not add a history entry for a replace write', async () => {
    const { history, wrapper } = setup();
    const { result } = renderHook(() => useUrlState('_a', sanitizeTopologyState), { wrapper });
    const before = history.length;

    act(() => result.current[1]({ viewport: { x: 1, y: 2, zoom: 1.5 } }, { replace: true }));
    await flush();

    expect(history.length).toBe(before);
    expect(history.location.search).toContain('zoom:1.5');
  });

  it('keeps other slices of the same key, and clears them on reset', async () => {
    const { history, wrapper } = setup();
    history.replace('/?_a=(tab:topology,hiddenTypes:!(switch))');
    const { result } = renderHook(
      () => ({
        app: useUrlState('_a', sanitizeAppState),
        topology: useUrlState('_a', sanitizeTopologyState),
      }),
      { wrapper }
    );

    act(() => result.current.app[1]({ site: 'HQ' }));
    await flush();
    expect(history.location.search).toContain('hiddenTypes');

    act(() => result.current.app[1]({ tab: 'devices' }, { reset: true }));
    await flush();
    expect(history.location.search).not.toContain('hiddenTypes');
    expect(history.location.search).toContain('tab:devices');
  });

  it('survives a garbage URL', () => {
    const { history, wrapper } = setup();
    history.replace('/?_a=(tab:nope,site:!(1))');

    const { result } = renderHook(() => useUrlState('_a', sanitizeAppState), { wrapper });

    expect(result.current[0].tab).toBe('overview');
  });
});
