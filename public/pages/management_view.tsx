/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useState } from 'react';
import { EuiFlexGroup, EuiFlexItem, EuiSideNav } from '@elastic/eui';
import { css } from '@emotion/react';
import { useUrlState } from '../hooks/use_url_state';
import {
  MANAGEMENT_SECTIONS,
  sanitizeManagementState,
  type ManagementSection,
} from '../utils/url_state';
import { LocationsView } from './locations_view';

interface Props {
  from: string;
  to: string;
  refreshKey: number;
}

const SECTION_LABELS: Record<ManagementSection, string> = {
  locations: 'Locations',
};

// The page body is a flex column whose children stretch; without this the view would grow
// to the full page height and leave its content floating in blank space.
const rootStyles = css`
  align-self: flex-start;
  width: 100%;
`;

const navStyles = css`
  width: 200px;
`;

// Lets the table shrink inside the flex row instead of forcing the row wider than the page.
const contentStyles = css`
  min-width: 0;
`;

/** Settings the plugin stores for itself, one section per kind. */
export const ManagementView: React.FC<Props> = ({ from, to, refreshKey }) => {
  const [{ section }, updateUrlState] = useUrlState('_a', sanitizeManagementState);
  const [isNavOpenOnMobile, setIsNavOpenOnMobile] = useState(false);

  return (
    <div css={rootStyles}>
      <EuiFlexGroup gutterSize="l" alignItems="flexStart">
        <EuiFlexItem grow={false} css={navStyles}>
          <EuiSideNav
            aria-label="Management sections"
            mobileTitle="Management"
            isOpenOnMobile={isNavOpenOnMobile}
            toggleOpenOnMobile={() => setIsNavOpenOnMobile((open) => !open)}
            items={[
              {
                id: 'geographic-map',
                name: 'Geographic Map',
                items: MANAGEMENT_SECTIONS.map((id) => ({
                  id,
                  name: SECTION_LABELS[id],
                  isSelected: section === id,
                  onClick: () => updateUrlState({ section: id }),
                  'data-test-subj': `managementNav-${id}`,
                })),
              },
            ]}
          />
        </EuiFlexItem>
        <EuiFlexItem css={contentStyles}>
          {section === 'locations' && (
            <LocationsView from={from} to={to} refreshKey={refreshKey} />
          )}
        </EuiFlexItem>
      </EuiFlexGroup>
    </div>
  );
};
