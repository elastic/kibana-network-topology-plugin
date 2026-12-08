/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import ReactDOM from 'react-dom';
import type { CoreStart, AppMountParameters } from '@kbn/core/public';
import type { DataPublicPluginStart } from '@kbn/data-plugin/public';
import type { UnifiedSearchPublicPluginStart } from '@kbn/unified-search-plugin/public';
import type { MapsStartApi } from '@kbn/maps-plugin/public';
import { KibanaRenderContextProvider } from '@kbn/react-kibana-context-render';
import { KibanaContextProvider } from '@kbn/kibana-react-plugin/public';
import { Router, Route } from '@kbn/shared-ux-router';
import { createKbnUrlStateStorage, withNotifyOnErrors } from '@kbn/kibana-utils-plugin/public';
import { NetworkTopologyApp } from './pages/app';
import { UrlStateProvider } from './hooks/use_url_state';

export function renderApp(
  core: CoreStart,
  data: DataPublicPluginStart,
  unifiedSearch: UnifiedSearchPublicPluginStart,
  maps: MapsStartApi | undefined,
  { element, history }: AppMountParameters
) {
  // The page state lives in the address bar (`_g` / `_a`), so links are shareable and
  // the browser's back/forward buttons step through it.
  const urlStateStorage = createKbnUrlStateStorage({
    history,
    useHash: false,
    // Path-based routing: state goes in the query string, not after a `#`.
    useHashQuery: false,
    ...withNotifyOnErrors(core.notifications.toasts),
  });

  ReactDOM.render(
    <KibanaRenderContextProvider {...core}>
      <KibanaContextProvider services={{ ...core, data, unifiedSearch, maps }}>
        <UrlStateProvider storage={urlStateStorage}>
          <Router history={history}>
            <Route path="/" component={NetworkTopologyApp} />
          </Router>
        </UrlStateProvider>
      </KibanaContextProvider>
    </KibanaRenderContextProvider>,
    element
  );
  return () => {
    urlStateStorage.cancel();
    ReactDOM.unmountComponentAtNode(element);
  };
}
