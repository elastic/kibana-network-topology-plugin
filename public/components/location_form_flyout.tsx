/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useMemo, useState } from 'react';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiButtonGroup,
  EuiCallOut,
  EuiComboBox,
  EuiFieldText,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyout,
  EuiFlyoutBody,
  EuiFlyoutFooter,
  EuiFlyoutHeader,
  EuiForm,
  EuiFormRow,
  EuiSpacer,
  EuiText,
  EuiTitle,
  useGeneratedHtmlId,
} from '@elastic/eui';
import type { LocationEntry } from '../../common';
import { parseCoordinatePair, parseLatitude, parseLongitude } from '../utils/coordinates';

const MAX_NAME_LENGTH = 512;

export interface LocationFormInitial {
  kind: LocationEntry['kind'];
  name: string;
  lat?: number;
  lon?: number;
}

interface Props {
  /** The entry being edited or filled in. Its kind and name are its identity, so they are fixed. */
  initial?: LocationFormInitial;
  /** Names to offer in the name picker; any other name can still be typed. */
  suggestions: Readonly<Record<LocationEntry['kind'], readonly string[]>>;
  /** Saves the entry; reject to keep the flyout open and show the message. */
  onSave: (entry: LocationEntry) => Promise<void>;
  onClose: () => void;
}

const KIND_OPTIONS = [
  { id: 'site', label: 'Site' },
  { id: 'device', label: 'Device override' },
];

const KIND_HELP: Record<LocationEntry['kind'], string> = {
  site: 'Every device in this site without a position of its own is placed here.',
  device: 'Places one device exactly, taking precedence over the position it reports and its site.',
};

export const LocationFormFlyout: React.FC<Props> = ({ initial, suggestions, onSave, onClose }) => {
  const titleId = useGeneratedHtmlId({ prefix: 'locationFormFlyout' });
  const isFixed = initial !== undefined;
  const [kind, setKind] = useState<LocationEntry['kind']>(initial?.kind ?? 'site');
  const [name, setName] = useState(initial?.name ?? '');
  const [latText, setLatText] = useState(initial?.lat === undefined ? '' : String(initial.lat));
  const [lonText, setLonText] = useState(initial?.lon === undefined ? '' : String(initial.lon));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const trimmedName = name.trim();
  const lat = parseLatitude(latText);
  const lon = parseLongitude(lonText);
  const nameError =
    trimmedName === ''
      ? 'Enter a name'
      : trimmedName.length > MAX_NAME_LENGTH
      ? `Use at most ${MAX_NAME_LENGTH} characters`
      : undefined;
  const latError = lat === undefined ? 'Enter a latitude from -90 to 90' : undefined;
  const lonError = lon === undefined ? 'Enter a longitude from -180 to 180' : undefined;

  const options = useMemo(
    () => suggestions[kind].map((label) => ({ label })),
    [suggestions, kind]
  );

  // A "lat, lon" pair pasted into either box, as copied from a map, fills both.
  const handleCoordinateChange = (setOwn: (value: string) => void) => (value: string) => {
    const pair = parseCoordinatePair(value);
    if (pair) {
      setLatText(String(pair.lat));
      setLonText(String(pair.lon));
      return;
    }
    setOwn(value);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setShowErrors(true);
    if (nameError || lat === undefined || lon === undefined) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({ kind, name: trimmedName, lat, lon });
    } catch (err) {
      const e = err as { body?: { message?: string }; message?: string };
      setSaveError(e.body?.message ?? e.message ?? 'Could not save the location');
      setSaving(false);
    }
  };

  return (
    <EuiFlyout onClose={onClose} size="s" ownFocus aria-labelledby={titleId}>
      <EuiFlyoutHeader hasBorder>
        <EuiTitle size="m">
          <h2 id={titleId}>
            {isFixed
              ? initial.lat === undefined
                ? `Set location for ${initial.name}`
                : `Edit ${initial.name}`
              : 'Add a location'}
          </h2>
        </EuiTitle>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        <EuiForm
          component="form"
          id="locationForm"
          onSubmit={handleSubmit}
          isInvalid={showErrors && Boolean(nameError || latError || lonError)}
        >
          {saveError && (
            <>
              <EuiCallOut
                title="Could not save the location"
                color="danger"
                role="alert"
                data-test-subj="locationFormError"
              >
                <p>{saveError}</p>
              </EuiCallOut>
              <EuiSpacer />
            </>
          )}
          <EuiFormRow label="Applies to" helpText={KIND_HELP[kind]}>
            <EuiButtonGroup
              legend="What the location applies to"
              idSelected={kind}
              options={KIND_OPTIONS}
              isDisabled={isFixed}
              onChange={(id) => {
                setKind(id as LocationEntry['kind']);
                setName('');
              }}
              buttonSize="compressed"
              isFullWidth
            />
          </EuiFormRow>
          <EuiFormRow
            label={kind === 'site' ? 'Site name' : 'Device name'}
            helpText={
              isFixed ? undefined : 'Pick a name seen in the data, or type one to add it in advance.'
            }
            isInvalid={showErrors && nameError !== undefined}
            error={nameError}
          >
            <EuiComboBox
              aria-label={kind === 'site' ? 'Site name' : 'Device name'}
              data-test-subj="locationFormName"
              singleSelection={{ asPlainText: true }}
              options={options}
              selectedOptions={trimmedName ? [{ label: trimmedName }] : []}
              onChange={(selected) => setName(selected[0]?.label ?? '')}
              onCreateOption={(value) => setName(value)}
              isDisabled={isFixed}
              isInvalid={showErrors && nameError !== undefined}
              customOptionText="Add {searchValue}"
              placeholder="Select or type a name"
            />
          </EuiFormRow>
          <EuiFlexGroup gutterSize="m">
            <EuiFlexItem>
              <EuiFormRow
                label="Latitude"
                isInvalid={showErrors && latError !== undefined}
                error={latError}
              >
                <EuiFieldText
                  data-test-subj="locationFormLat"
                  value={latText}
                  placeholder="38.9072"
                  inputMode="decimal"
                  isInvalid={showErrors && latError !== undefined}
                  onChange={(e) => handleCoordinateChange(setLatText)(e.target.value)}
                />
              </EuiFormRow>
            </EuiFlexItem>
            <EuiFlexItem>
              <EuiFormRow
                label="Longitude"
                isInvalid={showErrors && lonError !== undefined}
                error={lonError}
              >
                <EuiFieldText
                  data-test-subj="locationFormLon"
                  value={lonText}
                  placeholder="-77.0369"
                  inputMode="decimal"
                  isInvalid={showErrors && lonError !== undefined}
                  onChange={(e) => handleCoordinateChange(setLonText)(e.target.value)}
                />
              </EuiFormRow>
            </EuiFlexItem>
          </EuiFlexGroup>
          <EuiText size="xs" color="subdued">
            <p>Decimal degrees. You can paste a &quot;latitude, longitude&quot; pair into either box.</p>
          </EuiText>
        </EuiForm>
      </EuiFlyoutBody>
      <EuiFlyoutFooter>
        <EuiFlexGroup justifyContent="spaceBetween" responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiButtonEmpty onClick={onClose} flush="left">
              Cancel
            </EuiButtonEmpty>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButton
              type="submit"
              form="locationForm"
              fill
              isLoading={saving}
              data-test-subj="locationFormSave"
            >
              Save
            </EuiButton>
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiFlyoutFooter>
    </EuiFlyout>
  );
};
