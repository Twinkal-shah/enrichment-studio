/**
 * Lead Enrichment & Email Automation Script
 * 
 * Google Apps Script for comprehensive lead enrichment including:
 * 1. Website scraping via Firecrawl
 * 2. Email finding & verification via Mailsfinder
 * 3. AI-powered email copy generation via Azure OpenAI
 * 4. Multiple prompt templates and openers
 */

// ============================================
// OPENERS & PROMPT TEMPLATES
// ============================================

const OPENERS = {
  "No Custom Opener": "",
  "Clean & High-Status": "Been mapping some signals lately —",
  "I See The Pull": "Saw some movement on my side —",
  "Ultra-Operator": "Your name came up on my end —",
  "Exclusive Deal-Flow": "Been curating a few matches this week —",
  "Premium Minimal": "Got a signal that fits you —"
};

const PROMPT_TEMPLATES = {
  "Prompt1": { 
    name: "Company-Based Connector Insight", 
    template: `You are a copywriter writing cold emails. Based on the company data provided, generate a connector-style email.

COMPANY DATA:
Company Name: {{companyName}}
Company Description: {{description}}
Industry: {{industry}}
Company Size: {{companySize}}
Annual Revenue: {{revenue}}
Contact First Name: {{firstName}}

You must return exactly this format:
Hey {{firstName}}—

Noticed [clean_company_name] helps [job_titles] at [company_type] — I know a few who [pain_description].

Worth intro'ing you?

Rules:
- START with "Hey [firstName]—" (use the first name provided, with an em dash after)
- [clean_company_name] = company name WITHOUT "LLC," "Inc.," "Corp," "Ltd" Use the abbreviation someone who works there might use.
- [job_titles] = real titles only: "CFOs," "store managers," "IT directors" 
- [company_type] = specific type: "mid-sized law firms," "Series A startups," "regional banks"
- [pain_description] = how they complain: "waste hours on," "lose money when," "can't find" - DERIVE THIS FROM THE COMPANY DESCRIPTION
- NO corporate speak: avoid "solutions," "leverage," "optimize," "streamline," "platform"
- ADD BLANK LINES between each part of the email for readability
- Write like the buyer would complain to a friend

Output ONLY the email copy, nothing else. Make sure there are blank lines between paragraphs.` 
  },
  "Prompt2": { 
    name: "Market Conversations", 
    template: `You are a copywriter writing cold emails. Based on the company data provided, generate a connector-style email.

COMPANY DATA:
Company Name: {{companyName}}
Company Description: {{description}}
Industry: {{industry}}
Company Size: {{companySize}}
Annual Revenue: {{revenue}}
Contact First Name: {{firstName}}

Based on this data, identify:
- The Dream ICP (who does this company serve?)
- The Pain They Solve (what problems do their customers have?)

You must return exactly this format:
Hey {{firstName}}—

Figured I'd reach out — I talk to a lot of [dreamICP] and they keep saying they [painTheySolve].

Thought you two should connect.

Let me know if you want an intro.

Output ONLY the email copy, nothing else. Make sure there are blank lines between paragraphs.` 
  },
  "Prompt3": { 
    name: "I'm Around Them Daily", 
    template: `You are a copywriter writing cold emails. Based on the company data provided, generate a connector-style email.

COMPANY DATA:
Company Name: {{companyName}}
Company Description: {{description}}
Industry: {{industry}}
Company Size: {{companySize}}
Annual Revenue: {{revenue}}
Contact First Name: {{firstName}}

You must return exactly this format:
Hey {{firstName}}—

Figured I'd reach out — I'm around [dreamICP] daily and they keep saying they [painTheySolve].

Worth intro'ing you?

Output ONLY the email copy, nothing else. Make sure there are blank lines between paragraphs.` 
  },
  "Prompt4": { 
    name: "Saw Some Movement (Deal-Flow)", 
    template: `You are a copywriter writing cold emails. Based on the company data provided, generate a connector-style email.

COMPANY DATA:
Company Name: {{companyName}}
Company Description: {{description}}
Industry: {{industry}}
Company Size: {{companySize}}
Annual Revenue: {{revenue}}
Contact First Name: {{firstName}}

You must return exactly this format:
Hey {{firstName}}—

Saw some movement on my side —

Figured I'd reach out — I'm around [dreamICP] daily and they keep saying they [painTheySolve].

Can plug you into the deal flow if you want.

Output ONLY the email copy, nothing else. Make sure there are blank lines between paragraphs.` 
  },
  "Prompt5": { 
    name: "Your Name Came Up (Ultra-Operator)", 
    template: `You are a copywriter writing cold emails. Based on the company data provided, generate a connector-style email.

COMPANY DATA:
Company Name: {{companyName}}
Company Description: {{description}}
Industry: {{industry}}
Company Size: {{companySize}}
Annual Revenue: {{revenue}}
Contact First Name: {{firstName}}

You must return exactly this format:
Hey {{firstName}}—

Your name came up on my end —

Figured I'd reach out — I'm around [dreamICP] daily and they keep saying they [painTheySolve].

Can plug you into the deal flow if you want.

Output ONLY the email copy, nothing else. Make sure there are blank lines between paragraphs.` 
  },
  "Prompt6": { 
    name: "Got a Signal (Most Premium)", 
    template: `You are a copywriter writing cold emails. Based on the company data provided, generate a connector-style email.

COMPANY DATA:
Company Name: {{companyName}}
Company Description: {{description}}
Industry: {{industry}}
Company Size: {{companySize}}
Annual Revenue: {{revenue}}
Contact First Name: {{firstName}}

You must return exactly this format:
Hey {{firstName}}—

Got a signal that fits you —

Figured I'd reach out — I'm around [dreamICP] daily and they keep saying they [painTheySolve].

Worth a quick intro?

Output ONLY the email copy, nothing else. Make sure there are blank lines between paragraphs.` 
  }
};

const FOLLOW_UPS = {
  1: "Worth intro?",
  2: "Is this something you're looking at right now? Either way, wishing you the best."
};

// ============================================
// MENU & INITIALIZATION
// ============================================

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('Email Automation')
    .addItem('Settings', 'showSettings')
    .addSeparator()
    .addItem('Scrape Websites', 'scrapeWebsites')
    .addItem('Lead Enrichment', 'showEnrichmentModal')
    .addToUi();
}

function onInstall(e) {
  onOpen(e);
}

// ============================================
// SETTINGS MANAGEMENT
// ============================================

function showSettings() {
  const html = HtmlService.createHtmlOutputFromFile('SettingsModal')
    .setWidth(580)
    .setHeight(750);
  SpreadsheetApp.getUi().showModalDialog(html, 'API Settings');
}

function saveSettings(settings) {
  const props = PropertiesService.getUserProperties();
  props.setProperties({
    'MAILSFINDER_API_KEY': settings.mailsfinderApiKey || '',
    'FIRECRAWL_API_KEY': settings.firecrawlApiKey || '',
    'AZURE_ENDPOINT': settings.azureEndpoint || '',
    'AZURE_API_KEY': settings.azureApiKey || '',
    'AZURE_DEPLOYMENT': settings.azureDeployment || '',
    'AZURE_API_VERSION': settings.azureApiVersion || '2024-08-01-preview'
  });
  return { success: true };
}

function getSettings() {
  const props = PropertiesService.getUserProperties();
  return {
    mailsfinderApiKey: props.getProperty('MAILSFINDER_API_KEY') || '',
    firecrawlApiKey: props.getProperty('FIRECRAWL_API_KEY') || '',
    azureEndpoint: props.getProperty('AZURE_ENDPOINT') || '',
    azureApiKey: props.getProperty('AZURE_API_KEY') || '',
    azureDeployment: props.getProperty('AZURE_DEPLOYMENT') || '',
    azureApiVersion: props.getProperty('AZURE_API_VERSION') || '2024-08-01-preview'
  };
}

// ============================================
// ENRICHMENT MODAL
// ============================================

function showEnrichmentModal() {
  const html = HtmlService.createHtmlOutputFromFile('EnrichmentModal')
    .setWidth(620)
    .setHeight(680);
  SpreadsheetApp.getUi().showModalDialog(html, 'Lead Enrichment');
}

// ============================================
// MAIN ENRICHMENT ORCHESTRATOR
// ============================================

function runLeadEnrichment(config) {
  const settings = getSettings();
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const data = sheet.getDataRange().getValues();
  
  if (data.length < 2) {
    return { success: false, message: 'No data found in sheet!' };
  }
  
  const headers = data[0].map(h => h.toString().toLowerCase().trim());
  
  // Determine row range
  let startRow = config.startRow > 1 ? config.startRow : 2;
  let endRow = config.endRow > 1 ? config.endRow : data.length;
  
  // Validate range
  if (startRow > data.length) startRow = 2;
  if (endRow > data.length) endRow = data.length;
  if (startRow > endRow) startRow = endRow;
  
  // Auto-detect columns (expanded variations for flexibility)
  const cols = {
    firstName: findColumnIndex(headers, [
      'first name', 'first_name', 'firstname', 'first', 'fname', 'given name', 'given_name', 
      'contact first name', 'contact_first_name', 'lead first name', 'person first name'
    ]),
    lastName: findColumnIndex(headers, [
      'last name', 'last_name', 'lastname', 'last', 'lname', 'surname', 'family name', 
      'family_name', 'contact last name', 'contact_last_name', 'lead last name', 'person last name'
    ]),
    email: findColumnIndex(headers, [
      'email', 'email address', 'email_address', 'emailaddress', 'e-mail', 'mail', 
      'contact email', 'contact_email', 'work email', 'work_email', 'business email', 
      'lead email', 'person email', 'primary email', 'email id'
    ]),
    domain: findColumnIndex(headers, [
      'domain', 'company domain', 'company_domain', 'companydomain', 'website domain', 
      'web domain', 'business domain', 'org domain', 'organization domain', 'email domain'
    ]),
    website: findColumnIndex(headers, [
      'website', 'url', 'company website', 'company_website', 'companywebsite', 'web url', 
      'site', 'site url', 'homepage', 'home page', 'company url', 'company_url', 'web address', 
      'website url', 'website_url', 'link', 'company link', 'webpage', 'web page'
    ]),
    companyName: findColumnIndex(headers, [
      'company name', 'company_name', 'companyname', 'company', 'organization', 'org', 
      'organisation', 'org name', 'organization name', 'organisation name', 'business name', 
      'business', 'employer', 'account name', 'account', 'firm', 'firm name', 'corp', 'corporation'
    ]),
    industry: findColumnIndex(headers, [
      'industry', 'sector', 'vertical', 'market', 'business type', 'business_type', 
      'company industry', 'company_industry', 'industry type', 'industry_type', 'category', 
      'company sector', 'business sector', 'niche', 'segment', 'market segment'
    ]),
    description: findColumnIndex(headers, [
      'company description', 'company_description', 'description', 'about', 'about company', 
      'about_company', 'company about', 'overview', 'company overview', 'company_overview', 
      'summary', 'company summary', 'bio', 'company bio', 'profile', 'company profile', 
      'business description', 'org description', 'what they do', 'tagline', 'mission',
      'website content', 'website_content', 'scraped content', 'scraped_content', 
      'content_website', 'scraped website', 'web content', 'page content', 'scraped data', 
      'website data', 'site content', 'crawled content', 'extracted content', 'firecrawl content'
    ]),
    companySize: findColumnIndex(headers, [
      'company size', 'company_size', 'companysize', 'size', 'employees', 'employee count', 
      'employee_count', 'employeecount', 'headcount', 'head count', 'head_count', 'staff count', 
      'team size', 'team_size', 'num employees', 'number of employees', '# employees', 
      'employee range', 'company headcount', 'org size', 'organization size', 'workforce size'
    ]),
    revenue: findColumnIndex(headers, [
      'revenue', 'annual revenue', 'annual_revenue', 'annualrevenue', 'company revenue', 
      'company_revenue', 'yearly revenue', 'sales', 'annual sales', 'turnover', 'income', 
      'annual income', 'revenue range', 'estimated revenue', 'est revenue', 'arr', 
      'annual recurring revenue', 'total revenue', 'gross revenue'
    ])
  };
  
  // AI Semantic Detection for unmatched columns
  const unmatchedFields = Object.keys(cols).filter(key => cols[key] === -1);
  if (unmatchedFields.length > 0 && settings.azureEndpoint && settings.azureApiKey) {
    const aiMappings = detectColumnsWithAI(headers, unmatchedFields, settings);
    if (aiMappings) {
      for (const field of unmatchedFields) {
        if (aiMappings[field] !== undefined && aiMappings[field] !== -1) {
          cols[field] = aiMappings[field];
          Logger.log('AI detected: ' + field + ' → column ' + aiMappings[field] + ' (' + headers[aiMappings[field]] + ')');
        }
      }
    }
  }
  
  let processed = 0;
  let errors = 0;
  
  // Create output columns as needed
  const outputCols = createOutputColumns(sheet, headers, config);
  
  // Process each row
  for (let i = startRow - 1; i < endRow; i++) {
    const rowNum = i + 1;
    const rowData = data[i];
    
    try {
      // Task: Scrape Website (Firecrawl)
      if (config.tasks.scrapeWebsite) {
        runScrapeWebsite(sheet, rowNum, rowData, cols, outputCols, settings);
      }
      
      // Task: Email Finding
      if (config.tasks.emailFinding) {
        runEmailFinding(sheet, rowNum, rowData, cols, outputCols, settings);
      }
      
      // Task: Email Verification
      if (config.tasks.emailVerification) {
        runEmailVerification(sheet, rowNum, rowData, cols, outputCols, settings);
      }
      
      // Task: Clean Company Name
      if (config.tasks.cleanCompanyName) {
        runCleanCompanyName(sheet, rowNum, rowData, cols, outputCols);
      }
      
      // Task: Company Summary (requires scraped content)
      if (config.tasks.companySummary) {
        runCompanySummary(sheet, rowNum, rowData, cols, outputCols, settings);
      }
      
      // Task: Generate Email Copy
      if (config.tasks.generateEmailCopy) {
        runGenerateEmailCopy(sheet, rowNum, rowData, cols, outputCols, config, settings);
      }
      
      processed++;
    } catch (error) {
      Logger.log('Error processing row ' + rowNum + ': ' + error.message);
      errors++;
    }
    
    // Rate limiting
    Utilities.sleep(300);
  }
  
  // Add follow-ups if requested (only for specified row range)
  if (config.tasks.generateEmailCopy && config.followUpCount > 0) {
    addFollowUpColumns(sheet, headers, config.followUpCount, outputCols, startRow, endRow);
  }
  
  return { 
    success: true, 
    message: 'Processed ' + processed + ' rows! (' + errors + ' errors)' 
  };
}

// ============================================
// CREATE OUTPUT COLUMNS
// ============================================

function createOutputColumns(sheet, headers, config) {
  const outputCols = {};
  let nextCol = headers.length;
  
  if (config.tasks.scrapeWebsite) {
    outputCols.websiteContent = findOrCreateColumn(sheet, headers, ['website content', 'website_content', 'scraped content'], 'Website Content', nextCol++);
  }
  
  if (config.tasks.emailFinding) {
    outputCols.foundEmail = findOrCreateColumn(sheet, headers, ['found email', 'found_email'], 'Found Email', nextCol++);
  }
  
  if (config.tasks.emailVerification) {
    outputCols.emailStatus = findOrCreateColumn(sheet, headers, ['email status', 'email_status'], 'Email Status', nextCol++);
    outputCols.esp = findOrCreateColumn(sheet, headers, ['esp', 'mail provider'], 'ESP', nextCol++);
  }
  
  if (config.tasks.cleanCompanyName) {
    outputCols.cleanCompanyName = findOrCreateColumn(sheet, headers, ['clean company name', 'clean_company_name'], 'Clean Company Name', nextCol++);
  }
  
  if (config.tasks.companySummary) {
    outputCols.companySummary = findOrCreateColumn(sheet, headers, ['company summary', 'company_summary'], 'Company Summary', nextCol++);
  }
  
  if (config.tasks.generateEmailCopy) {
    outputCols.emailCopy = findOrCreateColumn(sheet, headers, ['email copy', 'email_copy', 'generated email'], 'Email Copy', nextCol++);
  }
  
  return outputCols;
}

function findOrCreateColumn(sheet, headers, possibleNames, newName, defaultCol) {
  const existingCol = findColumnIndex(headers, possibleNames);
  if (existingCol !== -1) {
    return existingCol;
  }
  
  // Create new column
  sheet.getRange(1, defaultCol + 1).setValue(newName);
  formatHeaderCell(sheet, 1, defaultCol + 1);
  return defaultCol;
}

// ============================================
// TASK: SCRAPE WEBSITE (FIRECRAWL)
// ============================================

function runScrapeWebsite(sheet, rowNum, rowData, cols, outputCols, settings) {
  if (!settings.firecrawlApiKey) return;
  
  // Skip if already scraped
  const existingContent = sheet.getRange(rowNum, outputCols.websiteContent + 1).getValue();
  if (existingContent && existingContent.toString().trim() !== '') return;
  
  // Get website URL
  let websiteUrl = '';
  if (cols.website !== -1 && rowData[cols.website]) {
    websiteUrl = rowData[cols.website].toString().trim();
  } else if (cols.domain !== -1 && rowData[cols.domain]) {
    websiteUrl = rowData[cols.domain].toString().trim();
  }
  
  if (!websiteUrl) return;
  
  const content = callFirecrawlScrape(settings.firecrawlApiKey, websiteUrl);
  
  if (content) {
    // Truncate if too long (max 5000 chars for spreadsheet)
    const truncated = content.length > 5000 ? content.substring(0, 5000) + '...' : content;
    sheet.getRange(rowNum, outputCols.websiteContent + 1).setValue(truncated);
  }
  
  // Rate limiting for Firecrawl
  Utilities.sleep(700);
}

// ============================================
// TASK: EMAIL FINDING
// ============================================

function runEmailFinding(sheet, rowNum, rowData, cols, outputCols, settings) {
  if (!settings.mailsfinderApiKey) return;
  
  // Skip if already has found email
  const existingFoundEmail = sheet.getRange(rowNum, outputCols.foundEmail + 1).getValue();
  if (existingFoundEmail && existingFoundEmail.toString().trim() !== '') return;
  
  // Skip if original email exists
  if (cols.email !== -1) {
    const existingEmail = rowData[cols.email];
    if (existingEmail && existingEmail.toString().trim() !== '') return;
  }
  
  if (cols.firstName === -1 || cols.lastName === -1) return;
  
  const firstName = rowData[cols.firstName];
  const lastName = rowData[cols.lastName];
  
  if (!firstName || !lastName) return;
  
  // Get domain
  let domain = '';
  if (cols.domain !== -1 && rowData[cols.domain]) {
    domain = extractDomain(rowData[cols.domain].toString());
  } else if (cols.website !== -1 && rowData[cols.website]) {
    domain = extractDomain(rowData[cols.website].toString());
  }
  
  if (!domain) return;
  
  const result = callMailsfinderFindEmail(settings.mailsfinderApiKey, firstName.toString(), lastName.toString(), domain);
  
  if (result && result.email) {
    sheet.getRange(rowNum, outputCols.foundEmail + 1).setValue(result.email);
  }
}

function callMailsfinderFindEmail(apiKey, firstName, lastName, domain) {
  const url = 'https://server.mailsfinder.com/api/access-key/email/findEmail';
  
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + apiKey },
      payload: JSON.stringify({ first_name: firstName, last_name: lastName, domain: domain }),
      muteHttpExceptions: true
    });
    
    if (response.getResponseCode() !== 200) return null;
    
    const result = JSON.parse(response.getContentText());
    return result.data || result;
  } catch (error) {
    Logger.log('FindEmail error: ' + error.message);
    return null;
  }
}

// ============================================
// TASK: EMAIL VERIFICATION
// ============================================

function runEmailVerification(sheet, rowNum, rowData, cols, outputCols, settings) {
  if (!settings.mailsfinderApiKey) return;
  
  // Get email to verify
  let emailToVerify = '';
  
  // First check found email column
  if (outputCols.foundEmail !== undefined) {
    const foundEmail = sheet.getRange(rowNum, outputCols.foundEmail + 1).getValue();
    if (foundEmail) emailToVerify = foundEmail.toString().trim();
  }
  
  // If no found email, check original email column
  if (!emailToVerify && cols.email !== -1 && rowData[cols.email]) {
    emailToVerify = rowData[cols.email].toString().trim();
  }
  
  if (!emailToVerify || !isValidEmailFormat(emailToVerify)) return;
  
  // Skip if already verified
  const existingStatus = sheet.getRange(rowNum, outputCols.emailStatus + 1).getValue();
  if (existingStatus && existingStatus.toString().trim() !== '') return;
  
  const result = callMailsfinderVerifyEmail(settings.mailsfinderApiKey, emailToVerify);
  
  if (result) {
    sheet.getRange(rowNum, outputCols.emailStatus + 1).setValue(result.status || 'Unknown');
    sheet.getRange(rowNum, outputCols.esp + 1).setValue(result.esp || '');
    colorCodeStatus(sheet, rowNum, outputCols.emailStatus + 1, result.status);
  }
}

function callMailsfinderVerifyEmail(apiKey, email) {
  const url = 'https://server.mailsfinder.com/api/access-key/email/verifyEmail';
  
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + apiKey },
      payload: JSON.stringify({ email: email }),
      muteHttpExceptions: true
    });
    
    if (response.getResponseCode() !== 200) return null;
    
    const result = JSON.parse(response.getContentText());
    return result.data || result;
  } catch (error) {
    Logger.log('VerifyEmail error: ' + error.message);
    return null;
  }
}

// ============================================
// TASK: CLEAN COMPANY NAME
// ============================================

function runCleanCompanyName(sheet, rowNum, rowData, cols, outputCols) {
  if (cols.companyName === -1) return;
  
  const companyName = rowData[cols.companyName];
  if (!companyName) return;
  
  // Skip if already cleaned
  const existingClean = sheet.getRange(rowNum, outputCols.cleanCompanyName + 1).getValue();
  if (existingClean && existingClean.toString().trim() !== '') return;
  
  const cleanName = cleanCompanyName(companyName.toString());
  sheet.getRange(rowNum, outputCols.cleanCompanyName + 1).setValue(cleanName);
}

function cleanCompanyName(name) {
  if (!name) return '';
  
  // Remove common suffixes
  const suffixes = [
    /,?\s*(Inc\.?|Incorporated)$/i,
    /,?\s*(LLC|L\.L\.C\.)$/i,
    /,?\s*(Ltd\.?|Limited)$/i,
    /,?\s*(Corp\.?|Corporation)$/i,
    /,?\s*(Co\.?|Company)$/i,
    /,?\s*(P\.?L\.?C\.?)$/i,
    /,?\s*(LLP|L\.L\.P\.)$/i,
    /,?\s*(GmbH)$/i,
    /,?\s*(AG)$/i,
    /,?\s*(S\.?A\.?)$/i,
    /,?\s*(Pty\.?\s*Ltd\.?)$/i
  ];
  
  let cleaned = name.trim();
  
  for (const suffix of suffixes) {
    cleaned = cleaned.replace(suffix, '');
  }
  
  return cleaned.trim();
}

// ============================================
// TASK: COMPANY SUMMARY
// ============================================

function runCompanySummary(sheet, rowNum, rowData, cols, outputCols, settings) {
  if (!settings.azureEndpoint || !settings.azureApiKey) return;
  
  // Skip if already has summary
  const existingSummary = sheet.getRange(rowNum, outputCols.companySummary + 1).getValue();
  if (existingSummary && existingSummary.toString().trim() !== '') return;
  
  // Get company description or website content
  let content = '';
  if (cols.description !== -1 && rowData[cols.description]) {
    content = rowData[cols.description].toString();
  }
  
  // Also get company name for context
  let companyName = '';
  if (cols.companyName !== -1 && rowData[cols.companyName]) {
    companyName = rowData[cols.companyName].toString();
  }
  
  if (!content && !companyName) return;
  
  const prompt = `Summarize this company in 2-3 sentences. Focus on what they do, who they serve, and their key value proposition.

Company Name: ${companyName}
Company Description/Content: ${content}

Output ONLY the summary, nothing else.`;
  
  const summary = callAzureOpenAI(settings, prompt);
  
  if (summary) {
    sheet.getRange(rowNum, outputCols.companySummary + 1).setValue(summary);
  }
}

// ============================================
// TASK: GENERATE EMAIL COPY
// ============================================

function runGenerateEmailCopy(sheet, rowNum, rowData, cols, outputCols, config, settings) {
  if (!settings.azureEndpoint || !settings.azureApiKey) return;
  
  // Skip if already has email copy
  const existingCopy = sheet.getRange(rowNum, outputCols.emailCopy + 1).getValue();
  if (existingCopy && existingCopy.toString().trim() !== '') return;
  
  // Gather data for prompt
  const companyName = cols.companyName !== -1 ? (rowData[cols.companyName] || '') : '';
  const industry = cols.industry !== -1 ? (rowData[cols.industry] || '') : '';
  const companySize = cols.companySize !== -1 ? (rowData[cols.companySize] || '') : '';
  const revenue = cols.revenue !== -1 ? (rowData[cols.revenue] || '') : '';
  const firstName = cols.firstName !== -1 ? (rowData[cols.firstName] || '') : '';
  
  // Get description - prioritize scraped website content if available
  let description = '';
  
  // Check for scraped website content column first
  if (outputCols.websiteContent !== undefined) {
    const scrapedContent = sheet.getRange(rowNum, outputCols.websiteContent + 1).getValue();
    if (scrapedContent && scrapedContent.toString().trim() !== '') {
      description = scrapedContent.toString().trim();
    }
  }
  
  // Fall back to existing description column if no scraped content
  if (!description && cols.description !== -1 && rowData[cols.description]) {
    description = rowData[cols.description].toString();
  }
  
  // Also check for "Website Content" column that may have been created separately
  if (!description) {
    const websiteContentCol = findColumnIndex(
      sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => h.toString().toLowerCase().trim()),
      [
        'website content', 'website_content', 'scraped content', 'scraped_content', 
        'content_website', 'scraped website', 'web content', 'page content', 'scraped data', 
        'website data', 'site content', 'crawled content', 'extracted content', 'firecrawl content'
      ]
    );
    if (websiteContentCol !== -1) {
      const scrapedContent = sheet.getRange(rowNum, websiteContentCol + 1).getValue();
      if (scrapedContent && scrapedContent.toString().trim() !== '') {
        description = scrapedContent.toString().trim();
      }
    }
  }
  
  if (!companyName && !description) return;
  
  // Get prompt template
  const promptTemplate = PROMPT_TEMPLATES[config.promptKey] || PROMPT_TEMPLATES['Prompt1'];
  
  // Replace placeholders
  let prompt = promptTemplate.template
    .replace(/\{\{companyName\}\}/g, companyName)
    .replace(/\{\{description\}\}/g, description)
    .replace(/\{\{industry\}\}/g, industry)
    .replace(/\{\{companySize\}\}/g, companySize)
    .replace(/\{\{revenue\}\}/g, revenue)
    .replace(/\{\{firstName\}\}/g, firstName);
  
  const emailCopy = callAzureOpenAI(settings, prompt);
  
  if (emailCopy) {
    // Prepend opener if provided
    let finalCopy = emailCopy;
    if (config.opener && config.opener.trim() !== '') {
      // Insert opener after "Hey [Name]—" line
      const lines = emailCopy.split('\n');
      if (lines.length > 0 && lines[0].toLowerCase().startsWith('hey')) {
        lines.splice(1, 0, '', config.opener, '');
        finalCopy = lines.join('\n');
      } else {
        finalCopy = config.opener + '\n\n' + emailCopy;
      }
    }
    
    sheet.getRange(rowNum, outputCols.emailCopy + 1).setValue(finalCopy);
  }
}

// ============================================
// FOLLOW-UP COLUMNS
// ============================================

function addFollowUpColumns(sheet, headers, followUpCount, outputCols, startRow, endRow) {
  let nextCol = Math.max(...Object.values(outputCols)) + 1;
  
  for (let i = 1; i <= followUpCount; i++) {
    const colName = 'Follow-up ' + i;
    const existingCol = findColumnIndex(headers, [colName.toLowerCase(), 'follow-up ' + i, 'followup ' + i]);
    
    let colToUse = existingCol;
    
    if (existingCol === -1) {
      // Create new column
      sheet.getRange(1, nextCol + 1).setValue(colName);
      formatHeaderCell(sheet, 1, nextCol + 1);
      colToUse = nextCol;
      nextCol++;
    }
    
    // Fill with static follow-up text ONLY for specified row range
    const followUpText = FOLLOW_UPS[i] || '';
    for (let row = startRow; row <= endRow; row++) {
      const existingValue = sheet.getRange(row, colToUse + 1).getValue();
      if (!existingValue || existingValue.toString().trim() === '') {
        sheet.getRange(row, colToUse + 1).setValue(followUpText);
      }
    }
  }
}

// ============================================
// WEBSITE SCRAPING (FIRECRAWL)
// ============================================

function scrapeWebsites() {
  const settings = getSettings();
  
  if (!settings.firecrawlApiKey) {
    showToast('Please configure Firecrawl API key in Settings first!', 'Error');
    return;
  }
  
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const data = sheet.getDataRange().getValues();
  
  if (data.length < 2) {
    showToast('No data found in sheet!', 'Error');
    return;
  }
  
  const headers = data[0].map(h => h.toString().toLowerCase().trim());
  const websiteCol = findColumnIndex(headers, ['website', 'url', 'company website', 'company_website', 'domain']);
  
  if (websiteCol === -1) {
    showToast('No website/URL column found!', 'Error');
    return;
  }
  
  // Find or create Website Content column
  let contentCol = findColumnIndex(headers, ['website content', 'website_content', 'scraped content']);
  if (contentCol === -1) {
    contentCol = headers.length;
    sheet.getRange(1, contentCol + 1).setValue('Website Content');
    formatHeaderCell(sheet, 1, contentCol + 1);
  }
  
  showToast('Scraping websites...', 'Please wait');
  
  let scraped = 0;
  let errors = 0;
  
  for (let i = 1; i < data.length; i++) {
    const rowNum = i + 1;
    const website = data[i][websiteCol];
    
    if (!website || website.toString().trim() === '') continue;
    
    // Skip if already scraped
    const existingContent = sheet.getRange(rowNum, contentCol + 1).getValue();
    if (existingContent && existingContent.toString().trim() !== '') continue;
    
    try {
      const content = callFirecrawlScrape(settings.firecrawlApiKey, website.toString().trim());
      
      if (content) {
        // Truncate if too long (max 5000 chars for spreadsheet)
        const truncated = content.length > 5000 ? content.substring(0, 5000) + '...' : content;
        sheet.getRange(rowNum, contentCol + 1).setValue(truncated);
        scraped++;
      }
    } catch (error) {
      Logger.log('Error scraping row ' + rowNum + ': ' + error.message);
      errors++;
    }
    
    // Rate limiting
    Utilities.sleep(1000);
  }
  
  showToast('Scraped ' + scraped + ' websites! (' + errors + ' errors)', 'Complete');
}

function callFirecrawlScrape(apiKey, url) {
  // Ensure URL has protocol
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  
  const apiUrl = 'https://api.firecrawl.dev/v1/scrape';
  
  try {
    const response = UrlFetchApp.fetch(apiUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + apiKey },
      payload: JSON.stringify({
        url: url,
        formats: ['markdown']
      }),
      muteHttpExceptions: true
    });
    
    const responseCode = response.getResponseCode();
    const responseText = response.getContentText();
    
    Logger.log('Firecrawl Response (' + responseCode + '): ' + responseText.substring(0, 500));
    
    if (responseCode !== 200) return null;
    
    const result = JSON.parse(responseText);
    
    if (result.success && result.data && result.data.markdown) {
      return result.data.markdown;
    }
    
    return null;
  } catch (error) {
    Logger.log('Firecrawl error: ' + error.message);
    return null;
  }
}

// ============================================
// AZURE OPENAI
// ============================================

function callAzureOpenAI(settings, prompt) {
  const endpoint = settings.azureEndpoint.replace(/\/$/, '');
  const apiVersion = settings.azureApiVersion || '2024-08-01-preview';
  const url = endpoint + '/openai/deployments/' + settings.azureDeployment + '/chat/completions?api-version=' + apiVersion;
  
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'api-key': settings.azureApiKey },
      payload: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 500,
        temperature: 0.7
      }),
      muteHttpExceptions: true
    });
    
    const responseCode = response.getResponseCode();
    const responseText = response.getContentText();
    
    Logger.log('Azure OpenAI Response (' + responseCode + ')');
    
    if (responseCode !== 200) {
      Logger.log('Azure Error: ' + responseText);
      return null;
    }
    
    const result = JSON.parse(responseText);
    
    if (result && result.choices && result.choices[0] && result.choices[0].message) {
      return result.choices[0].message.content.trim();
    }
    
    return null;
  } catch (error) {
    Logger.log('Azure OpenAI error: ' + error.message);
    return null;
  }
}

// ============================================
// AI SEMANTIC COLUMN DETECTION
// ============================================

function detectColumnsWithAI(headers, unmatchedFields, settings) {
  const fieldDescriptions = {
    firstName: "person's first/given name",
    lastName: "person's last/family name or surname",
    email: "email address",
    domain: "company website domain",
    website: "company website URL",
    companyName: "company or organization name",
    industry: "business industry or sector",
    description: "company description, about text, or scraped website content",
    companySize: "number of employees or company size",
    revenue: "company revenue or sales figures"
  };
  
  const fieldsToFind = unmatchedFields.map(f => `- ${f}: ${fieldDescriptions[f] || f}`).join('\n');
  
  const prompt = `You are a data analyst. Given these spreadsheet column headers, identify which columns match the required fields.

COLUMN HEADERS (with index):
${headers.map((h, i) => `${i}: "${h}"`).join('\n')}

FIELDS TO FIND:
${fieldsToFind}

For each field, return the column index (0-based) that best matches, or -1 if no match.
Return ONLY valid JSON in this format, no other text:
{"fieldName": index, ...}

Example: {"firstName": 0, "lastName": 1, "email": -1}`;

  try {
    const endpoint = settings.azureEndpoint.replace(/\/$/, '');
    const apiVersion = settings.azureApiVersion || '2024-08-01-preview';
    const url = endpoint + '/openai/deployments/' + settings.azureDeployment + '/chat/completions?api-version=' + apiVersion;
    
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'api-key': settings.azureApiKey },
      payload: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 200,
        temperature: 0
      }),
      muteHttpExceptions: true
    });
    
    if (response.getResponseCode() !== 200) {
      Logger.log('AI Column Detection failed: ' + response.getContentText());
      return null;
    }
    
    const result = JSON.parse(response.getContentText());
    const content = result.choices[0].message.content.trim();
    
    // Extract JSON from response (handle markdown code blocks)
    let jsonStr = content;
    if (content.includes('```')) {
      const match = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match) jsonStr = match[1].trim();
    }
    
    const mappings = JSON.parse(jsonStr);
    Logger.log('AI Column Mappings: ' + JSON.stringify(mappings));
    
    return mappings;
  } catch (error) {
    Logger.log('AI Column Detection error: ' + error.message);
    return null;
  }
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

function showToast(message, title) {
  SpreadsheetApp.getActiveSpreadsheet().toast(message, title || '', 5);
}

function findColumnIndex(headers, possibleNames) {
  // Guard against undefined/null inputs
  if (!headers || !possibleNames || !Array.isArray(headers) || !Array.isArray(possibleNames)) {
    return -1;
  }
  
  for (let j = 0; j < possibleNames.length; j++) {
    const name = possibleNames[j].toLowerCase();
    for (let i = 0; i < headers.length; i++) {
      if (headers[i] === name) {
        return i;
      }
    }
  }
  return -1;
}

function extractDomain(url) {
  if (!url) return '';
  
  url = url.toString().trim();
  url = url.replace(/^https?:\/\//, '');
  url = url.replace(/^www\./, '');
  url = url.split('/')[0];
  url = url.split(':')[0];
  
  return url;
}

function formatHeaderCell(sheet, row, col) {
  const range = sheet.getRange(row, col);
  range.setFontWeight('bold');
  range.setBackground('#1a1a2e');
  range.setFontColor('#ffffff');
}

function colorCodeStatus(sheet, row, col, status) {
  if (!status) return;
  
  const statusLower = status.toString().toLowerCase();
  const range = sheet.getRange(row, col);
  
  if (statusLower === 'valid' || statusLower === 'deliverable' || statusLower === 'found') {
    range.setBackground('#d4edda');
  } else if (statusLower === 'invalid' || statusLower === 'undeliverable' || statusLower === 'not found') {
    range.setBackground('#f8d7da');
  } else if (statusLower === 'risky' || statusLower === 'unknown' || statusLower === 'catch-all') {
    range.setBackground('#fff3cd');
  }
}

function isValidEmailFormat(email) {
  if (!email) return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}
