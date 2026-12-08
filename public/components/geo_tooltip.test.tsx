/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { EuiProvider } from '@elastic/eui';
import type { RenderTooltipContentParams } from '@kbn/maps-plugin/public';
import { GEO_LAYER_IDS } from '../utils/geo_layers';
import { GeoTooltip } from './geo_tooltip';

type Feature = RenderTooltipContentParams['features'][number];

const feature = (layerId: string, mbProperties: Record<string, unknown>, id = 1): Feature =>
  ({ id, layerId, mbProperties, actions: [] } as unknown as Feature);

const renderTooltip = (features: Feature[], isLocked = false, closeTooltip = jest.fn()) => {
  render(
    <EuiProvider>
      <GeoTooltip
        {...({ features, isLocked, closeTooltip } as unknown as RenderTooltipContentParams)}
      />
    </EuiProvider>
  );
  return { closeTooltip };
};

const members = (count: number) =>
  JSON.stringify(
    Array.from({ length: count }, (_, i) => ({
      id: `d${i}`,
      label: `device-${i}`,
      type: 'switch',
      status: i === 0 ? 'down' : 'up',
    }))
  );

describe('GeoTooltip', () => {
  it('lists the devices in a cluster and summarises the overflow', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.clusters, {
        label: 'HQ-DC1',
        memberCount: 30,
        members: members(30),
        locationSource: 'mixed',
      }),
    ]);
    expect(screen.getByText('HQ-DC1')).toBeInTheDocument();
    expect(screen.getByText('device-0')).toBeInTheDocument();
    expect(screen.getByText('device-11')).toBeInTheDocument();
    expect(screen.queryByText('device-12')).not.toBeInTheDocument();
    expect(screen.getByText('and 18 more')).toBeInTheDocument();
    expect(screen.getByText('These devices share one location.')).toBeInTheDocument();
  });

  it('says when a whole cluster is placed at its site', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.clusters, {
        label: 'HQ-DC1',
        memberCount: 2,
        members: members(2),
        locationSource: 'site',
      }),
    ]);
    expect(screen.getByText("These devices share their site's location.")).toBeInTheDocument();
  });

  it('survives a malformed members payload', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.clusters, { label: 'X', memberCount: 2, members: '{not json' }),
    ]);
    expect(screen.getByText('X')).toBeInTheDocument();
  });

  it('says where a device position came from and marks site positions approximate', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.devices, {
        label: 'hq-core-rtr-01',
        type: 'router',
        status: 'up',
        site: 'HQ-DC1',
        locationSource: 'site',
        approximate: 'yes',
      }),
    ]);
    expect(screen.getByText('Inherited from its site')).toBeInTheDocument();
    expect(screen.getByText('Approximate: site location')).toBeInTheDocument();
  });

  it('does not mark a reported position as approximate', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.devices, {
        label: 'hq-ap-01',
        type: 'ap',
        status: 'up',
        locationSource: 'snmp',
        approximate: 'no',
      }),
    ]);
    expect(screen.getByText('Reported by the device')).toBeInTheDocument();
    expect(screen.queryByTestId('networkTopologyGeoApproximate')).not.toBeInTheDocument();
  });

  it('describes a merged overview link', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.links, {
        source: 'HQ-DC1',
        target: 'Branch-NYC',
        status: 'degraded',
        count: 3,
      }),
    ]);
    expect(screen.getByText('3 links, showing the worst status')).toBeInTheDocument();
  });

  it('ignores features from layers that are not ours, such as the basemap', () => {
    renderTooltip([feature('some_basemap_layer', { name: 'Kansas' })]);
    expect(screen.queryByText('Kansas')).not.toBeInTheDocument();
    expect(screen.queryByText(/more here/)).not.toBeInTheDocument();
  });

  it('caps how many stacked features are shown', () => {
    const many = Array.from({ length: 6 }, (_, i) =>
      feature(
        GEO_LAYER_IDS.devices,
        { label: `dev-${i}`, type: 'switch', status: 'up', locationSource: 'snmp' },
        i
      )
    );
    renderTooltip(many);
    expect(screen.getByText('dev-3')).toBeInTheDocument();
    expect(screen.queryByText('dev-4')).not.toBeInTheDocument();
    expect(screen.getByText('and 2 more here')).toBeInTheDocument();
  });

  it('offers a close button only when locked', () => {
    const device = feature(GEO_LAYER_IDS.devices, {
      label: 'd',
      type: 'switch',
      status: 'up',
      locationSource: 'snmp',
    });
    const { closeTooltip } = renderTooltip([device], true);
    fireEvent.click(screen.getByLabelText('Close tooltip'));
    expect(closeTooltip).toHaveBeenCalled();
  });

  it('has no close button on hover', () => {
    renderTooltip([
      feature(GEO_LAYER_IDS.devices, {
        label: 'd',
        type: 'switch',
        status: 'up',
        locationSource: 'snmp',
      }),
    ]);
    expect(screen.queryByLabelText('Close tooltip')).not.toBeInTheDocument();
  });
});
