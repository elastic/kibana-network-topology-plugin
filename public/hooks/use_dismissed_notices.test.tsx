/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { act, render } from '@testing-library/react';
import { useDismissedNotices } from './use_dismissed_notices';

const STORAGE_KEY = 'networkTopology.dismissedNotices';

let api: ReturnType<typeof useDismissedNotices>;
const Probe: React.FC = () => {
  api = useDismissedNotices();
  return null;
};

describe('useDismissedNotices', () => {
  beforeEach(() => window.localStorage.clear());

  it('starts with nothing dismissed', () => {
    render(<Probe />);

    expect(api.isDismissed('connections-truncated')).toBe(false);
  });

  it('remembers a dismissal across mounts', () => {
    const first = render(<Probe />);
    act(() => api.dismiss('connections-truncated'));
    expect(api.isDismissed('connections-truncated')).toBe(true);
    first.unmount();

    render(<Probe />);

    expect(api.isDismissed('connections-truncated')).toBe(true);
    expect(api.isDismissed('connections-capped')).toBe(false);
  });

  it('does not duplicate entries when dismissed twice', () => {
    render(<Probe />);
    act(() => api.dismiss('a'));
    act(() => api.dismiss('a'));

    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')).toEqual(['a']);
  });

  it('treats corrupt storage as nothing dismissed', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json');
    render(<Probe />);
    expect(api.isDismissed('a')).toBe(false);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ a: true }));
    render(<Probe />);
    expect(api.isDismissed('a')).toBe(false);
  });

  it('picks up a dismissal made in another tab', () => {
    render(<Probe />);

    act(() => {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['elsewhere']));
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });

    expect(api.isDismissed('elsewhere')).toBe(true);
  });
});
