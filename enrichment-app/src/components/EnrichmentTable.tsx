'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import Papa from 'papaparse';
import {
    ApiSettings,
    Lead,
    EnrichmentConfig,
    PROMPT_TEMPLATES,
    FOLLOW_UPS,
    AI_PROVIDERS,
    OPENERS,
    cleanCompanyName,
    extractDomain,
    isValidEmailFormat,
} from '@/lib/enrichment';
import {
    scrapeWebsite,
    findEmail,
    verifyEmail,
    generateWithProvider,
    enrichWithApollo,
} from '@/lib/api-clients';

interface EnrichmentTableProps {
    data: Lead[];
    headers: string[];
    apiSettings: ApiSettings;
    config: EnrichmentConfig;
    customPrompts: Array<{ id: string; name: string; template: string }>;
    columnMapping: Record<string, number>;
    onBack: () => void;
    onDataUpdate: (data: Lead[]) => void;
    showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

interface RowState {
    selected: boolean;
    status: 'idle' | 'processing' | 'success' | 'error';
    currentTask: string;
}

interface SavedTable {
    id: string;
    name: string;
    date: string;
    data: Lead[];
    headers: string[];
}

interface EnrichmentOptions {
    promptKey: string;
    aiProvider: string;
    opener: string;
    followUpCount: number;
}

type SelectionMode = 'all' | 'range' | 'selected';

const ENRICHMENT_OPTIONS = [
    { key: 'scrapeWebsite', label: 'Scrape Website', icon: '🌐', needsConfig: false },
    { key: 'emailFinding', label: 'Find Email', icon: '📧', needsConfig: false },
    { key: 'emailVerification', label: 'Verify Email', icon: '✓', needsConfig: false },
    { key: 'cleanCompanyName', label: 'Clean Company Name', icon: '🏢', needsConfig: false },
    { key: 'companySummary', label: 'Company Summary', icon: '📝', needsConfig: true },
    { key: 'generateEmailCopy', label: 'Generate Email Copy', icon: '✉️', needsConfig: true },
];

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function EnrichmentTable({
    data,
    headers: initialHeaders,
    apiSettings,
    config,
    customPrompts,
    columnMapping,
    onBack,
    onDataUpdate,
    showToast,
}: EnrichmentTableProps) {
    // Table data and headers
    const [tableData, setTableData] = useState<Lead[]>([...data]);
    const [headers, setHeaders] = useState<string[]>([...initialHeaders]);
    const [tableName, setTableName] = useState('Untitled Table');
    const [isDirty, setIsDirty] = useState(false);
    const [lastSaved, setLastSaved] = useState<string | null>(null);

    // Row states
    const [rowStates, setRowStates] = useState<Record<number, RowState>>(() => {
        const initial: Record<number, RowState> = {};
        data.forEach((_, idx) => {
            initial[idx] = { selected: false, status: 'idle', currentTask: '' };
        });
        return initial;
    });

    // Selection
    const [selectionMode, setSelectionMode] = useState<SelectionMode>('all');
    const [rangeStart, setRangeStart] = useState('1');
    const [rangeEnd, setRangeEnd] = useState(data.length.toString());
    const [activeDropdown, setActiveDropdown] = useState<number | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const abortRef = useRef(false);

    // Editable cells
    const [editingCell, setEditingCell] = useState<string | null>(null);
    const [editValue, setEditValue] = useState('');
    const editInputRef = useRef<HTMLInputElement>(null);

    // Enrichment options modal
    const [showOptionsModal, setShowOptionsModal] = useState(false);
    const [optionsModalTask, setOptionsModalTask] = useState<string | null>(null);
    const [optionsModalRow, setOptionsModalRow] = useState<number | null>(null);
    const [optionsModalTargetColumn, setOptionsModalTargetColumn] = useState<string | null>(null);
    const [isColumnBatchMode, setIsColumnBatchMode] = useState(false);
    const [isBatchMode, setIsBatchMode] = useState(false); // For batch enrichment modal
    const [enrichmentOptions, setEnrichmentOptions] = useState<EnrichmentOptions>({
        promptKey: config.promptKey || 'Prompt1',
        aiProvider: config.aiProvider || 'azure',
        opener: config.opener || '',
        followUpCount: config.followUpCount || 0,
    });
    const [selectedBatchTasks, setSelectedBatchTasks] = useState<Record<string, boolean>>({});

    // Pagination
    const ROWS_PER_PAGE = 100;
    const [currentPage, setCurrentPage] = useState(1);

    // Add column
    const [showAddColumn, setShowAddColumn] = useState(false);
    const [newColumnName, setNewColumnName] = useState('');
    const addColumnInputRef = useRef<HTMLInputElement>(null);

    // Column context menu (right-click)
    const [contextMenu, setContextMenu] = useState<{ x: number, y: number, column: string } | null>(null);
    const [insertColumnPosition, setInsertColumnPosition] = useState<{ position: 'left' | 'right', refColumn: string } | null>(null);

    // Column/Cell enrichment dropdowns (with x,y for fixed positioning)
    const [columnEnrichDropdown, setColumnEnrichDropdown] = useState<{ col: string, x: number, y: number } | null>(null);
    const [cellEnrichDropdown, setCellEnrichDropdown] = useState<{ row: number, col: string, x: number, y: number } | null>(null);

    // Context-aware progress indicators
    const [cellLoading, setCellLoading] = useState<Record<string, boolean>>({});
    const [columnProgress, setColumnProgress] = useState<{ col: string, current: number, total: number } | null>(null);

    // Saved tables
    const [savedTables, setSavedTables] = useState<SavedTable[]>([]);
    const [showSavedTables, setShowSavedTables] = useState(false);

    // Load saved tables on mount
    useEffect(() => {
        try {
            const saved = localStorage.getItem('enrichment_saved_tables');
            if (saved) {
                setSavedTables(JSON.parse(saved));
            }
        } catch (e) {
            console.error('Failed to load saved tables', e);
        }
    }, []);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (activeDropdown !== null && !(e.target as HTMLElement).closest('.row-action-dropdown')) {
                setActiveDropdown(null);
            }
        };
        document.addEventListener('click', handleClick);
        return () => document.removeEventListener('click', handleClick);
    }, [activeDropdown]);

    // Focus edit input when editing starts
    useEffect(() => {
        if (editingCell && editInputRef.current) {
            editInputRef.current.focus();
            editInputRef.current.select();
        }
    }, [editingCell]);

    // Get selected row indices based on selection mode
    const getSelectedIndices = useCallback((): number[] => {
        if (selectionMode === 'all') {
            return tableData.map((_, idx) => idx);
        } else if (selectionMode === 'range') {
            const startNum = parseInt(rangeStart);
            const endNum = parseInt(rangeEnd);
            // Handle NaN - default to valid range
            const start = Math.max(0, (isNaN(startNum) ? 1 : startNum) - 1);
            const end = Math.min(tableData.length, isNaN(endNum) ? tableData.length : endNum);
            if (start >= end) return [];
            return Array.from({ length: end - start }, (_, i) => i + start);
        } else {
            return Object.entries(rowStates)
                .filter(([, state]) => state.selected)
                .map(([idx]) => parseInt(idx));
        }
    }, [selectionMode, rangeStart, rangeEnd, rowStates, tableData.length]);

    const selectedCount = getSelectedIndices().length;

    // Toggle row selection
    const toggleRowSelection = useCallback((idx: number) => {
        setRowStates(prev => ({
            ...prev,
            [idx]: { ...prev[idx], selected: !prev[idx].selected }
        }));
        setSelectionMode('selected');
    }, []);

    // Select/deselect all
    const toggleSelectAll = useCallback(() => {
        const indices = getSelectedIndices();
        const allSelected = indices.length > 0 && indices.every(idx => rowStates[idx]?.selected);

        setRowStates(prev => {
            const updated = { ...prev };
            tableData.forEach((_, idx) => {
                updated[idx] = { ...updated[idx], selected: !allSelected };
            });
            return updated;
        });
    }, [getSelectedIndices, rowStates, tableData]);

    // Get value from row using column mapping
    const getVal = useCallback((row: Lead, field: string): string => {
        const idx = columnMapping[field];
        if (idx === undefined || idx === -1) return '';
        return (row[headers[idx]] as string) || '';
    }, [columnMapping, headers]);

    // Add new row
    const addNewRow = useCallback(() => {
        const newRow: Lead = {};
        headers.forEach(h => {
            newRow[h] = '';
        });

        setTableData(prev => {
            const updated = [...prev, newRow];
            // Update range end
            setRangeEnd(updated.length.toString());
            // Initialize row state for new row using correct index
            setRowStates(rs => ({
                ...rs,
                [updated.length - 1]: { selected: false, status: 'idle', currentTask: '' }
            }));
            return updated;
        });

        setIsDirty(true);
        showToast('New row added', 'success');
    }, [headers, showToast]);

    // Add new column
    const addColumn = useCallback(() => {
        if (!newColumnName.trim()) {
            showToast('Please enter a column name', 'warning');
            return;
        }

        const colName = newColumnName.trim();

        // Add to headers
        setHeaders(prev => [...prev, colName]);

        // Add empty value to all rows
        setTableData(prev => prev.map(row => ({
            ...row,
            [colName]: ''
        })));

        setIsDirty(true);
        setNewColumnName('');
        setShowAddColumn(false);
        showToast(`Column "${colName}" added`, 'success');
    }, [newColumnName, showToast]);

    // Focus add column input
    useEffect(() => {
        if (showAddColumn && addColumnInputRef.current) {
            addColumnInputRef.current.focus();
        }
    }, [showAddColumn]);

    // Pagination computed values
    const totalPages = Math.ceil(tableData.length / ROWS_PER_PAGE);
    const startIdx = (currentPage - 1) * ROWS_PER_PAGE;
    const endIdx = Math.min(startIdx + ROWS_PER_PAGE, tableData.length);
    const paginatedData = tableData.slice(startIdx, endIdx);

    // Close context menu and dropdowns when clicking outside
    useEffect(() => {
        const handleGlobalClick = (e: MouseEvent) => {
            // Close context menu
            if (contextMenu && !(e.target as HTMLElement).closest('.context-menu')) {
                setContextMenu(null);
            }
            // Close column enrich dropdown
            if (columnEnrichDropdown && !(e.target as HTMLElement).closest('.column-enrich-dropdown')) {
                setColumnEnrichDropdown(null);
            }
            // Close cell enrich dropdown
            if (cellEnrichDropdown && !(e.target as HTMLElement).closest('.cell-enrich-dropdown')) {
                setCellEnrichDropdown(null);
            }
            // Close insert column input
            if (insertColumnPosition && !(e.target as HTMLElement).closest('.insert-column-input')) {
                setInsertColumnPosition(null);
                setNewColumnName('');
            }
        };
        document.addEventListener('click', handleGlobalClick);
        return () => document.removeEventListener('click', handleGlobalClick);
    }, [contextMenu, columnEnrichDropdown, cellEnrichDropdown, insertColumnPosition]);

    // Handle right-click on column header
    const handleColumnContextMenu = useCallback((e: React.MouseEvent, column: string) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, column });
    }, []);

    // Add column at specific position (left or right of reference column)
    const addColumnAt = useCallback((position: 'left' | 'right', refColumn: string) => {
        setContextMenu(null);
        setInsertColumnPosition({ position, refColumn });
        setNewColumnName('');
    }, []);

    // Confirm insert column at position
    const confirmInsertColumn = useCallback(() => {
        if (!insertColumnPosition || !newColumnName.trim()) {
            showToast('Please enter a column name', 'warning');
            return;
        }

        const colName = newColumnName.trim();
        const refIdx = headers.indexOf(insertColumnPosition.refColumn);
        const insertIdx = insertColumnPosition.position === 'left' ? refIdx : refIdx + 1;

        // Insert into headers at position
        setHeaders(prev => {
            const updated = [...prev];
            updated.splice(insertIdx, 0, colName);
            return updated;
        });

        // Add empty value to all rows
        setTableData(prev => prev.map(row => ({
            ...row,
            [colName]: ''
        })));

        setIsDirty(true);
        setInsertColumnPosition(null);
        setNewColumnName('');
        showToast(`Column "${colName}" added`, 'success');
    }, [insertColumnPosition, newColumnName, headers, showToast]);


    // Start editing a cell
    const startEditing = useCallback((rowIdx: number, colName: string, value: string) => {
        setEditingCell(`${rowIdx}-${colName}`);
        setEditValue(value || '');
    }, []);

    // Save edited cell
    const saveEdit = useCallback(() => {
        if (!editingCell) return;

        const [rowIdxStr, ...colParts] = editingCell.split('-');
        const rowIdx = parseInt(rowIdxStr);
        const colName = colParts.join('-'); // In case column name has dashes

        setTableData(prev => {
            const updated = [...prev];
            updated[rowIdx] = { ...updated[rowIdx], [colName]: editValue };
            return updated;
        });

        setIsDirty(true);
        setEditingCell(null);
        setEditValue('');
    }, [editingCell, editValue]);

    // Cancel editing
    const cancelEdit = useCallback(() => {
        setEditingCell(null);
        setEditValue('');
    }, []);

    // Handle key press in edit input
    const handleEditKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            saveEdit();
        } else if (e.key === 'Escape') {
            cancelEdit();
        }
    }, [saveEdit, cancelEdit]);

    // Check if required API key is configured for a task
    const checkApiKeyForTask = useCallback((taskKey: string): boolean => {
        const missingKeys: string[] = [];

        if (taskKey === 'scrapeWebsite' && !apiSettings.firecrawlApiKey) {
            missingKeys.push('Firecrawl API Key');
        }
        if ((taskKey === 'emailFinding' || taskKey === 'emailVerification') && !apiSettings.mailsfinderApiKey) {
            missingKeys.push('Mailsfinder API Key');
        }
        if ((taskKey === 'companySummary' || taskKey === 'generateEmailCopy') &&
            !apiSettings.azureEndpoint && !apiSettings.openaiApiKey && !apiSettings.claudeApiKey && !apiSettings.geminiApiKey) {
            missingKeys.push('AI Provider (Azure/OpenAI/Claude/Gemini)');
        }

        if (missingKeys.length > 0) {
            showToast(`Missing: ${missingKeys.join(', ')}. Configure in API Settings.`, 'warning');
            return false;
        }
        return true;
    }, [apiSettings, showToast]);

    // Open options modal for enrichments that need configuration
    const openOptionsModal = useCallback((rowIdx: number, taskKey: string) => {
        setOptionsModalRow(rowIdx);
        setOptionsModalTask(taskKey);
        setShowOptionsModal(true);
        setActiveDropdown(null);
    }, []);

    // Run single enrichment task on a single row (with custom options support)
    // If targetColumn is provided, write result to that column instead of the default
    const runSingleRowEnrichment = useCallback(async (
        rowIndex: number,
        taskKey: string,
        options?: EnrichmentOptions,
        targetColumn?: string
    ) => {
        setRowStates(prev => ({
            ...prev,
            [rowIndex]: { ...prev[rowIndex], status: 'processing', currentTask: taskKey }
        }));

        const row = { ...tableData[rowIndex] };
        const opts = options || enrichmentOptions;

        try {
            const firstName = getVal(row, 'firstName') || (row['first_name'] as string) || (row['First Name'] as string) || '';
            const lastName = getVal(row, 'lastName') || (row['last_name'] as string) || (row['Last Name'] as string) || '';
            const website = getVal(row, 'website') || getVal(row, 'domain') || (row['website'] as string) || (row['Website'] as string) || '';
            const domain = extractDomain(website);
            const companyName = getVal(row, 'companyName') || (row['company_name'] as string) || (row['Company Name'] as string) || (row['company'] as string) || '';
            const existingEmail = getVal(row, 'email') || (row['email'] as string) || (row['Email'] as string) || '';

            let success = false;

            if (taskKey === 'scrapeWebsite' && website && apiSettings.firecrawlApiKey) {
                const content = await scrapeWebsite(apiSettings.firecrawlApiKey, website);
                if (content) {
                    row[targetColumn || 'Website Content'] = content;
                    success = true;
                }
            }

            if (taskKey === 'emailFinding' && firstName && lastName && domain && apiSettings.mailsfinderApiKey) {
                const result = await findEmail(apiSettings.mailsfinderApiKey, firstName, lastName, domain);
                if (result.email) {
                    row[targetColumn || 'Found Email'] = result.email;
                    success = true;
                }
            }

            if (taskKey === 'emailVerification' && apiSettings.mailsfinderApiKey) {
                const emailToVerify = (row['Found Email'] as string) || existingEmail;
                if (emailToVerify && isValidEmailFormat(emailToVerify)) {
                    const result = await verifyEmail(apiSettings.mailsfinderApiKey, emailToVerify);
                    if (result.status) {
                        row[targetColumn || 'Email Status'] = result.status;
                        if (!targetColumn) row['ESP'] = result.esp || '';
                        success = true;
                    }
                }
            }

            if (taskKey === 'cleanCompanyName' && companyName) {
                row[targetColumn || 'Clean Company Name'] = cleanCompanyName(companyName);
                success = true;
            }

            if (taskKey === 'companySummary' && (apiSettings.azureEndpoint || apiSettings.openaiApiKey || apiSettings.claudeApiKey || apiSettings.geminiApiKey)) {
                const description = getVal(row, 'description') || (row['Website Content'] as string) || '';
                if (description || companyName) {
                    const prompt = `Summarize this company in 2-3 sentences:\n\nCompany: ${companyName}\nDescription: ${description}\n\nOutput ONLY the summary.`;
                    const summary = await generateWithProvider(opts.aiProvider as 'azure' | 'openai' | 'claude' | 'gemini', apiSettings, prompt);
                    if (summary) {
                        row[targetColumn || 'Company Summary'] = summary;
                        success = true;
                    }
                }
            }

            if (taskKey === 'generateEmailCopy' && (apiSettings.azureEndpoint || apiSettings.openaiApiKey || apiSettings.claudeApiKey || apiSettings.geminiApiKey)) {
                const csvDescription = getVal(row, 'description') || '';
                const scrapedContent = (row['Website Content'] as string) || '';
                const description = [csvDescription, scrapedContent].filter(Boolean).join('\n\n--- Website Data ---\n\n');

                if (companyName || description) {
                    let templateText: string;
                    if (opts.promptKey.startsWith('custom_')) {
                        const customId = opts.promptKey.replace('custom_', '');
                        const customPrompt = customPrompts.find(p => p.id === customId);
                        templateText = customPrompt?.template || PROMPT_TEMPLATES.Prompt1.template;
                    } else {
                        const template = PROMPT_TEMPLATES[opts.promptKey as keyof typeof PROMPT_TEMPLATES] || PROMPT_TEMPLATES.Prompt1;
                        templateText = template.template;
                    }

                    const prompt = templateText
                        .replace(/\{\{companyName\}\}/g, companyName)
                        .replace(/\{\{description\}\}/g, description)
                        .replace(/\{\{industry\}\}/g, getVal(row, 'industry'))
                        .replace(/\{\{companySize\}\}/g, getVal(row, 'companySize'))
                        .replace(/\{\{revenue\}\}/g, getVal(row, 'revenue'))
                        .replace(/\{\{firstName\}\}/g, firstName)
                        .replace(/\{\{lastName\}\}/g, lastName);

                    const emailCopy = await generateWithProvider(opts.aiProvider as 'azure' | 'openai' | 'claude' | 'gemini', apiSettings, prompt);
                    if (emailCopy) {
                        let finalCopy = emailCopy;
                        if (opts.opener) {
                            const lines = emailCopy.split('\n');
                            if (lines[0]?.toLowerCase().startsWith('hey')) {
                                lines.splice(1, 0, '', opts.opener, '');
                                finalCopy = lines.join('\n');
                            } else {
                                finalCopy = opts.opener + '\n\n' + emailCopy;
                            }
                        }
                        row[targetColumn || 'Email Copy'] = finalCopy;

                        if (!targetColumn && opts.followUpCount >= 1) {
                            row['Follow-up 1'] = FOLLOW_UPS[1];
                        }
                        if (!targetColumn && opts.followUpCount >= 2) {
                            row['Follow-up 2'] = FOLLOW_UPS[2];
                        }
                        success = true;
                    }
                }
            }

            // Update table data
            setTableData(prev => {
                const updated = [...prev];
                updated[rowIndex] = row;
                return updated;
            });
            setIsDirty(true); // Mark as unsaved

            setRowStates(prev => ({
                ...prev,
                [rowIndex]: { ...prev[rowIndex], status: success ? 'success' : 'error', currentTask: '' }
            }));

            if (success) {
                showToast(`Row ${rowIndex + 1}: ${ENRICHMENT_OPTIONS.find(o => o.key === taskKey)?.label} complete`, 'success');
            } else {
                showToast(`Row ${rowIndex + 1}: No data returned (check input fields)`, 'warning');
            }

        } catch (error) {
            setRowStates(prev => ({
                ...prev,
                [rowIndex]: { ...prev[rowIndex], status: 'error', currentTask: '' }
            }));
            showToast(`Row ${rowIndex + 1}: Error`, 'error');
        }

        setActiveDropdown(null);
    }, [tableData, getVal, apiSettings, customPrompts, showToast, enrichmentOptions]);

    // Enrich entire column
    const enrichColumn = useCallback(async (column: string, taskKey: string) => {
        setColumnEnrichDropdown(null);

        // Check API keys first
        if (!checkApiKeyForTask(taskKey)) return;

        // Check if task needs configuration (e.g., Generate Email Copy)
        const option = ENRICHMENT_OPTIONS.find(o => o.key === taskKey);
        if (option?.needsConfig) {
            // Show options modal for column batch operation
            setOptionsModalRow(null);
            setOptionsModalTask(taskKey);
            setOptionsModalTargetColumn(null);
            setIsColumnBatchMode(true);
            setIsBatchMode(false);
            setShowOptionsModal(true);
            return;
        }

        setIsProcessing(true);
        abortRef.current = false;
        setColumnProgress({ col: column, current: 0, total: tableData.length });

        for (let idx = 0; idx < tableData.length; idx++) {
            if (abortRef.current) break;
            setColumnProgress({ col: column, current: idx + 1, total: tableData.length });
            await runSingleRowEnrichment(idx, taskKey);
            await delay(200);
        }

        setColumnProgress(null);
        setIsProcessing(false);
        setIsDirty(true);
        // Sync with parent after column enrichment
        onDataUpdate(tableData);
        showToast(`Column enrichment complete: ${tableData.length} rows`, 'success');
    }, [tableData, runSingleRowEnrichment, showToast, checkApiKeyForTask, onDataUpdate]);

    // Enrich single cell - writes enrichment result to the SAME cell that was clicked
    const enrichCell = useCallback(async (rowIdx: number, column: string, taskKey: string) => {
        setCellEnrichDropdown(null);

        // Check API keys first
        if (!checkApiKeyForTask(taskKey)) return;

        // Check if task needs configuration (e.g., Generate Email Copy)
        const option = ENRICHMENT_OPTIONS.find(o => o.key === taskKey);
        if (option?.needsConfig) {
            // Show options modal instead of running directly
            setOptionsModalRow(rowIdx);
            setOptionsModalTask(taskKey);
            setOptionsModalTargetColumn(column);
            setIsColumnBatchMode(false);
            setIsBatchMode(false);
            setShowOptionsModal(true);
            return;
        }

        // Set cell loading indicator
        const cellKey = `${rowIdx}-${column}`;
        setCellLoading(prev => ({ ...prev, [cellKey]: true }));

        // Pass column as targetColumn so result is written to the clicked cell
        await runSingleRowEnrichment(rowIdx, taskKey, undefined, column);

        // Clear cell loading indicator
        setCellLoading(prev => ({ ...prev, [cellKey]: false }));
    }, [runSingleRowEnrichment, checkApiKeyForTask]);

    // Run enrichment from options modal
    const runEnrichmentWithOptions = useCallback(async () => {
        setShowOptionsModal(false);

        // Batch mode - run selected tasks on all selected rows
        if (isBatchMode) {
            const indices = getSelectedIndices();
            const selectedTasks = Object.entries(selectedBatchTasks).filter(([, v]) => v).map(([k]) => k);

            if (selectedTasks.length === 0) {
                showToast('Please select at least one enrichment task', 'warning');
                return;
            }

            setIsProcessing(true);
            abortRef.current = false;

            for (const idx of indices) {
                if (abortRef.current) break;
                for (const taskKey of selectedTasks) {
                    if (abortRef.current) break;
                    await runSingleRowEnrichment(idx, taskKey, enrichmentOptions);
                    await delay(300);
                }
            }

            setIsProcessing(false);
            setIsBatchMode(false);
            setSelectedBatchTasks({});
            onDataUpdate(tableData);
            showToast(`Batch enrichment complete: ${indices.length} rows, ${selectedTasks.length} tasks`, 'success');
            return;
        }

        // Column batch mode - run on all rows
        if (isColumnBatchMode && optionsModalTask) {
            setIsProcessing(true);
            abortRef.current = false;

            for (let idx = 0; idx < tableData.length; idx++) {
                if (abortRef.current) break;
                await runSingleRowEnrichment(idx, optionsModalTask, enrichmentOptions);
                await delay(200);
            }

            setIsProcessing(false);
            setIsColumnBatchMode(false);
            setIsDirty(true);
            onDataUpdate(tableData);
            showToast(`Column enrichment complete: ${tableData.length} rows`, 'success');
            setOptionsModalTask(null);
            return;
        }

        // Single row mode (cell or row dropdown)
        if (optionsModalRow === null || !optionsModalTask) return;
        await runSingleRowEnrichment(optionsModalRow, optionsModalTask, enrichmentOptions, optionsModalTargetColumn || undefined);
        setOptionsModalRow(null);
        setOptionsModalTask(null);
        setOptionsModalTargetColumn(null);
    }, [optionsModalRow, optionsModalTask, optionsModalTargetColumn, enrichmentOptions, runSingleRowEnrichment, isBatchMode, isColumnBatchMode, getSelectedIndices, selectedBatchTasks, showToast, tableData, onDataUpdate]);

    // Handle enrichment click - show modal for configurable tasks
    const handleEnrichmentClick = useCallback((rowIdx: number, taskKey: string) => {
        // Check API keys first
        if (!checkApiKeyForTask(taskKey)) return;

        const option = ENRICHMENT_OPTIONS.find(o => o.key === taskKey);
        if (option?.needsConfig) {
            openOptionsModal(rowIdx, taskKey);
        } else {
            runSingleRowEnrichment(rowIdx, taskKey);
        }
    }, [checkApiKeyForTask, openOptionsModal, runSingleRowEnrichment]);

    // Run enrichment on multiple rows
    const runBatchEnrichment = useCallback(async (taskKey: string) => {
        const indices = getSelectedIndices();
        if (indices.length === 0) {
            showToast('No rows selected', 'warning');
            return;
        }

        setIsProcessing(true);
        abortRef.current = false;

        for (const idx of indices) {
            if (abortRef.current) break;
            await runSingleRowEnrichment(idx, taskKey);
            await delay(300);
        }

        setIsProcessing(false);
        onDataUpdate(tableData);
        showToast(`Batch enrichment complete: ${indices.length} rows`, 'success');
    }, [getSelectedIndices, runSingleRowEnrichment, showToast, tableData, onDataUpdate]);

    // Auto-detect missing data and enrich with Apollo
    const autoDetectMissingData = useCallback(async () => {
        if (!apiSettings.apolloApiKey) {
            showToast('Please configure Apollo API key in settings', 'warning');
            return;
        }

        // Define which columns to auto-detect
        const targetColumns = ['First Name', 'Last Name', 'Email', 'LinkedIn', 'Phone', 'Title'];
        const existingHeaders = new Set(headers.map(h => h.toLowerCase()));

        // Add missing headers
        const headersToAdd: string[] = [];
        for (const col of targetColumns) {
            if (!existingHeaders.has(col.toLowerCase())) {
                headersToAdd.push(col);
            }
        }
        if (headersToAdd.length > 0) {
            setHeaders(prev => [...prev, ...headersToAdd]);
        }

        setIsProcessing(true);
        abortRef.current = false;

        let enrichedCount = 0;
        for (let idx = 0; idx < tableData.length; idx++) {
            if (abortRef.current) break;

            const row = tableData[idx];
            const firstName = getVal(row, 'firstName') || getVal(row, 'first_name') || getVal(row, 'First Name');
            const lastName = getVal(row, 'lastName') || getVal(row, 'last_name') || getVal(row, 'Last Name');
            const domain = getVal(row, 'domain') || extractDomain(getVal(row, 'website') || getVal(row, 'Website') || '');
            const company = getVal(row, 'company') || getVal(row, 'Company') || getVal(row, 'Company Name');

            // Check if row has missing data
            const email = getVal(row, 'email') || getVal(row, 'Email');
            const linkedin = getVal(row, 'linkedin') || getVal(row, 'LinkedIn');

            if (!email || !linkedin) {
                // Enrich with Apollo
                const result = await enrichWithApollo(
                    apiSettings.apolloApiKey,
                    firstName,
                    lastName,
                    domain,
                    company
                );

                if (result) {
                    setTableData(prev => {
                        const updated = [...prev];
                        const updatedRow = { ...updated[idx] };

                        // Fill missing data
                        if (!getVal(updatedRow, 'First Name') && result.firstName) updatedRow['First Name'] = result.firstName;
                        if (!getVal(updatedRow, 'Last Name') && result.lastName) updatedRow['Last Name'] = result.lastName;
                        if (!getVal(updatedRow, 'Email') && result.email) updatedRow['Email'] = result.email;
                        if (!getVal(updatedRow, 'LinkedIn') && result.linkedinUrl) updatedRow['LinkedIn'] = result.linkedinUrl;
                        if (!getVal(updatedRow, 'Phone') && result.phone) updatedRow['Phone'] = result.phone;
                        if (!getVal(updatedRow, 'Title') && result.title) updatedRow['Title'] = result.title;

                        updated[idx] = updatedRow;
                        return updated;
                    });
                    enrichedCount++;
                }

                await delay(200);
            }
        }

        setIsProcessing(false);
        setIsDirty(true);
        onDataUpdate(tableData);
        showToast(`Auto-enriched ${enrichedCount} rows with Apollo`, 'success');
    }, [tableData, headers, apiSettings.apolloApiKey, getVal, showToast, onDataUpdate]);

    // Cancel processing
    const cancelProcessing = useCallback(() => {
        abortRef.current = true;
        setIsProcessing(false);
        showToast('Enrichment cancelled', 'info');
    }, [showToast]);

    // Save table to localStorage
    const saveTable = useCallback(() => {
        const newTable: SavedTable = {
            id: Date.now().toString(),
            name: tableName,
            date: new Date().toLocaleString(),
            data: tableData,
            headers: headers,
        };

        try {
            const updated = [newTable, ...savedTables.filter(t => t.name !== tableName)].slice(0, 10);
            localStorage.setItem('enrichment_saved_tables', JSON.stringify(updated));
            setSavedTables(updated);
            setIsDirty(false);
            setLastSaved(new Date().toLocaleTimeString());
            // Sync with parent component
            onDataUpdate(tableData);
            showToast(`Table "${tableName}" saved`, 'success');
        } catch (e) {
            showToast('Failed to save table (storage limit)', 'error');
        }
    }, [tableName, tableData, headers, savedTables, showToast, onDataUpdate]);

    // Load a saved table
    const loadTable = useCallback((table: SavedTable) => {
        setTableData(table.data);
        setHeaders(table.headers);
        setTableName(table.name);
        setRangeEnd(table.data.length.toString());

        const initial: Record<number, RowState> = {};
        table.data.forEach((_, idx) => {
            initial[idx] = { selected: false, status: 'idle', currentTask: '' };
        });
        setRowStates(initial);

        // Reset dirty state since we just loaded fresh data
        setIsDirty(false);
        setLastSaved(null);

        // Sync with parent component
        onDataUpdate(table.data);

        setShowSavedTables(false);
        showToast(`Loaded "${table.name}"`, 'success');
    }, [showToast, onDataUpdate]);

    // Delete a saved table
    const deleteTable = useCallback((tableId: string) => {
        const updated = savedTables.filter(t => t.id !== tableId);
        localStorage.setItem('enrichment_saved_tables', JSON.stringify(updated));
        setSavedTables(updated);
        showToast('Table deleted', 'info');
    }, [savedTables, showToast]);

    // Download table as CSV
    const downloadCSV = useCallback(() => {
        const csv = Papa.unparse(tableData);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${tableName.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        showToast('CSV download started', 'success');
    }, [tableData, tableName, showToast]);

    // Get status icon
    const getStatusIcon = (status: RowState['status']) => {
        switch (status) {
            case 'processing': return '⏳';
            case 'success': return '✅';
            case 'error': return '❌';
            default: return '➖';
        }
    };

    // All columns - show all headers + enriched columns
    const enrichedColumns = ['Found Email', 'Email Status', 'Website Content', 'Company Summary', 'Email Copy', 'Clean Company Name', 'Follow-up 1', 'Follow-up 2', 'ESP'];
    const activeEnrichedColumns = enrichedColumns.filter(col => tableData.some(row => row[col]));
    const allVisibleColumns = [...headers, ...activeEnrichedColumns.filter(c => !headers.includes(c))];

    return (
        <div className="enrichment-table-container">
            {/* Header Bar */}
            <div className="table-header-bar">
                <button className="btn btn-ghost" onClick={onBack}>
                    ← Back
                </button>
                <div className="table-name-input-wrapper">
                    <input
                        type="text"
                        className="table-name-input"
                        value={tableName}
                        onChange={e => setTableName(e.target.value)}
                        placeholder="Table name..."
                    />
                </div>
                <div className="table-header-actions">
                    {/* Status indicator */}
                    <span className="save-status">
                        {isDirty && <span className="dirty-indicator" title="Unsaved changes">●</span>}
                        {lastSaved && <span className="last-saved">Saved {lastSaved}</span>}
                    </span>
                    <button
                        className="btn btn-ghost"
                        onClick={autoDetectMissingData}
                        disabled={isProcessing}
                        title="Auto-fill missing data using Apollo"
                    >
                        ✨ Auto-Enrich
                    </button>
                    <button className="btn btn-ghost" onClick={() => setShowSavedTables(!showSavedTables)}>
                        📂 Saved
                    </button>
                    <button className={`btn ${isDirty ? 'btn-primary' : 'btn-secondary'}`} onClick={saveTable}>
                        💾 {isDirty ? 'Save*' : 'Save'}
                    </button>
                    <button className="btn btn-primary" onClick={downloadCSV}>
                        📥 Download CSV
                    </button>
                </div>
            </div>

            {/* Saved Tables Dropdown */}
            {showSavedTables && (
                <div className="saved-tables-dropdown">
                    <div className="saved-tables-header">
                        <span>Saved Tables ({savedTables.length})</span>
                        <button className="btn-close-small" onClick={() => setShowSavedTables(false)}>×</button>
                    </div>
                    {savedTables.length === 0 ? (
                        <div className="saved-tables-empty">No saved tables yet</div>
                    ) : (
                        <div className="saved-tables-list">
                            {savedTables.map(table => (
                                <div key={table.id} className="saved-table-item">
                                    <div className="saved-table-info">
                                        <span className="saved-table-name">{table.name}</span>
                                        <span className="saved-table-meta">{table.data.length} rows • {table.date}</span>
                                    </div>
                                    <div className="saved-table-actions">
                                        <button className="btn btn-ghost btn-sm" onClick={() => loadTable(table)}>Load</button>
                                        <button className="btn btn-ghost btn-sm" onClick={() => deleteTable(table.id)}>🗑</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Selection Controls */}
            <div className="table-selection-bar">
                <div className="selection-modes">
                    <label className={`selection-mode ${selectionMode === 'all' ? 'active' : ''}`}>
                        <input
                            type="radio"
                            name="selectionMode"
                            checked={selectionMode === 'all'}
                            onChange={() => setSelectionMode('all')}
                        />
                        All Rows
                    </label>
                    <label className={`selection-mode ${selectionMode === 'range' ? 'active' : ''}`}>
                        <input
                            type="radio"
                            name="selectionMode"
                            checked={selectionMode === 'range'}
                            onChange={() => setSelectionMode('range')}
                        />
                        Range:
                        <input
                            type="number"
                            className="range-input"
                            value={rangeStart}
                            onChange={e => setRangeStart(e.target.value)}
                            min={1}
                            max={tableData.length}
                        />
                        to
                        <input
                            type="number"
                            className="range-input"
                            value={rangeEnd}
                            onChange={e => setRangeEnd(e.target.value)}
                            min={1}
                            max={tableData.length}
                        />
                    </label>
                    <label className={`selection-mode ${selectionMode === 'selected' ? 'active' : ''}`}>
                        <input
                            type="radio"
                            name="selectionMode"
                            checked={selectionMode === 'selected'}
                            onChange={() => setSelectionMode('selected')}
                        />
                        Manual Selection
                    </label>
                </div>
                <div className="selection-info">
                    {tableData.length} rows • {selectedCount} selected
                </div>
            </div>

            {/* Data Table */}
            <div className="table-wrapper">
                <table className="enrichment-table">
                    <thead>
                        <tr>
                            <th className="col-checkbox">
                                <input
                                    type="checkbox"
                                    onChange={toggleSelectAll}
                                    checked={selectedCount > 0 && tableData.every((_, idx) => rowStates[idx]?.selected)}
                                />
                            </th>
                            <th className="col-number">#</th>
                            {allVisibleColumns.map(col => (
                                <th
                                    key={col}
                                    className={`col-header-wrapper ${activeEnrichedColumns.includes(col) ? 'col-enriched' : ''}`}
                                    onContextMenu={(e) => handleColumnContextMenu(e, col)}
                                >
                                    <div className="col-header-content">
                                        <span className="col-header-name">{col}</span>
                                        <div className="column-enrich-dropdown">
                                            <button
                                                className="btn-column-enrich"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const rect = (e.target as HTMLElement).getBoundingClientRect();
                                                    setColumnEnrichDropdown(
                                                        columnEnrichDropdown?.col === col ? null : { col, x: rect.left, y: rect.bottom + 4 }
                                                    );
                                                }}
                                                title="Enrich column"
                                            >
                                                +
                                            </button>
                                        </div>
                                        {/* Column Progress Bar */}
                                        {columnProgress?.col === col && (
                                            <div className="column-progress-wrapper">
                                                <div className="column-progress-bar">
                                                    <div
                                                        className="column-progress-fill"
                                                        style={{ width: `${(columnProgress.current / columnProgress.total) * 100}%` }}
                                                    />
                                                </div>
                                                <span className="column-progress-text">
                                                    {Math.round((columnProgress.current / columnProgress.total) * 100)}%
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    {/* Insert column input */}
                                    {insertColumnPosition?.refColumn === col && (
                                        <div className="insert-column-input" style={{
                                            position: 'absolute',
                                            [insertColumnPosition.position === 'left' ? 'left' : 'right']: '-60px',
                                            top: '100%',
                                            zIndex: 100
                                        }}>
                                            <input
                                                type="text"
                                                value={newColumnName}
                                                onChange={e => setNewColumnName(e.target.value)}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') confirmInsertColumn();
                                                    if (e.key === 'Escape') { setInsertColumnPosition(null); setNewColumnName(''); }
                                                }}
                                                placeholder="Column name..."
                                                autoFocus
                                                className="add-column-input"
                                            />
                                            <button className="btn-add-column-confirm" onClick={confirmInsertColumn}>✓</button>
                                        </div>
                                    )}
                                </th>
                            ))}
                            {/* Add Column Button */}
                            <th className="col-add-column">
                                {showAddColumn ? (
                                    <div className="add-column-input-wrapper">
                                        <input
                                            ref={addColumnInputRef}
                                            type="text"
                                            className="add-column-input"
                                            value={newColumnName}
                                            onChange={e => setNewColumnName(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') addColumn();
                                                if (e.key === 'Escape') { setShowAddColumn(false); setNewColumnName(''); }
                                            }}
                                            placeholder="Column name..."
                                        />
                                        <button className="btn-add-column-confirm" onClick={addColumn}>✓</button>
                                        <button className="btn-add-column-cancel" onClick={() => { setShowAddColumn(false); setNewColumnName(''); }}>×</button>
                                    </div>
                                ) : (
                                    <button className="btn-add-column" onClick={() => setShowAddColumn(true)} title="Add Column">
                                        +
                                    </button>
                                )}
                            </th>
                            <th className="col-status">Status</th>
                            <th className="col-action">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {paginatedData.map((row, pageIdx) => {
                            const idx = startIdx + pageIdx; // Actual row index in full data
                            return (
                                <tr
                                    key={idx}
                                    className={`
                  ${rowStates[idx]?.selected ? 'row-selected' : ''}
                  ${rowStates[idx]?.status === 'processing' ? 'row-processing' : ''}
                `}
                                >
                                    <td className="col-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={rowStates[idx]?.selected || false}
                                            onChange={() => toggleRowSelection(idx)}
                                        />
                                    </td>
                                    <td className="col-number">{idx + 1}</td>
                                    {allVisibleColumns.map(col => {
                                        const cellKey = `${idx}-${col}`;
                                        const cellValue = String(row[col] || '');
                                        const isEditing = editingCell === cellKey;
                                        const isLongContent = col === 'Website Content' || col === 'Email Copy' || col === 'Company Summary';
                                        const isCellEnrichOpen = cellEnrichDropdown?.row === idx && cellEnrichDropdown?.col === col;

                                        return (
                                            <td
                                                key={col}
                                                className={`col-data col-with-enrich ${isEditing ? 'col-editing' : ''} ${activeEnrichedColumns.includes(col) ? 'col-enriched-data' : ''}`}
                                                onDoubleClick={() => !isEditing && startEditing(idx, col, cellValue)}
                                            >
                                                <div className="cell-content-wrapper">
                                                    {cellLoading[cellKey] ? (
                                                        <span className="cell-loading-spinner">⏳</span>
                                                    ) : isEditing ? (
                                                        <input
                                                            ref={editInputRef}
                                                            type="text"
                                                            className="cell-edit-input"
                                                            value={editValue}
                                                            onChange={e => setEditValue(e.target.value)}
                                                            onKeyDown={handleEditKeyDown}
                                                            onBlur={saveEdit}
                                                        />
                                                    ) : isLongContent && cellValue ? (
                                                        <span className="cell-long-content" title={cellValue}>
                                                            {cellValue.slice(0, 100)}{cellValue.length > 100 ? '...' : ''}
                                                        </span>
                                                    ) : (
                                                        <span className="cell-value" title={cellValue}>
                                                            {cellValue.slice(0, 50)}{cellValue.length > 50 ? '...' : ''}{!cellValue && '-'}
                                                        </span>
                                                    )}
                                                    {/* Cell Enrich Button */}
                                                    <div className="cell-enrich-dropdown">
                                                        <button
                                                            className="btn-cell-enrich"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                const rect = (e.target as HTMLElement).getBoundingClientRect();
                                                                setCellEnrichDropdown(isCellEnrichOpen ? null : {
                                                                    row: idx,
                                                                    col,
                                                                    x: rect.left,
                                                                    y: rect.bottom + 4
                                                                });
                                                            }}
                                                            title="Enrich this cell"
                                                        >
                                                            +
                                                        </button>
                                                    </div>
                                                </div>
                                            </td>
                                        );
                                    })}
                                    <td className="col-status">
                                        <span className="status-icon">{getStatusIcon(rowStates[idx]?.status || 'idle')}</span>
                                    </td>
                                    <td className="col-action">
                                        <div className="row-action-dropdown">
                                            <button
                                                className="btn-action"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setActiveDropdown(activeDropdown === idx ? null : idx);
                                                }}
                                                disabled={isProcessing || rowStates[idx]?.status === 'processing'}
                                            >
                                                +
                                            </button>
                                            {activeDropdown === idx && (
                                                <div className="action-dropdown-menu">
                                                    {ENRICHMENT_OPTIONS.map(opt => (
                                                        <button
                                                            key={opt.key}
                                                            className="dropdown-item"
                                                            onClick={() => handleEnrichmentClick(idx, opt.key)}
                                                        >
                                                            <span className="dropdown-icon">{opt.icon}</span>
                                                            {opt.label}
                                                            {opt.needsConfig && <span className="dropdown-config-badge">⚙</span>}
                                                        </button>
                                                    ))}
                                                    <div className="dropdown-divider" />
                                                    <button
                                                        className="dropdown-item dropdown-item-all"
                                                        onClick={async () => {
                                                            setActiveDropdown(null);
                                                            for (const opt of ENRICHMENT_OPTIONS) {
                                                                if (!opt.needsConfig) {
                                                                    await runSingleRowEnrichment(idx, opt.key);
                                                                    await delay(300);
                                                                }
                                                            }
                                                        }}
                                                    >
                                                        <span className="dropdown-icon">⚡</span>
                                                        Run All (Simple)
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </td>
                                </tr >
                            );
                        })}
                        {/* Add Row Button */}
                        <tr className="add-row-row">
                            <td colSpan={allVisibleColumns.length + 4}>
                                <button className="btn-add-row" onClick={addNewRow}>
                                    + Add New Row
                                </button>
                            </td>
                        </tr>
                    </tbody >
                </table >
            </div >

            {/* Pagination Controls */}
            {
                totalPages > 1 && (
                    <div className="pagination-controls">
                        <span className="pagination-info">
                            Showing {startIdx + 1}-{endIdx} of {tableData.length} rows
                        </span>
                        <div className="pagination-buttons">
                            <button
                                className="btn btn-ghost btn-pagination"
                                onClick={() => setCurrentPage(1)}
                                disabled={currentPage === 1}
                            >
                                «
                            </button>
                            <button
                                className="btn btn-ghost btn-pagination"
                                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                disabled={currentPage === 1}
                            >
                                ‹
                            </button>
                            <span className="pagination-current">
                                Page {currentPage} of {totalPages}
                            </span>
                            <button
                                className="btn btn-ghost btn-pagination"
                                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                disabled={currentPage === totalPages}
                            >
                                ›
                            </button>
                            <button
                                className="btn btn-ghost btn-pagination"
                                onClick={() => setCurrentPage(totalPages)}
                                disabled={currentPage === totalPages}
                            >
                                »
                            </button>
                        </div>
                    </div>
                )
            }

            {/* Bottom Action Bar */}
            <div className="table-action-bar">
                <span className="action-bar-info">
                    ✓ {selectedCount} rows selected
                </span>
                <div className="action-bar-buttons">
                    {isProcessing ? (
                        <button className="btn btn-secondary" onClick={cancelProcessing}>
                            Cancel
                        </button>
                    ) : (
                        <>
                            <button className="btn btn-secondary" onClick={() => { onDataUpdate(tableData); onBack(); }}>
                                Done
                            </button>
                            <button
                                className="btn btn-primary"
                                disabled={selectedCount === 0}
                                onClick={() => {
                                    setIsBatchMode(true);
                                    setShowOptionsModal(true);
                                    setOptionsModalTask('batch');
                                }}
                            >
                                ▶ Run Enrichment
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Enrichment Options Modal */}
            {
                showOptionsModal && (
                    <div className="modal-overlay" onClick={() => { setShowOptionsModal(false); setIsBatchMode(false); }}>
                        <div className="modal-panel options-modal" onClick={e => e.stopPropagation()}>
                            <div className="modal-header">
                                <h3 className="modal-title">
                                    {isBatchMode ? `⚡ Run Enrichment (${selectedCount} rows)` :
                                        optionsModalTask === 'generateEmailCopy' ? '✉️ Generate Email Copy' : '📝 Company Summary'}
                                </h3>
                                <button className="modal-close" onClick={() => { setShowOptionsModal(false); setIsBatchMode(false); }}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <line x1="18" y1="6" x2="6" y2="18" />
                                        <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                </button>
                            </div>
                            <div className="modal-body">
                                <div className="options-form">
                                    {/* Batch mode: Show task checkboxes */}
                                    {isBatchMode && (
                                        <div className="form-group">
                                            <label className="form-label">Select Enrichment Tasks</label>
                                            <div className="task-checkboxes">
                                                {ENRICHMENT_OPTIONS.map(opt => (
                                                    <label key={opt.key} className="task-checkbox">
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedBatchTasks[opt.key] || false}
                                                            onChange={e => setSelectedBatchTasks(prev => ({
                                                                ...prev,
                                                                [opt.key]: e.target.checked
                                                            }))}
                                                        />
                                                        <span className="task-checkbox-icon">{opt.icon}</span>
                                                        {opt.label}
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Email copy specific options (shown in batch if email copy is selected, or in single row mode) */}
                                    {(isBatchMode ? selectedBatchTasks.generateEmailCopy : optionsModalTask === 'generateEmailCopy') && (
                                        <>
                                            <div className="form-group">
                                                <label className="form-label">Prompt Template</label>
                                                <select
                                                    className="form-select"
                                                    value={enrichmentOptions.promptKey}
                                                    onChange={e => setEnrichmentOptions(prev => ({ ...prev, promptKey: e.target.value }))}
                                                >
                                                    {Object.entries(PROMPT_TEMPLATES).map(([key, val]) => (
                                                        <option key={key} value={key}>{val.name}</option>
                                                    ))}
                                                    {customPrompts.map(p => (
                                                        <option key={`custom_${p.id}`} value={`custom_${p.id}`}>{p.name}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="form-group">
                                                <label className="form-label">Opener (optional)</label>
                                                <select
                                                    className="form-select"
                                                    value={enrichmentOptions.opener}
                                                    onChange={e => setEnrichmentOptions(prev => ({ ...prev, opener: e.target.value }))}
                                                >
                                                    <option value="">None</option>
                                                    {Object.entries(OPENERS).filter(([, val]) => val !== '').map(([key, val]) => (
                                                        <option key={key} value={val}>{key}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="form-group">
                                                <label className="form-label">Follow-ups</label>
                                                <div className="follow-up-buttons">
                                                    {[0, 1, 2].map(n => (
                                                        <button
                                                            key={n}
                                                            className={`btn-follow-up ${enrichmentOptions.followUpCount === n ? 'active' : ''}`}
                                                            onClick={() => setEnrichmentOptions(prev => ({ ...prev, followUpCount: n }))}
                                                        >
                                                            {n}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </>
                                    )}

                                    {/* AI Provider - shown for any AI task */}
                                    {(isBatchMode ? (selectedBatchTasks.generateEmailCopy || selectedBatchTasks.companySummary) : true) && (
                                        <div className="form-group">
                                            <label className="form-label">AI Provider</label>
                                            <select
                                                className="form-select"
                                                value={enrichmentOptions.aiProvider}
                                                onChange={e => setEnrichmentOptions(prev => ({ ...prev, aiProvider: e.target.value }))}
                                            >
                                                {Object.entries(AI_PROVIDERS).map(([key, val]) => (
                                                    <option key={key} value={key}>{val.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button className="btn btn-secondary" onClick={() => { setShowOptionsModal(false); setIsBatchMode(false); }}>
                                    Cancel
                                </button>
                                <button className="btn btn-primary" onClick={runEnrichmentWithOptions}>
                                    ▶ {isBatchMode ? `Run on ${selectedCount} Rows` : `Run for Row ${(optionsModalRow ?? 0) + 1}`}
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Column Context Menu (Right-Click) */}
            {
                contextMenu && (
                    <div
                        className="context-menu"
                        style={{
                            position: 'fixed',
                            left: contextMenu.x,
                            top: contextMenu.y,
                            zIndex: 1000
                        }}
                    >
                        <button
                            className="context-menu-item"
                            onClick={() => addColumnAt('left', contextMenu.column)}
                        >
                            ← Add column to left
                        </button>
                        <button
                            className="context-menu-item"
                            onClick={() => addColumnAt('right', contextMenu.column)}
                        >
                            Add column to right →
                        </button>
                    </div>
                )
            }

            {/* Column Enrich Menu (Fixed Position) */}
            {columnEnrichDropdown && (
                <div
                    className="column-enrich-menu"
                    style={{
                        position: 'fixed',
                        left: columnEnrichDropdown.x,
                        top: columnEnrichDropdown.y,
                        zIndex: 1000
                    }}
                >
                    {ENRICHMENT_OPTIONS.map(opt => (
                        <button
                            key={opt.key}
                            className="dropdown-item"
                            onClick={() => enrichColumn(columnEnrichDropdown.col, opt.key)}
                        >
                            <span className="dropdown-icon">{opt.icon}</span>
                            {opt.label}
                        </button>
                    ))}
                </div>
            )}

            {/* Cell Enrich Menu (Fixed Position) */}
            {cellEnrichDropdown && (
                <div
                    className="cell-enrich-menu"
                    style={{
                        position: 'fixed',
                        left: cellEnrichDropdown.x,
                        top: cellEnrichDropdown.y,
                        zIndex: 1000
                    }}
                >
                    {ENRICHMENT_OPTIONS.map(opt => (
                        <button
                            key={opt.key}
                            className="dropdown-item"
                            onClick={() => enrichCell(cellEnrichDropdown.row, cellEnrichDropdown.col, opt.key)}
                        >
                            <span className="dropdown-icon">{opt.icon}</span>
                            {opt.label}
                        </button>
                    ))}
                </div>
            )}
        </div >
    );
}
