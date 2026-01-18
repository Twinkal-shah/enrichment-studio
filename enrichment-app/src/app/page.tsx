'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import Papa from 'papaparse';
import confetti from 'canvas-confetti';
import {
  ApiSettings,
  Lead,
  EnrichmentConfig,
  ProcessingStatus,
  PROMPT_TEMPLATES,
  OPENERS,
  FOLLOW_UPS,
  AI_PROVIDERS,
  REQUIRED_FIELDS,
  PausedSession,
  CustomPrompt,
  BatchFile,
  detectColumns,
  cleanCompanyName,
  extractDomain,
  isValidEmailFormat,
  findDuplicates,
} from '@/lib/enrichment';
import {
  scrapeWebsite,
  findEmail,
  verifyEmail,
  generateWithProvider,
} from '@/lib/api-clients';
import { ToastProvider, useToast } from '@/components/Toast';
import { OnboardingTour } from '@/components/OnboardingTour';
import { EnrichmentTable } from '@/components/EnrichmentTable';

type ViewType = 'home' | 'history' | 'processing' | 'results' | 'table';

interface HistoryEntry {
  id: string;
  date: string;
  fileName: string;
  rowsProcessed: number;
  tasksRun: string[];
  successCount: number;
  errorCount: number;
  enrichedData?: Lead[];
}

// Helper to normalize task names: camelCase -> "Title Case"
function normalizeTaskName(taskKey: string): string {
  return taskKey
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, str => str.toUpperCase())
    .trim();
}

export default function Home() {
  return (
    <ToastProvider>
      <EnrichmentApp />
    </ToastProvider>
  );
}

function EnrichmentApp() {
  const { showToast } = useToast();
  const [currentView, setCurrentView] = useState<ViewType>('home');
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [preSelectedTask, setPreSelectedTask] = useState<string | null>(null);

  // Theme
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Onboarding
  const [showOnboarding, setShowOnboarding] = useState(false);

  // API Settings
  const [apiSettings, setApiSettings] = useState<ApiSettings>({
    mailsfinderApiKey: '',
    firecrawlApiKey: '',
    apolloApiKey: '',
    azureEndpoint: '',
    azureApiKey: '',
    azureDeployment: '',
    azureApiVersion: '2024-08-01-preview',
    openaiApiKey: '',
    openaiModel: 'gpt-4o-mini',
    claudeApiKey: '',
    claudeModel: 'claude-3-haiku-20240307',
    geminiApiKey: '',
    geminiModel: 'gemini-1.5-flash',
  });
  const [settingsTab, setSettingsTab] = useState<'enrichment' | 'azure' | 'openai' | 'claude' | 'gemini'>('enrichment');

  // Data
  const [csvData, setCsvData] = useState<Lead[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [batchFiles, setBatchFiles] = useState<BatchFile[]>([]);

  // Data range
  const [startRow, setStartRow] = useState<string>('');
  const [endRow, setEndRow] = useState<string>('');

  // Enrichment config
  const [config, setConfig] = useState<EnrichmentConfig>({
    tasks: {
      scrapeWebsite: false,
      emailFinding: false,
      emailVerification: false,
      cleanCompanyName: false,
      companySummary: false,
      generateEmailCopy: true,
    },
    promptKey: 'Prompt1',
    opener: '',
    followUpCount: 0,
    aiProvider: 'azure',
  });

  // Processing
  const [status, setStatus] = useState<ProcessingStatus>({
    currentRow: 0,
    totalRows: 0,
    currentTask: '',
    logs: [],
    isComplete: false,
    hasError: false,
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const abortRef = useRef(false);

  // Results
  const [enrichedData, setEnrichedData] = useState<Lead[]>([]);

  // History
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  // Pause/Resume
  const [pausedSession, setPausedSession] = useState<PausedSession | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  // Custom Prompts
  const [customPrompts, setCustomPrompts] = useState<CustomPrompt[]>([]);
  const [editingPrompt, setEditingPrompt] = useState<CustomPrompt | null>(null);

  // Column Mapping
  const [columnMapping, setColumnMapping] = useState<Record<string, number>>({});
  const [showColumnMapping, setShowColumnMapping] = useState(false);

  const [duplicates, setDuplicates] = useState<{ indices: number[]; values: string[]; fieldName: string }>({ indices: [], values: [], fieldName: '' });
  const [skipDuplicates, setSkipDuplicates] = useState(false);

  // Load settings and history
  useEffect(() => {
    const saved = localStorage.getItem('enrichment_api_settings');
    if (saved) {
      try { setApiSettings(JSON.parse(saved)); } catch (e) { console.error(e); }
    }
    const savedHistory = localStorage.getItem('enrichment_history');
    if (savedHistory) {
      try { setHistory(JSON.parse(savedHistory)); } catch (e) { console.error(e); }
    }
    const savedPrompts = localStorage.getItem('enrichment_custom_prompts');
    if (savedPrompts) {
      try { setCustomPrompts(JSON.parse(savedPrompts)); } catch (e) { console.error(e); }
    }
    const savedPaused = localStorage.getItem('enrichment_paused_session');
    if (savedPaused) {
      try { setPausedSession(JSON.parse(savedPaused)); } catch (e) { console.error(e); }
    }
    // Load theme
    const savedTheme = localStorage.getItem('enrichment_theme') as 'dark' | 'light' | null;
    if (savedTheme) {
      setTheme(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
    // Check onboarding
    const hasSeenOnboarding = localStorage.getItem('enrichment_onboarding_complete');
    if (!hasSeenOnboarding) {
      setTimeout(() => setShowOnboarding(true), 500);
    }
  }, []);

  // Theme toggle handler
  const toggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('enrichment_theme', next);
      document.documentElement.setAttribute('data-theme', next);
      // Use setTimeout to avoid setState during render
      setTimeout(() => showToast(`Switched to ${next} mode`, 'info'), 0);
      return next;
    });
  }, [showToast]);

  // Onboarding complete handler
  const completeOnboarding = useCallback(() => {
    localStorage.setItem('enrichment_onboarding_complete', 'true');
    setShowOnboarding(false);
    setTimeout(() => showToast('Welcome to Enrichment Studio! 🎉', 'success'), 0);
  }, [showToast]);

  // Restart tour
  const restartOnboarding = useCallback(() => {
    localStorage.removeItem('enrichment_onboarding_complete');
    setShowOnboarding(true);
    setActiveModal(null);
  }, []);

  const saveSettings = useCallback(() => {
    localStorage.setItem('enrichment_api_settings', JSON.stringify(apiSettings));
    showToast('Settings saved successfully', 'success');
    setActiveModal(null);
  }, [apiSettings, showToast]);

  const saveHistory = useCallback((entry: HistoryEntry) => {
    // Store enrichedData separately to avoid localStorage quota issues
    const historyId = entry.id;
    const enrichedDataKey = `enrichment_data_${historyId}`;

    try {
      // Save enriched data separately
      if (entry.enrichedData && entry.enrichedData.length > 0) {
        localStorage.setItem(enrichedDataKey, JSON.stringify(entry.enrichedData));
      }
    } catch (e) {
      console.warn('Could not save enrichment data to localStorage (quota exceeded)', e);
    }

    // Save history entry without enrichedData (just the metadata)
    const entryWithoutData = { ...entry, enrichedData: undefined };

    setHistory(prev => {
      // Clean up old data entries when we go over limit
      const oldEntries = prev.slice(4); // Keep last 5, remove older ones
      oldEntries.forEach(old => {
        try {
          localStorage.removeItem(`enrichment_data_${old.id}`);
        } catch (e) { /* ignore */ }
      });

      const updated = [entry, ...prev].slice(0, 5); // Keep last 5
      try {
        localStorage.setItem('enrichment_history', JSON.stringify(updated.map(e => ({ ...e, enrichedData: undefined }))));
      } catch (e) {
        console.warn('Could not save history metadata', e);
      }
      return updated;
    });
  }, []);

  // Download from history
  const downloadFromHistory = useCallback((entry: HistoryEntry) => {
    // First check in-memory state
    let dataToDownload = entry.enrichedData;

    // If not in memory, try to load from localStorage
    if (!dataToDownload || dataToDownload.length === 0) {
      try {
        const savedData = localStorage.getItem(`enrichment_data_${entry.id}`);
        if (savedData) {
          dataToDownload = JSON.parse(savedData);
        }
      } catch (e) {
        console.error('Could not load enrichment data', e);
      }
    }

    if (!dataToDownload || dataToDownload.length === 0) {
      showToast('No data available for this entry (may have been cleared)', 'warning');
      return;
    }

    const csv = Papa.unparse(dataToDownload);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `enriched_${entry.fileName}_${entry.date.replace(/[/,:\\s]/g, '-')}.csv`;
    link.click();
    showToast('Download started', 'success');
  }, [showToast]);

  // Clear history
  const clearHistory = useCallback(() => {
    // Clean up all data entries
    history.forEach(entry => {
      try {
        localStorage.removeItem(`enrichment_data_${entry.id}`);
      } catch (e) { /* ignore */ }
    });
    setHistory([]);
    localStorage.removeItem('enrichment_history');
    showToast('History cleared', 'info');
  }, [showToast, history]);

  const handleFileUpload = useCallback((file: File) => {
    setFileName(file.name);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const data = results.data as Lead[];
        const fields = results.meta.fields || [];
        setCsvData(data);
        setHeaders(fields);
        // Auto-detect column mapping
        const mapping = detectColumns(fields);
        setColumnMapping(mapping);
        // Detect duplicates by email and domain
        const emailCol = mapping.email !== -1 ? fields[mapping.email] : 'email';
        const domainCol = mapping.domain !== -1 ? fields[mapping.domain] : 'domain';
        const dupes = findDuplicates(data, [emailCol, domainCol]);
        setDuplicates(dupes);
      },
    });
  }, []);

  // Batch file upload - add multiple files to queue
  const handleBatchUpload = useCallback((files: FileList) => {
    const newBatch: BatchFile[] = [];

    Array.from(files).forEach((file) => {
      if (!file.name.toLowerCase().endsWith('.csv')) return;

      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const data = results.data as Lead[];
          const fields = results.meta.fields || [];

          newBatch.push({
            id: `${Date.now()}_${file.name}`,
            fileName: file.name,
            data,
            headers: fields,
            status: 'pending',
            rowsProcessed: 0,
          });

          // If this is the first file, set it as active
          if (newBatch.length === 1) {
            setCsvData(data);
            setHeaders(fields);
            setFileName(file.name);
            const mapping = detectColumns(fields);
            setColumnMapping(mapping);
          }

          setBatchFiles(prev => [...prev, ...newBatch.filter(f => !prev.some(pf => pf.id === f.id))]);
        },
      });
    });
  }, []);

  // Remove file from batch
  const removeBatchFile = useCallback((id: string) => {
    setBatchFiles(prev => prev.filter(f => f.id !== id));
  }, []);

  // Custom Prompts
  const saveCustomPrompt = useCallback((prompt: CustomPrompt) => {
    setCustomPrompts(prev => {
      const exists = prev.findIndex(p => p.id === prompt.id);
      let updated: CustomPrompt[];
      if (exists >= 0) {
        updated = [...prev];
        updated[exists] = prompt;
      } else {
        updated = [...prev, prompt];
      }
      localStorage.setItem('enrichment_custom_prompts', JSON.stringify(updated));
      return updated;
    });
    setEditingPrompt(null);
    setActiveModal('enrichment');
  }, []);

  const deleteCustomPrompt = useCallback((id: string) => {
    setCustomPrompts(prev => {
      const updated = prev.filter(p => p.id !== id);
      localStorage.setItem('enrichment_custom_prompts', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Pause/Resume
  const savePausedSession = useCallback((session: PausedSession | null) => {
    if (session) {
      localStorage.setItem('enrichment_paused_session', JSON.stringify(session));
    } else {
      localStorage.removeItem('enrichment_paused_session');
    }
    setPausedSession(session);
  }, []);

  const resumeSession = useCallback(() => {
    if (!pausedSession) return;
    setCsvData(pausedSession.csvData);
    setHeaders(pausedSession.headers);
    setFileName(pausedSession.fileName);
    setEnrichedData(pausedSession.enrichedData);
    setConfig(pausedSession.config);
    setStartRow((pausedSession.currentIndex + 1).toString());
    savePausedSession(null);
    setActiveModal('enrichment');
  }, [pausedSession, savePausedSession]);

  // Open enrichment modal with pre-selected task
  const openEnrichmentWithTask = useCallback((taskKey: string | null) => {
    if (taskKey) {
      setConfig(prev => ({
        ...prev,
        tasks: { ...prev.tasks, [taskKey]: true }
      }));
    }
    setPreSelectedTask(taskKey);
    setActiveModal('enrichment');
  }, []);

  // Open table view for Clay-style enrichment
  const openTableView = useCallback(() => {
    if (csvData.length === 0) {
      showToast('Please upload data first', 'warning');
      return;
    }
    setCurrentView('table');
  }, [csvData.length, showToast]);

  const addLog = useCallback((message: string, type: 'info' | 'success' | 'error' | 'warning' = 'info') => {
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setStatus(prev => ({
      ...prev,
      logs: [...prev.logs.slice(-50), { time, message, type }]
    }));
  }, []);

  // Calculate ETA - improved accuracy
  const updateEta = useCallback((currentRow: number, totalRows: number, startTimeMs: number) => {
    if (currentRow <= 0) {
      setEtaSeconds(null);
      return;
    }
    const elapsed = Date.now() - startTimeMs;
    const avgTimePerRow = elapsed / currentRow;
    const remaining = (totalRows - currentRow) * avgTimePerRow;
    // Only show ETA if we have at least 2 rows processed for better accuracy
    if (currentRow >= 2) {
      setEtaSeconds(Math.max(1, Math.round(remaining / 1000)));
    }
  }, []);

  const formatEta = (seconds: number | null): string => {
    if (seconds === null || seconds <= 0) return 'Calculating...';
    if (seconds < 60) return `~${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `~${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const runEnrichment = useCallback(async () => {
    if (csvData.length === 0) return;

    // Calculate row range
    const start = startRow ? Math.max(1, parseInt(startRow)) - 1 : 0;
    const end = endRow ? Math.min(csvData.length, parseInt(endRow)) : csvData.length;
    const dataToProcess = csvData.slice(start, end);

    if (dataToProcess.length === 0) {
      addLog('No rows to process in specified range', 'error');
      return;
    }

    setIsProcessing(true);
    abortRef.current = false;
    setCurrentView('processing');
    setStartTime(Date.now());
    setEtaSeconds(null);

    // Use existing column mapping (already set during file upload or manually adjusted)
    const colMapping = Object.keys(columnMapping).length > 0 ? columnMapping : detectColumns(headers);
    const results: Lead[] = [...csvData]; // Copy all data

    setStatus({
      currentRow: 0,
      totalRows: dataToProcess.length,
      currentTask: 'Starting...',
      logs: [],
      isComplete: false,
      hasError: false,
    });

    addLog(`Starting enrichment (rows ${start + 1} to ${end})...`, 'info');
    const processStartTime = Date.now();
    let rowsSuccessful = 0; // Tracks rows that had at least one successful operation
    let errorCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < dataToProcess.length; i++) {
      // Check for abort or pause
      if (abortRef.current) {
        if (isPaused) {
          // Save session for later
          savePausedSession({
            id: Date.now().toString(),
            fileName,
            csvData,
            headers,
            enrichedData: results,
            currentIndex: start + i,
            config,
            timestamp: new Date().toISOString(),
          });
          addLog('Session paused - you can resume later', 'warning');
        }
        break;
      }

      const actualIndex = start + i;

      // Skip if duplicate and skipDuplicates is enabled
      if (skipDuplicates && duplicates.indices.includes(actualIndex)) {
        addLog(`Row ${i + 1}: Skipped (duplicate)`, 'warning');
        skippedCount++;
        continue;
      }

      const row = { ...results[actualIndex] };
      const rowNum = i + 1;

      setStatus(prev => ({
        ...prev,
        currentRow: rowNum,
        currentTask: `Row ${rowNum}/${dataToProcess.length}`,
      }));

      updateEta(rowNum, dataToProcess.length, processStartTime);

      try {
        const getVal = (field: string): string => {
          const idx = colMapping[field];
          if (idx === -1) return '';
          return (row[headers[idx]] as string) || '';
        };

        const firstName = getVal('firstName');
        const lastName = getVal('lastName');
        const website = getVal('website') || getVal('domain');
        const domain = extractDomain(website);
        const companyName = getVal('companyName');
        const existingEmail = getVal('email');

        let rowSuccess = false; // Track if this row had any successful operation

        if (config.tasks.scrapeWebsite && website && apiSettings.firecrawlApiKey) {
          setStatus(prev => ({ ...prev, currentTask: `Row ${rowNum}: Scraping...` }));
          const content = await scrapeWebsite(apiSettings.firecrawlApiKey, website);
          if (content) {
            row['Website Content'] = content;
            addLog(`Row ${rowNum}: Scraped`, 'success');
            rowSuccess = true;
          }
          await delay(500);
        }

        if (config.tasks.emailFinding && firstName && lastName && domain && apiSettings.mailsfinderApiKey && !existingEmail) {
          setStatus(prev => ({ ...prev, currentTask: `Row ${rowNum}: Finding email...` }));
          const result = await findEmail(apiSettings.mailsfinderApiKey, firstName, lastName, domain);
          if (result.email) {
            row['Found Email'] = result.email;
            addLog(`Row ${rowNum}: Found ${result.email}`, 'success');
            rowSuccess = true;
          }
          await delay(300);
        }

        if (config.tasks.emailVerification && apiSettings.mailsfinderApiKey) {
          const emailToVerify = (row['Found Email'] as string) || existingEmail;
          if (emailToVerify && isValidEmailFormat(emailToVerify)) {
            setStatus(prev => ({ ...prev, currentTask: `Row ${rowNum}: Verifying...` }));
            const result = await verifyEmail(apiSettings.mailsfinderApiKey, emailToVerify);
            if (result.status) {
              row['Email Status'] = result.status;
              row['ESP'] = result.esp || '';
              addLog(`Row ${rowNum}: ${result.status}`, 'success');
              rowSuccess = true;
            }
            await delay(300);
          }
        }

        if (config.tasks.cleanCompanyName && companyName) {
          row['Clean Company Name'] = cleanCompanyName(companyName);
          rowSuccess = true;
        }

        if (config.tasks.companySummary && apiSettings.azureEndpoint) {
          const description = getVal('description') || (row['Website Content'] as string) || '';
          if (description || companyName) {
            setStatus(prev => ({ ...prev, currentTask: `Row ${rowNum}: Summarizing...` }));
            const prompt = `Summarize this company in 2-3 sentences:\n\nCompany: ${companyName}\nDescription: ${description}\n\nOutput ONLY the summary.`;
            const summary = await generateWithProvider(config.aiProvider, apiSettings, prompt);
            if (summary) {
              row['Company Summary'] = summary;
              rowSuccess = true;
            }
            await delay(500);
          }
        }

        if (config.tasks.generateEmailCopy && apiSettings.azureEndpoint) {
          // Combine both CSV description AND scraped website content for richer context
          const csvDescription = getVal('description') || '';
          const scrapedContent = (row['Website Content'] as string) || '';
          const description = [csvDescription, scrapedContent].filter(Boolean).join('\n\n--- Website Data ---\n\n');

          if (companyName || description) {
            setStatus(prev => ({ ...prev, currentTask: `Row ${rowNum}: Generating email...` }));

            // Get template - check if it's a custom prompt
            let templateText: string;
            if (config.promptKey.startsWith('custom_')) {
              const customId = config.promptKey.replace('custom_', '');
              const customPrompt = customPrompts.find(p => p.id === customId);
              templateText = customPrompt?.template || PROMPT_TEMPLATES.Prompt1.template;
            } else {
              const template = PROMPT_TEMPLATES[config.promptKey as keyof typeof PROMPT_TEMPLATES] || PROMPT_TEMPLATES.Prompt1;
              templateText = template.template;
            }

            let prompt = templateText
              .replace(/\{\{companyName\}\}/g, companyName)
              .replace(/\{\{description\}\}/g, description)
              .replace(/\{\{industry\}\}/g, getVal('industry'))
              .replace(/\{\{companySize\}\}/g, getVal('companySize'))
              .replace(/\{\{revenue\}\}/g, getVal('revenue'))
              .replace(/\{\{firstName\}\}/g, firstName)
              .replace(/\{\{lastName\}\}/g, lastName);

            const emailCopy = await generateWithProvider(config.aiProvider, apiSettings, prompt);
            if (emailCopy) {
              let finalCopy = emailCopy;
              if (config.opener) {
                const lines = emailCopy.split('\n');
                if (lines[0]?.toLowerCase().startsWith('hey')) {
                  lines.splice(1, 0, '', config.opener, '');
                  finalCopy = lines.join('\n');
                } else {
                  finalCopy = config.opener + '\n\n' + emailCopy;
                }
              }
              row['Email Copy'] = finalCopy;

              // Add follow-ups
              if (config.followUpCount >= 1) {
                row['Follow-up 1'] = FOLLOW_UPS[1];
              }
              if (config.followUpCount >= 2) {
                row['Follow-up 2'] = FOLLOW_UPS[2];
              }

              addLog(`Row ${rowNum}: Email generated`, 'success');
              rowSuccess = true;
            }
            await delay(500);
          }
        }

        results[actualIndex] = row;
        if (rowSuccess) rowsSuccessful++;
      } catch (error) {
        addLog(`Row ${rowNum}: Error`, 'error');
        errorCount++;
      }
    }

    setEnrichedData(results);
    setIsProcessing(false);
    setStatus(prev => ({ ...prev, isComplete: true, currentTask: 'Complete!' }));
    addLog('Done!', 'success');

    // Save to history
    const tasksRun = Object.entries(config.tasks)
      .filter(([, v]) => v)
      .map(([k]) => k);

    saveHistory({
      id: Date.now().toString(),
      date: new Date().toLocaleString(),
      fileName: fileName || 'Unknown',
      rowsProcessed: dataToProcess.length,
      tasksRun,
      successCount: rowsSuccessful,
      errorCount,
      enrichedData: results,
    });

    // Trigger confetti celebration!
    confetti({
      particleCount: 150,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#ffc700', '#ffaa00', '#ff8800', '#ffffff'],
    });
    showToast(`Enrichment complete! ${rowsSuccessful} rows processed`, 'success');

    setTimeout(() => setCurrentView('results'), 1000);
  }, [csvData, headers, config, apiSettings, addLog, fileName, saveHistory, startRow, endRow, updateEta, isPaused, savePausedSession, skipDuplicates, duplicates, customPrompts, columnMapping, showToast]);

  const downloadCSV = useCallback(() => {
    if (enrichedData.length === 0) return;
    const csv = Papa.unparse(enrichedData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `enriched_${fileName || 'data'}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  }, [enrichedData, fileName]);

  const resetApp = useCallback(() => {
    setCsvData([]);
    setHeaders([]);
    setFileName('');
    setEnrichedData([]);
    setStartRow('');
    setEndRow('');
    setStatus({ currentRow: 0, totalRows: 0, currentTask: '', logs: [], isComplete: false, hasError: false });
    setCurrentView('home');
  }, []);

  const progressPercent = status.totalRows > 0 ? Math.round((status.currentRow / status.totalRows) * 100) : 0;

  return (
    <div className="app-container">
      {/* Onboarding Tour */}
      {showOnboarding && <OnboardingTour onComplete={completeOnboarding} />}

      <header className="app-header" style={{ justifyContent: 'space-between', padding: 'var(--space-lg) var(--space-xl)' }}>
        <div style={{ width: 36 }} /> {/* Spacer */}
        <div className="app-header-pill">🏆 ENRICHMENT STUDIO</div>
        <button
          className="theme-toggle"
          onClick={toggleTheme}
          data-tour="theme"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
              <line x1="1" y1="12" x2="3" y2="12" />
              <line x1="21" y1="12" x2="23" y2="12" />
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>
      </header>

      <main className="app-main">
        {/* Home View */}
        {currentView === 'home' && (
          <div className="card-grid">
            <div className="feature-card" onClick={() => setActiveModal('settings')} data-tour="settings">
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
              <div className="feature-card-title">API Settings</div>
              <div className="feature-card-desc">Configure API credentials</div>
            </div>

            {/* Resume Session Card - only shown if there's a paused session */}
            {pausedSession && (
              <div className="feature-card active" onClick={resumeSession}>
                <span className="feature-card-badge premium">RESUME</span>
                <div className="feature-card-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                </div>
                <div className="feature-card-title">Resume Session</div>
                <div className="feature-card-desc">{pausedSession.fileName} - Row {pausedSession.currentIndex + 1}</div>
              </div>
            )}

            {/* Custom Prompts */}
            <div className="feature-card" onClick={() => setActiveModal('customPrompts')}>
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              </div>
              <div className="feature-card-title">Custom Prompts</div>
              <div className="feature-card-desc">{customPrompts.length > 0 ? `${customPrompts.length} saved` : 'Create templates'}</div>
            </div>

            <div className={`feature-card ${csvData.length > 0 ? 'active' : ''}`} onClick={() => setActiveModal('upload')} data-tour="upload">
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </div>
              <div className="feature-card-title">Upload Data</div>
              <div className="feature-card-desc">{csvData.length > 0 ? `${csvData.length} rows loaded` : 'Import CSV file'}</div>
              {csvData.length > 0 && <span className="feature-card-badge premium">✓</span>}
            </div>

            <div className={`feature-card ${csvData.length === 0 ? 'disabled' : 'active'}`} onClick={openTableView} data-tour="enrich">
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>
              </div>
              <div className="feature-card-title">Enrich Data</div>
              <div className="feature-card-desc">{csvData.length > 0 ? 'Open table view' : 'Upload data first'}</div>
              {csvData.length > 0 && <span className="feature-card-badge premium">TABLE</span>}
            </div>

            <div className="feature-card" onClick={() => openEnrichmentWithTask('emailFinding')}>
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
              </div>
              <div className="feature-card-title">Email Enrichment</div>
              <div className="feature-card-desc">Find & verify emails</div>
            </div>

            <div className="feature-card" onClick={() => openEnrichmentWithTask('scrapeWebsite')}>
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              </div>
              <div className="feature-card-title">Website Scraper</div>
              <div className="feature-card-desc">Extract data with Firecrawl</div>
            </div>

            <div className="feature-card" onClick={() => openEnrichmentWithTask('generateEmailCopy')}>
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </div>
              <div className="feature-card-title">AI Email Copy</div>
              <div className="feature-card-desc">Generate personalized emails</div>
            </div>

            <div className={`feature-card ${enrichedData.length === 0 ? 'disabled' : ''}`} onClick={() => enrichedData.length > 0 && setCurrentView('results')}>
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
                </svg>
              </div>
              <div className="feature-card-title">Download Results</div>
              <div className="feature-card-desc">{enrichedData.length > 0 ? `${enrichedData.length} rows ready` : 'No results yet'}</div>
              {enrichedData.length > 0 && <span className="feature-card-badge premium">NEW</span>}
            </div>

            <div className="feature-card" onClick={() => setCurrentView('history')} data-tour="history">
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <div className="feature-card-title">History</div>
              <div className="feature-card-desc">{history.length > 0 ? `${history.length} past runs` : 'No history yet'}</div>
            </div>

            <div className="feature-card disabled">
              <span className="feature-card-badge soon">SOON</span>
              <div className="feature-card-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" />
                </svg>
              </div>
              <div className="feature-card-title">Integrations</div>
              <div className="feature-card-desc">Connect to your CRM</div>
            </div>
          </div>
        )}

        {/* Table View (Clay-Style) */}
        {currentView === 'table' && (
          <EnrichmentTable
            data={csvData}
            headers={headers}
            apiSettings={apiSettings}
            config={config}
            customPrompts={customPrompts}
            columnMapping={columnMapping}
            onBack={() => setCurrentView('home')}
            onDataUpdate={(updatedData) => {
              setEnrichedData(updatedData);
              setCsvData(updatedData);
            }}
            showToast={showToast}
          />
        )}

        {/* History View */}
        {currentView === 'history' && (
          <div style={{ maxWidth: '640px', margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Enrichment History</h2>
              <div style={{ display: 'flex', gap: '8px' }}>
                {history.length > 0 && (
                  <button className="btn btn-ghost" onClick={clearHistory} style={{ fontSize: '0.8125rem' }}>Clear All</button>
                )}
                <button className="btn btn-secondary" onClick={() => setCurrentView('home')}>Back</button>
              </div>
            </div>

            {history.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                No enrichment history yet
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {history.map(entry => (
                  <div key={entry.id} className="feature-card" style={{ cursor: 'default', minHeight: 'auto', padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div style={{ fontWeight: 600, marginBottom: '4px' }}>{entry.fileName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{entry.date}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '0.875rem' }}>{entry.rowsProcessed} rows</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--success)' }}>{entry.successCount} success</div>
                        </div>
                        <button
                          className="btn btn-secondary"
                          onClick={() => downloadFromHistory(entry)}
                          style={{ padding: '8px 12px', fontSize: '0.75rem' }}
                          title="Download CSV"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                            <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {entry.tasksRun.map(task => (
                        <span key={task} style={{ padding: '2px 8px', background: 'var(--bg-input)', borderRadius: '4px', fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
                          {normalizeTaskName(task)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Processing View */}
        {currentView === 'processing' && (
          <div style={{ maxWidth: '560px', margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: '32px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '64px', height: '64px', marginBottom: '16px' }}>
                {isProcessing ? (
                  <div className="spinner" style={{ width: '40px', height: '40px' }} />
                ) : (
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '4px' }}>{progressPercent}%</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{status.currentTask}</p>
            </div>

            <div className="progress-container">
              <div className="progress-header">
                <span className="progress-label">
                  {status.currentRow} of {status.totalRows} rows
                </span>
                <span className="progress-value">
                  ETA: {formatEta(etaSeconds)}
                </span>
              </div>
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
            </div>

            <div className="activity-log">
              {status.logs.map((log, i) => (
                <div key={i} className={`log-entry ${log.type}`}>
                  <span className="log-time">{log.time}</span>
                  <span className="log-message">{log.message}</span>
                </div>
              ))}
            </div>

            {isProcessing && (
              <div style={{ textAlign: 'center', marginTop: '24px', display: 'flex', gap: '12px', justifyContent: 'center' }}>
                <button className="btn btn-primary" onClick={() => { setIsPaused(true); abortRef.current = true; }}>⏸ Pause</button>
                <button className="btn btn-secondary" onClick={() => { setIsPaused(false); abortRef.current = true; }}>Cancel</button>
              </div>
            )}
          </div>
        )}

        {/* Results View */}
        {currentView === 'results' && (
          <div style={{ maxWidth: '640px', margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: '32px' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '8px' }}>Enrichment Complete</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Your data is ready to download</p>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-value primary">{enrichedData.length}</div>
                <div className="stat-label">Rows</div>
              </div>
              <div className="stat-card">
                <div className="stat-value success">{status.logs.filter(l => l.type === 'success').length}</div>
                <div className="stat-label">Success</div>
              </div>
              <div className="stat-card">
                <div className="stat-value error">{status.logs.filter(l => l.type === 'error').length}</div>
                <div className="stat-label">Errors</div>
              </div>
            </div>

            {enrichedData.length > 0 && (
              <div className="preview-table-container" style={{ marginBottom: '24px' }}>
                <table className="preview-table">
                  <thead>
                    <tr>{Object.keys(enrichedData[0]).slice(0, 4).map((h, i) => <th key={i}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {enrichedData.slice(0, 3).map((row, i) => (
                      <tr key={i}>
                        {Object.keys(enrichedData[0]).slice(0, 4).map((h, j) => (
                          <td key={j}>{(row[h] as string)?.toString().slice(0, 40) || '-'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px' }}>
              <button className="btn btn-secondary btn-full" onClick={resetApp}>Start New</button>
              <button className="btn btn-primary btn-full" onClick={downloadCSV}>Download CSV</button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Dock */}
      <nav className="bottom-dock">
        <button className={`dock-item ${currentView === 'home' ? 'active' : ''}`} onClick={() => setCurrentView('home')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
          <span>Home</span>
        </button>
        <button className="dock-item" onClick={() => setActiveModal('upload')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
          <span>Data</span>
        </button>
        <button className="dock-item" onClick={() => openEnrichmentWithTask(null)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>
          <span>Enrich</span>
        </button>
        <button className={`dock-item ${currentView === 'history' ? 'active' : ''}`} onClick={() => setCurrentView('history')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
          <span>History</span>
        </button>
        <button className="dock-item" onClick={() => setActiveModal('settings')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          <span>Settings</span>
        </button>
      </nav>

      {/* Settings Modal */}
      {activeModal === 'settings' && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-panel" style={{ maxWidth: '560px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">API Settings</h3>
              <button className="modal-close" onClick={() => setActiveModal(null)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="modal-body">
              {/* Tabs */}
              <div className="settings-tabs">
                <button className={`settings-tab ${settingsTab === 'enrichment' ? 'active' : ''}`} onClick={() => setSettingsTab('enrichment')}>
                  🔌 Enrichment
                </button>
                <button className={`settings-tab ${settingsTab === 'azure' ? 'active' : ''}`} onClick={() => setSettingsTab('azure')}>
                  Azure
                </button>
                <button className={`settings-tab ${settingsTab === 'openai' ? 'active' : ''}`} onClick={() => setSettingsTab('openai')}>
                  OpenAI
                </button>
                <button className={`settings-tab ${settingsTab === 'claude' ? 'active' : ''}`} onClick={() => setSettingsTab('claude')}>
                  Claude
                </button>
                <button className={`settings-tab ${settingsTab === 'gemini' ? 'active' : ''}`} onClick={() => setSettingsTab('gemini')}>
                  Gemini
                </button>
              </div>

              {/* Helper note for AI tabs */}
              {settingsTab !== 'enrichment' && (
                <div className="settings-helper-note">
                  ℹ️ AI providers work interchangeably. Configure any one to enable AI features.
                </div>
              )}

              {/* Enrichment Tab */}
              {settingsTab === 'enrichment' && (
                <>
                  <div className="form-section">
                    <div className="form-section-title"><span className="form-section-dot" style={{ background: '#60a5fa' }}></span>Mailsfinder</div>
                    <div className="form-group">
                      <label className="form-label">API Key</label>
                      <input type="password" className="form-input" placeholder="Enter API key" value={apiSettings.mailsfinderApiKey} onChange={e => setApiSettings(prev => ({ ...prev, mailsfinderApiKey: e.target.value }))} />
                    </div>
                  </div>
                  <div className="form-section">
                    <div className="form-section-title"><span className="form-section-dot" style={{ background: '#f97316' }}></span>Firecrawl</div>
                    <div className="form-group">
                      <label className="form-label">API Key</label>
                      <input type="password" className="form-input" placeholder="Enter API key" value={apiSettings.firecrawlApiKey} onChange={e => setApiSettings(prev => ({ ...prev, firecrawlApiKey: e.target.value }))} />
                    </div>
                  </div>
                  <div className="form-section">
                    <div className="form-section-title"><span className="form-section-dot" style={{ background: '#8b5cf6' }}></span>Apollo.io</div>
                    <div className="form-group">
                      <label className="form-label">API Key</label>
                      <input type="password" className="form-input" placeholder="Enter API key for auto-detection" value={apiSettings.apolloApiKey} onChange={e => setApiSettings(prev => ({ ...prev, apolloApiKey: e.target.value }))} />
                    </div>
                  </div>
                </>
              )}

              {/* Azure Tab */}
              {settingsTab === 'azure' && (
                <div className="form-section">
                  <div className="form-section-title"><span className="form-section-dot" style={{ background: '#a78bfa' }}></span>Azure OpenAI</div>
                  <div className="form-group">
                    <label className="form-label">Endpoint</label>
                    <input type="text" className="form-input" placeholder="https://your-resource.openai.azure.com" value={apiSettings.azureEndpoint} onChange={e => setApiSettings(prev => ({ ...prev, azureEndpoint: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">API Key</label>
                    <input type="password" className="form-input" placeholder="Enter API key" value={apiSettings.azureApiKey} onChange={e => setApiSettings(prev => ({ ...prev, azureApiKey: e.target.value }))} />
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label">Deployment</label>
                      <input type="text" className="form-input" placeholder="gpt-4o-mini" value={apiSettings.azureDeployment} onChange={e => setApiSettings(prev => ({ ...prev, azureDeployment: e.target.value }))} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">API Version</label>
                      <input type="text" className="form-input" placeholder="2024-08-01-preview" value={apiSettings.azureApiVersion} onChange={e => setApiSettings(prev => ({ ...prev, azureApiVersion: e.target.value }))} />
                    </div>
                  </div>
                </div>
              )}

              {/* OpenAI Tab */}
              {settingsTab === 'openai' && (
                <div className="form-section">
                  <div className="form-section-title"><span className="form-section-dot" style={{ background: '#10b981' }}></span>OpenAI</div>
                  <div className="form-group">
                    <label className="form-label">API Key</label>
                    <input type="password" className="form-input" placeholder="sk-..." value={apiSettings.openaiApiKey} onChange={e => setApiSettings(prev => ({ ...prev, openaiApiKey: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Model</label>
                    <select className="form-input" value={apiSettings.openaiModel} onChange={e => setApiSettings(prev => ({ ...prev, openaiModel: e.target.value }))}>
                      <option value="gpt-4o-mini">gpt-4o-mini (Fast & Cheap)</option>
                      <option value="gpt-4o">gpt-4o (Best Quality)</option>
                      <option value="gpt-4-turbo">gpt-4-turbo</option>
                      <option value="gpt-3.5-turbo">gpt-3.5-turbo</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Claude Tab */}
              {settingsTab === 'claude' && (
                <div className="form-section">
                  <div className="form-section-title"><span className="form-section-dot" style={{ background: '#f59e0b' }}></span>Claude (Anthropic)</div>
                  <div className="form-group">
                    <label className="form-label">API Key</label>
                    <input type="password" className="form-input" placeholder="sk-ant-..." value={apiSettings.claudeApiKey} onChange={e => setApiSettings(prev => ({ ...prev, claudeApiKey: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Model</label>
                    <select className="form-input" value={apiSettings.claudeModel} onChange={e => setApiSettings(prev => ({ ...prev, claudeModel: e.target.value }))}>
                      <option value="claude-3-haiku-20240307">claude-3-haiku (Fast & Cheap)</option>
                      <option value="claude-3-5-sonnet-20241022">claude-3.5-sonnet (Best Quality)</option>
                      <option value="claude-3-opus-20240229">claude-3-opus (Most Capable)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Gemini Tab */}
              {settingsTab === 'gemini' && (
                <div className="form-section">
                  <div className="form-section-title"><span className="form-section-dot" style={{ background: '#3b82f6' }}></span>Google Gemini</div>
                  <div className="form-group">
                    <label className="form-label">API Key</label>
                    <input type="password" className="form-input" placeholder="AI..." value={apiSettings.geminiApiKey} onChange={e => setApiSettings(prev => ({ ...prev, geminiApiKey: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Model</label>
                    <select className="form-input" value={apiSettings.geminiModel} onChange={e => setApiSettings(prev => ({ ...prev, geminiModel: e.target.value }))}>
                      <option value="gemini-1.5-flash">gemini-1.5-flash (Fast & Cheap)</option>
                      <option value="gemini-1.5-pro">gemini-1.5-pro (Best Quality)</option>
                      <option value="gemini-2.0-flash-exp">gemini-2.0-flash-exp (Latest)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ flexDirection: 'column', gap: '12px' }}>
              <button className="btn btn-ghost btn-full" onClick={restartOnboarding} style={{ fontSize: '0.8125rem' }}>
                🎓 Restart Onboarding Tour
              </button>
              <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
                <button className="btn btn-secondary btn-full" onClick={() => setActiveModal(null)}>Cancel</button>
                <button className="btn btn-primary btn-full" onClick={saveSettings}>Save</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {activeModal === 'upload' && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-panel" style={{ maxWidth: '560px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Upload Data</h3>
              <button className="modal-close" onClick={() => setActiveModal(null)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="modal-body">
              <FileUploadZone onFileSelect={handleFileUpload} onBatchSelect={handleBatchUpload} fileName={fileName} rowCount={csvData.length} />

              {/* Batch Files List */}
              {batchFiles.length > 1 && (
                <div style={{ marginTop: '16px' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                    📦 Batch Queue ({batchFiles.length} files)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '120px', overflowY: 'auto' }}>
                    {batchFiles.map((bf, i) => (
                      <div key={bf.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-input)', borderRadius: '6px', fontSize: '0.8125rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: bf.status === 'completed' ? 'rgba(74, 222, 128, 0.2)' : bf.status === 'processing' ? 'rgba(96, 165, 250, 0.2)' : 'rgba(255, 255, 255, 0.1)', borderRadius: '4px', fontSize: '0.625rem' }}>
                            {bf.status === 'completed' ? '✓' : bf.status === 'processing' ? '⏳' : i + 1}
                          </span>
                          <span style={{ fontWeight: 500 }}>{bf.fileName}</span>
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.6875rem' }}>{bf.data.length} rows</span>
                        </div>
                        <button onClick={() => removeBatchFile(bf.id)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px', fontSize: '1rem', lineHeight: 1 }}>×</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {csvData.length > 0 && batchFiles.length <= 1 && (
                <div className="preview-table-container" style={{ marginTop: '16px' }}>
                  <table className="preview-table">
                    <thead><tr>{headers.slice(0, 5).map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
                    <tbody>
                      {csvData.slice(0, 3).map((row, i) => (
                        <tr key={i}>{headers.slice(0, 5).map((h, j) => <td key={j}>{(row[h] as string) || '-'}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: '8px' }}>
              <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setActiveModal(null)}>Cancel</button>
              {csvData.length > 0 && (
                <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => { setShowColumnMapping(true); setActiveModal('columnMapping'); }}>
                  📋 Review Mapping
                </button>
              )}
              <button className="btn btn-primary" style={{ flex: 1 }} disabled={csvData.length === 0} onClick={() => { setActiveModal(null); openEnrichmentWithTask(null); }}>
                {batchFiles.length > 1 ? `Process ${batchFiles.length} Files` : 'Continue'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Enrichment Modal */}
      {activeModal === 'enrichment' && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-panel" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Enrichment Options</h3>
              <button className="modal-close" onClick={() => setActiveModal(null)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="modal-body">
              {/* Data Range */}
              <div className="form-section">
                <div className="form-section-title">Data Range</div>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Start Row</label>
                    <input type="number" className="form-input" placeholder="1" min="1" value={startRow} onChange={e => setStartRow(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">End Row</label>
                    <input type="number" className="form-input" placeholder={csvData.length.toString() || 'All'} min="1" value={endRow} onChange={e => setEndRow(e.target.value)} />
                  </div>
                </div>
                <p className="form-help">Leave empty to process all {csvData.length} rows</p>

                {/* Duplicate Warning */}
                {duplicates.indices.length > 0 && (
                  <div style={{ marginTop: '12px', padding: '12px', background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                      <span style={{ fontSize: '1rem' }}>⚠️</span>
                      <span style={{ fontWeight: 600, color: '#fbbf24' }}>
                        {duplicates.indices.length} duplicate{duplicates.indices.length > 1 ? 's' : ''} detected
                        {duplicates.fieldName && <span style={{ fontWeight: 400, opacity: 0.8 }}> (by {duplicates.fieldName})</span>}
                      </span>
                    </div>
                    {duplicates.values.length > 0 && (
                      <div style={{ marginBottom: '10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        <span style={{ display: 'block', marginBottom: '4px' }}>Found duplicates:</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {duplicates.values.map((val, i) => (
                            <span key={i} style={{ padding: '2px 6px', background: 'rgba(251, 191, 36, 0.2)', borderRadius: '4px' }}>
                              {val}
                            </span>
                          ))}
                          {duplicates.values.length >= 10 && <span style={{ opacity: 0.6 }}>...and more</span>}
                        </div>
                      </div>
                    )}
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.875rem' }}>
                      <input type="checkbox" checked={skipDuplicates} onChange={e => setSkipDuplicates(e.target.checked)} />
                      Skip duplicate rows during processing
                    </label>
                  </div>
                )}
              </div>

              {/* Tasks */}
              <div className="form-section">
                <div className="form-section-title">Select Tasks</div>
                <div className="checkbox-grid">
                  {[
                    { key: 'scrapeWebsite', title: 'Scrape Website', desc: 'Firecrawl' },
                    { key: 'emailFinding', title: 'Find Email', desc: 'Mailsfinder' },
                    { key: 'emailVerification', title: 'Verify Email', desc: 'Mailsfinder' },
                    { key: 'cleanCompanyName', title: 'Clean Name', desc: 'Local' },
                    { key: 'companySummary', title: 'Summary', desc: 'AI' },
                    { key: 'generateEmailCopy', title: 'Email Copy', desc: 'AI' },
                  ].map(({ key, title, desc }) => (
                    <label key={key} className={`checkbox-item ${config.tasks[key as keyof typeof config.tasks] ? 'checked' : ''}`}>
                      <input type="checkbox" checked={config.tasks[key as keyof typeof config.tasks]} onChange={() => setConfig(prev => ({ ...prev, tasks: { ...prev.tasks, [key]: !prev.tasks[key as keyof typeof prev.tasks] } }))} />
                      <div className="checkbox-item-content">
                        <div className="checkbox-item-title">{title}</div>
                        <div className="checkbox-item-desc">{desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* AI Provider */}
              {(config.tasks.companySummary || config.tasks.generateEmailCopy) && (
                <div className="form-section">
                  <div className="form-section-title">AI Provider</div>
                  <div className="checkbox-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {Object.entries(AI_PROVIDERS).map(([key, { name, icon }]) => (
                      <label key={key} className={`checkbox-item ${config.aiProvider === key ? 'checked' : ''}`} style={{ padding: '10px' }}>
                        <input type="radio" name="aiProvider" checked={config.aiProvider === key} onChange={() => setConfig(prev => ({ ...prev, aiProvider: key as 'azure' | 'openai' | 'claude' | 'gemini' }))} />
                        <div className="checkbox-item-content" style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '1.25rem' }}>{icon}</div>
                          <div className="checkbox-item-desc">{name}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Email Options */}
              {config.tasks.generateEmailCopy && (
                <div className="form-section">
                  <div className="form-section-title">Email Options</div>
                  <div className="form-group">
                    <label className="form-label">Prompt Template</label>
                    <select className="form-select form-input" value={config.promptKey} onChange={e => setConfig(prev => ({ ...prev, promptKey: e.target.value }))}>
                      <optgroup label="Built-in Templates">
                        {Object.entries(PROMPT_TEMPLATES).map(([key, val]) => (
                          <option key={key} value={key}>{val.name}</option>
                        ))}
                      </optgroup>
                      {customPrompts.length > 0 && (
                        <optgroup label="Custom Prompts">
                          {customPrompts.map(prompt => (
                            <option key={`custom_${prompt.id}`} value={`custom_${prompt.id}`}>{prompt.name}</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label">Opener</label>
                      <select className="form-select form-input" value={config.opener} onChange={e => setConfig(prev => ({ ...prev, opener: e.target.value }))}>
                        {Object.entries(OPENERS).map(([key, val]) => (
                          <option key={key} value={val}>{key}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Follow-ups</label>
                      <select className="form-select form-input" value={config.followUpCount} onChange={e => setConfig(prev => ({ ...prev, followUpCount: parseInt(e.target.value) }))}>
                        <option value={0}>No follow-ups</option>
                        <option value={1}>1 follow-up</option>
                        <option value={2}>2 follow-ups</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary btn-full" onClick={() => setActiveModal(null)}>Cancel</button>
              <button className="btn btn-primary btn-full" disabled={csvData.length === 0 || !Object.values(config.tasks).some(v => v)} onClick={() => { setActiveModal(null); runEnrichment(); }}>
                Run Enrichment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Prompts Modal */}
      {activeModal === 'customPrompts' && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-panel" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editingPrompt ? 'Edit Prompt' : 'Custom Prompts'}</h3>
              <button className="modal-close" onClick={() => { setEditingPrompt(null); setActiveModal(null); }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="modal-body">
              {editingPrompt ? (
                <div>
                  <div className="form-group">
                    <label className="form-label">Prompt Name</label>
                    <input type="text" className="form-input" value={editingPrompt.name} onChange={e => setEditingPrompt({ ...editingPrompt, name: e.target.value })} placeholder="My Custom Prompt" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Template</label>
                    <textarea className="form-input" rows={10} value={editingPrompt.template} onChange={e => setEditingPrompt({ ...editingPrompt, template: e.target.value })} placeholder="Your prompt template. Use {{companyName}}, {{firstName}}, {{description}} as variables." style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }} />
                  </div>
                  <p className="form-help">Variables: {"{{companyName}}, {{firstName}}, {{lastName}}, {{description}}, {{industry}}, {{companySize}}, {{revenue}}"}</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {customPrompts.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>No custom prompts yet</div>
                  ) : (
                    customPrompts.map(prompt => (
                      <div key={prompt.id} className="feature-card" style={{ cursor: 'default', minHeight: 'auto', padding: '12px 16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 600 }}>{prompt.name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{prompt.template.slice(0, 60)}...</div>
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="btn btn-secondary" style={{ padding: '4px 8px', fontSize: '0.75rem' }} onClick={() => setEditingPrompt(prompt)}>Edit</button>
                            <button className="btn btn-secondary" style={{ padding: '4px 8px', fontSize: '0.75rem' }} onClick={() => deleteCustomPrompt(prompt.id)}>×</button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
            <div className="modal-footer">
              {editingPrompt ? (
                <>
                  <button className="btn btn-secondary btn-full" onClick={() => setEditingPrompt(null)}>Back</button>
                  <button className="btn btn-primary btn-full" onClick={() => saveCustomPrompt(editingPrompt)}>Save</button>
                </>
              ) : (
                <>
                  <button className="btn btn-secondary btn-full" onClick={() => setActiveModal(null)}>Close</button>
                  <button className="btn btn-primary btn-full" onClick={() => setEditingPrompt({ id: Date.now().toString(), name: '', template: '', createdAt: new Date().toISOString() })}>+ New Prompt</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Column Mapping Modal */}
      {activeModal === 'columnMapping' && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-panel" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Column Mapping</h3>
              <button className="modal-close" onClick={() => setActiveModal(null)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="modal-body">
              <p style={{ color: 'var(--text-muted)', marginBottom: '16px', fontSize: '0.875rem' }}>
                We auto-detected your column mappings. Review and adjust if needed.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {REQUIRED_FIELDS.map(field => {
                  const currentMapping = columnMapping[field.key];
                  const isUnmapped = currentMapping === -1 || currentMapping === undefined;
                  const isMissing = field.required && isUnmapped;
                  return (
                    <div key={field.key} className="form-group" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <label className="form-label" style={{ marginBottom: 0 }}>{field.label}</label>
                        {field.required && <span style={{ fontSize: '0.625rem', padding: '2px 6px', background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', borderRadius: '4px' }}>Required</span>}
                        {isMissing && <span style={{ fontSize: '0.625rem', color: '#fbbf24' }}>⚠ Not mapped</span>}
                      </div>
                      <select
                        className="form-select form-input"
                        value={currentMapping !== undefined && currentMapping !== -1 ? currentMapping : ''}
                        onChange={e => {
                          const val = e.target.value === '' ? -1 : parseInt(e.target.value);
                          setColumnMapping(prev => ({ ...prev, [field.key]: val }));
                        }}
                        style={{ borderColor: isMissing ? '#fbbf24' : undefined }}
                      >
                        <option value="">-- Not mapped --</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              {/* Show sample data preview */}
              {csvData.length > 0 && (
                <div style={{ marginTop: '20px' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>Sample data preview (first row):</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', fontSize: '0.75rem' }}>
                    {REQUIRED_FIELDS.filter(f => columnMapping[f.key] !== -1 && columnMapping[f.key] !== undefined).map(field => (
                      <div key={field.key} style={{ background: 'var(--bg-input)', padding: '8px', borderRadius: '6px' }}>
                        <div style={{ color: 'var(--text-muted)' }}>{field.label}</div>
                        <div style={{ fontWeight: 500 }}>{csvData[0]?.[headers[columnMapping[field.key]]] as string || '-'}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary btn-full" onClick={() => setActiveModal('upload')}>Back</button>
              <button className="btn btn-primary btn-full" onClick={() => { setActiveModal(null); openEnrichmentWithTask(null); }}>
                Continue to Enrichment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FileUploadZone({ onFileSelect, onBatchSelect, fileName, rowCount }: { onFileSelect: (file: File) => void; onBatchSelect?: (files: FileList) => void; fileName: string; rowCount: number }) {
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    if (files.length > 1 && onBatchSelect) {
      onBatchSelect(files);
    } else if (files[0]?.name.toLowerCase().endsWith('.csv')) {
      onFileSelect(files[0]);
    }
  };

  return (
    <div
      className={`upload-zone ${isDragOver ? 'dragover' : ''} ${fileName ? 'has-file' : ''}`}
      onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={e => { e.preventDefault(); setIsDragOver(false); handleFiles(e.dataTransfer.files); }}
      onClick={() => inputRef.current?.click()}
    >
      <input ref={inputRef} type="file" accept=".csv" multiple onChange={e => handleFiles(e.target.files)} style={{ display: 'none' }} />
      <svg className="upload-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
      </svg>
      {fileName ? (
        <>
          <div className="upload-title">{fileName}</div>
          <div className="upload-subtitle">{rowCount} rows • Click to change or add more files</div>
        </>
      ) : (
        <>
          <div className="upload-title">Drop your CSV here</div>
          <div className="upload-subtitle">or click to browse • Select multiple for batch</div>
        </>
      )}
    </div>
  );
}

function delay(ms: number) { return new Promise(r => setTimeout(r, ms)); }
