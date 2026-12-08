/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useState, useCallback } from 'react';
import {
  EuiPage,
  EuiPageBody,
  EuiPageHeader,
  EuiPageHeaderSection,
  EuiTitle,
  EuiTabs,
  EuiTab,
  EuiBreadcrumbs,
  EuiSpacer,
  EuiFlexGroup,
  EuiFlexItem,
  EuiSuperDatePicker,
  EuiBetaBadge,
} from '@elastic/eui';
import { SiteOverview } from './site_overview';
import { SegmentOverview } from './segment_overview';
import { TopologyView } from './topology_view';
import { GeoView } from './geo_view';
import { ManagementView } from './management_view';
import { ConnectionsView } from './connections_view';
import { DeviceListView } from './device_list';
import { SetupGuide } from './setup_guide';
import { HeaderActionsProvider } from '../hooks/header_actions';
import { useUrlState } from '../hooks/use_url_state';
import {
  sanitizeAppState,
  sanitizeGlobalState,
  type ViewMode,
} from '../utils/url_state';

const TAB_LABELS: Record<ViewMode, string> = {
  overview: 'Overview',
  topology: 'Topology Map',
  geo: 'Geographic Map',
  connections: 'Connections',
  devices: 'Devices',
  management: 'Management',
  setup: 'Setup',
};

const TABS = Object.keys(TAB_LABELS) as ViewMode[];

export const NetworkTopologyApp: React.FC = () => {
  // Tab, scope and time range live in the URL: back/forward step through them and a
  // copied link opens the same view.
  const [{ tab: viewMode, site, cidr }, updateApp] = useUrlState('_a', sanitizeAppState);
  const [
    {
      time: { from: start, to: end },
      refreshInterval: { pause: isPaused, value: refreshInterval },
    },
    updateGlobal,
  ] = useUrlState('_g', sanitizeGlobalState);
  const scope = { site, cidr };
  const [refreshKey, setRefreshKey] = useState(0);
  // Where views portal their header actions (e.g. Inspect) — see HeaderActions.
  const [headerActionsSlot, setHeaderActionsSlot] = useState<HTMLElement | null>(null);

  // Changing tab or drilling in starts a fresh view, so the previous tab's state
  // (selection, viewport, filters) is dropped with it; `reset` clears it from the URL.
  const handleTabChange = useCallback(
    (tab: ViewMode) => updateApp({ tab, site, cidr }, { reset: true }),
    [updateApp, site, cidr]
  );

  const handleSiteClick = useCallback(
    (nextSite: string) =>
      updateApp({ tab: 'topology', site: nextSite, cidr: undefined }, { reset: true }),
    [updateApp]
  );

  const handleSegmentClick = useCallback(
    (nextCidr: string) =>
      updateApp({ tab: 'topology', site: undefined, cidr: nextCidr }, { reset: true }),
    [updateApp]
  );

  const handleBackToOverview = useCallback(
    () => updateApp({ tab: 'overview', site: undefined, cidr: undefined }, { reset: true }),
    [updateApp]
  );

  const handleTimeChange = useCallback(
    ({ start: from, end: to }: { start: string; end: string }) => {
      updateGlobal({ time: { from, to } });
      setRefreshKey((k) => k + 1);
    },
    [updateGlobal]
  );

  // A refresh re-sends the same range; it is not a new state worth a history entry.
  const handleRefresh = useCallback(
    ({ start: from, end: to }: { start: string; end: string }) => {
      updateGlobal({ time: { from, to } }, { replace: true });
      setRefreshKey((k) => k + 1);
    },
    [updateGlobal]
  );

  const handleRefreshChange = useCallback(
    ({ isPaused: pause, refreshInterval: value }: { isPaused: boolean; refreshInterval: number }) =>
      updateGlobal({ refreshInterval: { pause, value } }, { replace: true }),
    [updateGlobal]
  );

  const breadcrumbs = [{ text: 'Network Topology', onClick: handleBackToOverview }];
  if (scope.site) breadcrumbs.push({ text: scope.site, onClick: () => {} });
  if (scope.cidr) breadcrumbs.push({ text: scope.cidr, onClick: () => {} });

  return (
    <HeaderActionsProvider slot={headerActionsSlot}>
    <EuiPage paddingSize="l">
      <EuiPageBody>
        <EuiPageHeader>
          <EuiPageHeaderSection style={{ width: '100%' }}>
            <EuiFlexGroup alignItems="center" gutterSize="m" responsive={false}>
              <EuiFlexItem>
                <EuiBreadcrumbs breadcrumbs={breadcrumbs} truncate={false} />
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <div ref={setHeaderActionsSlot} data-test-subj="headerActions" />
              </EuiFlexItem>
            </EuiFlexGroup>
            <EuiSpacer size="s" />
            <EuiFlexGroup alignItems="center" gutterSize="m" responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiTitle size="l">
                  <h1>
                    Network Topology &nbsp;
                    <EuiBetaBadge
                      label="Technical preview"
                      tooltipContent="This functionality is in technical preview and is not ready for production usage. Technical preview features may change or be removed at any time. Elastic will work to fix any issues, but features in technical preview are not subject to the support SLA of official GA features. Specific Support terms apply."
                    />
                  </h1>
                </EuiTitle>
              </EuiFlexItem>
              <EuiFlexItem />
              <EuiFlexItem grow={false}>
                <EuiSuperDatePicker
                  start={start}
                  end={end}
                  onTimeChange={handleTimeChange}
                  onRefresh={handleRefresh}
                  isPaused={isPaused}
                  refreshInterval={refreshInterval}
                  onRefreshChange={handleRefreshChange}
                />
              </EuiFlexItem>
            </EuiFlexGroup>
          </EuiPageHeaderSection>
        </EuiPageHeader>

        <EuiTabs>
          {TABS.map((tab) => (
            <EuiTab key={tab} isSelected={viewMode === tab} onClick={() => handleTabChange(tab)}>
              {TAB_LABELS[tab]}
            </EuiTab>
          ))}
        </EuiTabs>

        <EuiSpacer size="l" />

        {viewMode === 'overview' && (
          <>
            <SiteOverview
              onSiteClick={handleSiteClick}
              from={start}
              to={end}
              refreshKey={refreshKey}
            />
            <EuiSpacer size="xl" />
            <EuiTitle size="s">
              <h2>Network Segments</h2>
            </EuiTitle>
            <EuiSpacer size="m" />
            <SegmentOverview
              onSegmentClick={handleSegmentClick}
              from={start}
              to={end}
              refreshKey={refreshKey}
            />
          </>
        )}
        {viewMode === 'topology' && (
          <TopologyView
            site={scope.site}
            cidr={scope.cidr}
            from={start}
            to={end}
            refreshKey={refreshKey}
          />
        )}
        {viewMode === 'geo' && (
          <GeoView
            site={scope.site}
            from={start}
            to={end}
            refreshKey={refreshKey}
            onManageLocations={() => handleTabChange('management')}
          />
        )}
        {viewMode === 'connections' && (
          <ConnectionsView from={start} to={end} refreshKey={refreshKey} />
        )}
        {viewMode === 'devices' && (
          <DeviceListView site={scope.site} from={start} to={end} refreshKey={refreshKey} />
        )}
        {viewMode === 'management' && (
          <ManagementView from={start} to={end} refreshKey={refreshKey} />
        )}
        {viewMode === 'setup' && <SetupGuide />}
      </EuiPageBody>
    </EuiPage>
    </HeaderActionsProvider>
  );
};
