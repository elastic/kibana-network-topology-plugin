/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import {
  EuiBadge,
  EuiButtonIcon,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHealth,
  EuiHorizontalRule,
  EuiText,
} from '@elastic/eui';
import { css } from '@emotion/react';
import type { RenderTooltipContentParams } from '@kbn/maps-plugin/public';
import { STATUS_EUI_COLORS } from '../../common';
import { GEO_LAYER_IDS, type ClusterMember } from '../utils/geo_layers';

type TooltipFeature = RenderTooltipContentParams['features'][number];
type Properties = NonNullable<TooltipFeature['mbProperties']>;

/** Features under the cursor beyond this many are summarised, so a dense spot cannot fill the screen. */
const MAX_FEATURES = 4;
/** Cluster members listed before "and N more"; the rest are still counted. */
const MAX_VISIBLE_MEMBERS = 12;

const tooltipStyles = css`
  max-width: 320px;
`;

const statusColor = (status: unknown): string =>
  STATUS_EUI_COLORS[String(status)] ?? STATUS_EUI_COLORS.unknown;

const parseMembers = (raw: unknown): ClusterMember[] => {
  try {
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ClusterMember[]) : [];
  } catch {
    return [];
  }
};

const Cluster: React.FC<{ properties: Properties }> = ({ properties }) => {
  const members = parseMembers(properties.members);
  const total = Number(properties.memberCount) || members.length;
  const visible = members.slice(0, MAX_VISIBLE_MEMBERS);
  return (
    <>
      <EuiText size="s">
        <strong>{String(properties.label)}</strong> · {total} devices
      </EuiText>
      <EuiHorizontalRule margin="xs" />
      {visible.map(({ id, label, type, status }) => (
        <EuiFlexGroup key={id} gutterSize="s" responsive={false} alignItems="center">
          <EuiFlexItem>
            <EuiHealth color={statusColor(status)}>{label}</EuiHealth>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiText size="xs" color="subdued">
              {type}
            </EuiText>
          </EuiFlexItem>
        </EuiFlexGroup>
      ))}
      {total > visible.length && (
        <EuiText size="xs" color="subdued">
          and {total - visible.length} more
        </EuiText>
      )}
      <EuiText size="xs" color="subdued">
        <p>
          {properties.locationSource === 'site'
            ? "These devices share their site's location."
            : 'These devices share one location.'}
        </p>
      </EuiText>
    </>
  );
};

const SOURCE_LABELS: Record<string, string> = {
  device: 'Set manually for this device',
  snmp: 'Reported by the device',
  site: 'Inherited from its site',
};

const Device: React.FC<{ properties: Properties }> = ({ properties }) => (
  <>
    <EuiHealth color={statusColor(properties.status)}>
      <strong>{String(properties.label)}</strong>
    </EuiHealth>
    <EuiText size="xs" color="subdued">
      {String(properties.type)}
      {properties.site ? ` · ${String(properties.site)}` : ''}
    </EuiText>
    <EuiText size="xs">
      {SOURCE_LABELS[String(properties.locationSource)] ?? 'Unknown source'}
    </EuiText>
    {properties.approximate === 'yes' && (
      <EuiBadge color="hollow" data-test-subj="networkTopologyGeoApproximate">
        Approximate: site location
      </EuiBadge>
    )}
  </>
);

const Link: React.FC<{ properties: Properties }> = ({ properties }) => {
  const count = Number(properties.count) || 1;
  return (
    <>
      <EuiHealth color={statusColor(properties.status)}>
        {String(properties.source)} ↔ {String(properties.target)}
      </EuiHealth>
      {count > 1 && (
        <EuiText size="xs" color="subdued">
          {count} links, showing the worst status
        </EuiText>
      )}
    </>
  );
};

const renderFeature = ({ layerId, mbProperties }: TooltipFeature): React.ReactNode => {
  if (!mbProperties) return null;
  if (layerId.startsWith(GEO_LAYER_IDS.clusters)) return <Cluster properties={mbProperties} />;
  if (layerId.startsWith(GEO_LAYER_IDS.devices)) return <Device properties={mbProperties} />;
  if (layerId.startsWith(GEO_LAYER_IDS.links)) return <Link properties={mbProperties} />;
  // Fan-out lines and anchor dots carry no information of their own.
  return null;
};

export const GeoTooltip: React.FC<RenderTooltipContentParams> = ({
  features,
  isLocked,
  closeTooltip,
}) => {
  const entries = features
    .map((feature) => ({ feature, content: renderFeature(feature) }))
    .filter(({ content }) => content !== null);
  const shown = entries.slice(0, MAX_FEATURES);

  return (
    <div css={tooltipStyles} data-test-subj="networkTopologyGeoTooltip">
      {isLocked && (
        <EuiFlexGroup justifyContent="flexEnd" responsive={false} gutterSize="none">
          <EuiFlexItem grow={false}>
            <EuiButtonIcon
              iconType="cross"
              size="xs"
              aria-label="Close tooltip"
              onClick={closeTooltip}
            />
          </EuiFlexItem>
        </EuiFlexGroup>
      )}
      {shown.map(({ feature, content }, i) => (
        <React.Fragment key={`${feature.layerId}-${feature.id ?? i}`}>
          {i > 0 && <EuiHorizontalRule margin="s" />}
          {content}
        </React.Fragment>
      ))}
      {entries.length > shown.length && (
        <EuiText size="xs" color="subdued">
          and {entries.length - shown.length} more here
        </EuiText>
      )}
    </div>
  );
};

/** Passed to the Maps embeddable as its tooltip renderer. */
export const renderGeoTooltip = (params: RenderTooltipContentParams): JSX.Element => (
  <GeoTooltip {...params} />
);
