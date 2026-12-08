/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  EuiButton,
  EuiCallOut,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLink,
  EuiLoadingSpinner,
  EuiSpacer,
  EuiText,
  useEuiTheme,
} from '@elastic/eui';
import { useKibana } from '@kbn/kibana-react-plugin/public';
import type { MapsStartApi } from '@kbn/maps-plugin/public';
import type { GeoResponse } from '../../common';
import { renderGeoTooltip } from '../components/geo_tooltip';
import { useApi } from '../hooks/use_api';
import { useDismissedNotices } from '../hooks/use_dismissed_notices';
import { buildGeoLayers, type StatusColors } from '../utils/geo_layers';

interface Props {
  site?: string;
  from: string;
  to: string;
  refreshKey: number;
  onManageLocations: () => void;
}

interface GeoViewServices {
  maps?: MapsStartApi;
}

// Module-level so the embeddable does not see a new function (and re-render) every render.
const getTooltipRenderer = () => renderGeoTooltip;

const MAX_UNPLACED_NAMES = 8;
const UNPLACED_NOTICE_ID = 'geo-unplaced';

export const GeoView: React.FC<Props> = ({ site, from, to, refreshKey, onManageLocations }) => {
  const { euiTheme } = useEuiTheme();
  const { maps } = useKibana<GeoViewServices>().services;
  const api = useApi();
  const { isDismissed, dismiss } = useDismissedNotices();
  const [geo, setGeo] = useState<GeoResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .fetchGeo({ site, from, to })
      .then((result) => {
        if (!cancelled) setGeo(result);
      })
      .catch((e) => {
        if (!cancelled) setError(e.body?.message ?? e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [api, site, from, to, refreshKey]);

  const layers = useMemo(() => {
    if (!geo) return [];
    const colors: StatusColors = {
      up: euiTheme.colors.success,
      down: euiTheme.colors.danger,
      degraded: euiTheme.colors.warning,
      unknown: euiTheme.colors.textSubdued,
    };
    return buildGeoLayers(geo.devices, geo.links, colors).layers;
  }, [geo, euiTheme]);

  if (!maps) {
    return (
      <EuiCallOut title="Maps is not available" color="warning" iconType="warning">
        The geographic view requires the Kibana Maps plugin to be enabled.
      </EuiCallOut>
    );
  }
  if (error) {
    return (
      <EuiCallOut title="Error loading the geographic view" color="danger" role="alert">
        <p>{error}</p>
      </EuiCallOut>
    );
  }
  if (!geo) {
    return (
      <EuiFlexGroup justifyContent="center" style={{ minHeight: 300 }}>
        <EuiFlexItem grow={false}>
          <EuiLoadingSpinner size="xl" />
        </EuiFlexItem>
      </EuiFlexGroup>
    );
  }

  const { Map } = maps;
  const { unplaced, unplacedLinkCount, locationsAccessible } = geo;
  const totalDevices = geo.devices.length + unplaced.length;
  const unplacedSummary = `${unplaced.length} of ${totalDevices} devices aren't displayed because they lack geo information`;
  const showUnplacedBanner = unplaced.length > 0 && !isDismissed(UNPLACED_NOTICE_ID);
  return (
    <>
      {showUnplacedBanner && (
        <>
          <EuiCallOut
            size="s"
            color="warning"
            iconType="mapMarker"
            title={unplacedSummary}
            onDismiss={() => dismiss(UNPLACED_NOTICE_ID)}
            data-test-subj="networkTopologyGeoUnplaced"
          >
            <p>
              {unplaced
                .slice(0, MAX_UNPLACED_NAMES)
                .map(({ label }) => label)
                .join(', ')}
              {unplaced.length > MAX_UNPLACED_NAMES &&
                ` and ${unplaced.length - MAX_UNPLACED_NAMES} more`}
              . {unplacedLinkCount} link(s) are hidden as a result. Report a position in{' '}
              <code>host.geo.location</code>, or{' '}
              <EuiLink onClick={onManageLocations} data-test-subj="networkTopologyGeoManage">
                set site and device locations
              </EuiLink>
              .
            </p>
          </EuiCallOut>
          <EuiSpacer size="m" />
        </>
      )}
      {!locationsAccessible && (
        <>
          <EuiCallOut size="s" iconType="lock" title="Stored locations are not available to you">
            <p>
              Only positions reported by the devices themselves are shown. Ask an administrator for{' '}
              <code>read</code> access to the locations index.
            </p>
          </EuiCallOut>
          <EuiSpacer size="m" />
        </>
      )}
      {geo.devices.length === 0 ? (
        <EuiEmptyPrompt
          iconType="mapMarker"
          title={<h2>No devices have a location yet</h2>}
          body={
            <p>
              Place devices by reporting <code>host.geo.location</code> from SNMP data, or by
              storing coordinates for a site or device.
            </p>
          }
          actions={
            <EuiButton fill onClick={onManageLocations} data-test-subj="networkTopologyGeoManage">
              Set locations
            </EuiButton>
          }
        />
      ) : (
        <div style={{ height: 600 }} data-test-subj="networkTopologyGeoMap">
          <Map layerList={layers} hideFilterActions getTooltipRenderer={getTooltipRenderer} />
        </div>
      )}
      {unplaced.length > 0 && !showUnplacedBanner && (
        // Dismissing the banner must not make the gap silent.
        <EuiText size="xs" color="subdued" data-test-subj="networkTopologyGeoUnplacedNote">
          <p>{unplacedSummary}.</p>
        </EuiText>
      )}
    </>
  );
};
