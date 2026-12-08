/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useMemo, useState } from 'react';
import {
  EuiBadge,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiCode,
  EuiFilePicker,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyout,
  EuiFlyoutBody,
  EuiFlyoutFooter,
  EuiFlyoutHeader,
  EuiFormRow,
  EuiSpacer,
  EuiText,
  EuiTextArea,
  EuiTitle,
  useGeneratedHtmlId,
} from '@elastic/eui';
import type { LocationEntry } from '../../common';
import { LOCATIONS_LIMITS } from '../../common';
import { parseLocationsCsv } from '../utils/locations_csv';

/** A full import is a few hundred KB; this only stops someone picking the wrong file. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ISSUES_SHOWN = 8;

interface Props {
  /** Entries already stored, to say how many an import would overwrite. */
  existing: readonly LocationEntry[];
  /** Saves the entries; reject to keep the flyout open and show the message. */
  onImport: (entries: LocationEntry[]) => Promise<void>;
  onClose: () => void;
}

const keyOf = ({ kind, name }: Pick<LocationEntry, 'kind' | 'name'>): string =>
  `${kind}\u0000${name}`;

const readFileText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsText(file);
  });

export const LocationsImportFlyout: React.FC<Props> = ({ existing, onImport, onClose }) => {
  const titleId = useGeneratedHtmlId({ prefix: 'locationsImportFlyout' });
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const parsed = useMemo(() => parseLocationsCsv(text), [text]);
  const overwriteCount = useMemo(() => {
    const stored = new Set(existing.map(keyOf));
    return parsed.entries.filter((entry) => stored.has(keyOf(entry))).length;
  }, [existing, parsed.entries]);
  const siteCount = parsed.entries.filter(({ kind }) => kind === 'site').length;
  const deviceCount = parsed.entries.length - siteCount;
  const hasInput = text.trim() !== '';

  const handleFile = async (files: FileList | null) => {
    setFileError(null);
    const file = files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileError('That file is larger than 2 MB. Is it the right one?');
      return;
    }
    try {
      setText(await readFileText(file));
    } catch (err) {
      setFileError((err as Error).message);
    }
  };

  const handleImport = async () => {
    setImporting(true);
    setImportError(null);
    try {
      await onImport(parsed.entries);
    } catch (err) {
      const e = err as { body?: { message?: string }; message?: string };
      setImportError(e.body?.message ?? e.message ?? 'Could not import the locations');
      setImporting(false);
    }
  };

  return (
    <EuiFlyout onClose={onClose} size="m" ownFocus aria-labelledby={titleId}>
      <EuiFlyoutHeader hasBorder>
        <EuiTitle size="m">
          <h2 id={titleId}>Import locations</h2>
        </EuiTitle>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        <EuiText size="s">
          <p>
            One location per row: <EuiCode>name,lat,lon</EuiCode> for a site, or{' '}
            <EuiCode>kind,name,lat,lon</EuiCode> where kind is <EuiCode>site</EuiCode> or{' '}
            <EuiCode>device</EuiCode>. A header row is optional, and a paste from a spreadsheet works.
            Up to {LOCATIONS_LIMITS.maxEntriesPerWrite} rows.
          </p>
        </EuiText>
        <EuiSpacer />
        <EuiFormRow
          label="CSV file"
          fullWidth
          isInvalid={fileError !== null}
          error={fileError ?? undefined}
        >
          <EuiFilePicker
            fullWidth
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            initialPromptText="Select or drag a CSV file"
            onChange={handleFile}
            display="large"
            data-test-subj="locationsImportFile"
          />
        </EuiFormRow>
        <EuiFormRow label="Or paste rows" fullWidth>
          <EuiTextArea
            fullWidth
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'HQ-DC1,39.0438,-77.4874\ndevice,hq-fw-01,39.047,-77.492'}
            data-test-subj="locationsImportText"
            aria-label="Rows to import"
          />
        </EuiFormRow>
        <EuiSpacer />
        {importError && (
          <>
            <EuiCallOut title="Could not import" color="danger" role="alert">
              <p>{importError}</p>
            </EuiCallOut>
            <EuiSpacer />
          </>
        )}
        {hasInput && (
          <div data-test-subj="locationsImportPreview">
            <EuiFlexGroup gutterSize="s" wrap responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiBadge color={parsed.entries.length > 0 ? 'success' : 'hollow'}>
                  {parsed.entries.length} to import
                </EuiBadge>
              </EuiFlexItem>
              {parsed.entries.length > 0 && (
                <EuiFlexItem grow={false}>
                  <EuiBadge color="hollow">
                    {siteCount} site{siteCount === 1 ? '' : 's'}, {deviceCount} device override
                    {deviceCount === 1 ? '' : 's'}
                  </EuiBadge>
                </EuiFlexItem>
              )}
              {parsed.issues.length > 0 && (
                <EuiFlexItem grow={false}>
                  <EuiBadge color="warning">{parsed.issues.length} skipped</EuiBadge>
                </EuiFlexItem>
              )}
            </EuiFlexGroup>
            {overwriteCount > 0 && (
              <>
                <EuiSpacer size="s" />
                <EuiCallOut
                  size="s"
                  color="warning"
                  iconType="warning"
                  title={`${overwriteCount} existing location${
                    overwriteCount === 1 ? '' : 's'
                  } will be replaced`}
                  data-test-subj="locationsImportOverwrite"
                />
              </>
            )}
            {parsed.duplicateCount > 0 && (
              <EuiText size="xs" color="subdued">
                <p>
                  {parsed.duplicateCount} repeated name{parsed.duplicateCount === 1 ? '' : 's'}: the
                  last row for each is used.
                </p>
              </EuiText>
            )}
            {parsed.issues.length > 0 && (
              <>
                <EuiSpacer size="s" />
                <EuiText size="s" data-test-subj="locationsImportIssues">
                  <ul>
                    {parsed.issues.slice(0, MAX_ISSUES_SHOWN).map(({ line, message }) => (
                      <li key={`${line}-${message}`}>
                        {line > 0 ? `Line ${line}: ` : ''}
                        {message}
                      </li>
                    ))}
                  </ul>
                  {parsed.issues.length > MAX_ISSUES_SHOWN && (
                    <p>and {parsed.issues.length - MAX_ISSUES_SHOWN} more.</p>
                  )}
                </EuiText>
              </>
            )}
          </div>
        )}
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
              fill
              onClick={handleImport}
              isLoading={importing}
              isDisabled={parsed.entries.length === 0}
              data-test-subj="locationsImportSubmit"
            >
              {parsed.entries.length > 0 ? `Import ${parsed.entries.length}` : 'Import'}
            </EuiButton>
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiFlyoutFooter>
    </EuiFlyout>
  );
};
