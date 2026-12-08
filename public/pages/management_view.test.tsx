/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { createBrowserHistory } from 'history';
import { EuiProvider } from '@elastic/eui';
import { createKbnUrlStateStorage } from '@kbn/kibana-utils-plugin/public';
import { UrlStateProvider } from '../hooks/use_url_state';
import { ManagementView } from './management_view';

jest.mock('./locations_view', () => ({
  LocationsView: ({ from, to }: { from: string; to: string }) => (
    <div data-test-subj="locationsViewStub">
      {from}..{to}
    </div>
  ),
}));

const renderView = (search = '') => {
  const history = createBrowserHistory();
  history.replace({ pathname: '/', search });
  const storage = createKbnUrlStateStorage({ history, useHash: false, useHashQuery: false });
  render(
    <EuiProvider>
      <UrlStateProvider storage={storage}>
        <ManagementView from="now-15m" to="now" refreshKey={0} />
      </UrlStateProvider>
    </EuiProvider>
  );
};

describe('ManagementView', () => {
  it('opens on Locations, with the section marked current in the nav', () => {
    renderView();
    expect(screen.getByTestId('locationsViewStub')).toHaveTextContent('now-15m..now');
    expect(screen.getByTestId('managementNav-locations')).toHaveTextContent('Locations');
    expect(screen.getByTestId('managementNav-locations').className).toMatch(/selected/i);
  });

  it('falls back to Locations for a section it does not know', () => {
    renderView('?_a=(section:nonsense,tab:management)');
    expect(screen.getByTestId('locationsViewStub')).toBeInTheDocument();
  });
});
