// Enrichment utility functions and constants

export const PROMPT_TEMPLATES = {
    Prompt1: {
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
    Prompt2: {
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
    Prompt3: {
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
    Prompt4: {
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
    Prompt5: {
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
    Prompt6: {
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

export const OPENERS = {
    "No Custom Opener": "",
    "Clean & High-Status": "Been mapping some signals lately —",
    "I See The Pull": "Saw some movement on my side —",
    "Ultra-Operator": "Your name came up on my end —",
    "Exclusive Deal-Flow": "Been curating a few matches this week —",
    "Premium Minimal": "Got a signal that fits you —"
};

export const FOLLOW_UPS = {
    1: "Worth intro?",
    2: "Is this something you're looking at right now? Either way, wishing you the best."
};

// AI Provider options
export const AI_PROVIDERS = {
    azure: { name: "Azure OpenAI", icon: "☁️" },
    openai: { name: "OpenAI", icon: "🤖" },
    claude: { name: "Claude (Anthropic)", icon: "🧠" },
    gemini: { name: "Google Gemini", icon: "✨" }
};

// Required fields for column mapping
export const REQUIRED_FIELDS = [
    { key: 'firstName', label: 'First Name', required: true },
    { key: 'lastName', label: 'Last Name', required: true },
    { key: 'email', label: 'Email', required: false },
    { key: 'companyName', label: 'Company Name', required: true },
    { key: 'website', label: 'Website/Domain', required: false },
    { key: 'domain', label: 'Domain', required: false },
    { key: 'industry', label: 'Industry', required: false },
    { key: 'description', label: 'Description', required: false },
    { key: 'companySize', label: 'Company Size', required: false },
    { key: 'revenue', label: 'Revenue', required: false },
];

// Clean company name by removing common suffixes
export function cleanCompanyName(name: string): string {
    if (!name) return '';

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

// Extract domain from URL
export function extractDomain(url: string): string {
    if (!url) return '';

    let domain = url.toString().trim();
    domain = domain.replace(/^https?:\/\//, '');
    domain = domain.replace(/^www\./, '');
    domain = domain.split('/')[0];
    domain = domain.split(':')[0];

    return domain;
}

// Validate email format
export function isValidEmailFormat(email: string): boolean {
    if (!email) return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

// Find duplicates in data - supports multiple fields
export function findDuplicates(
    data: Lead[],
    fields: string | string[]
): { indices: number[]; values: string[]; fieldName: string } {
    const fieldsArray = Array.isArray(fields) ? fields : [fields];
    const seen: Record<string, number[]> = {};
    const duplicateIndices: number[] = [];
    const duplicateValues: string[] = [];
    let foundField = '';

    for (const field of fieldsArray) {
        data.forEach((row, index) => {
            const value = (row[field] as string)?.toLowerCase()?.trim();
            if (!value) return;

            const key = `${field}:${value}`;
            if (seen[key]) {
                seen[key].push(index);
                if (seen[key].length === 2) {
                    duplicateIndices.push(seen[key][0]);
                    duplicateValues.push(value);
                    if (!foundField) foundField = field;
                }
                duplicateIndices.push(index);
            } else {
                seen[key] = [index];
            }
        });
    }

    return {
        indices: [...new Set(duplicateIndices)],
        values: [...new Set(duplicateValues)].slice(0, 10), // Limit to 10 for display
        fieldName: foundField || fieldsArray[0] || 'unknown'
    };
}

// Column name variations for detection
const COLUMN_VARIATIONS: Record<string, string[]> = {
    firstName: [
        'first name', 'first_name', 'firstname', 'first', 'fname', 'given name', 'given_name',
        'contact first name', 'contact_first_name', 'lead first name', 'person first name'
    ],
    lastName: [
        'last name', 'last_name', 'lastname', 'last', 'lname', 'surname', 'family name',
        'family_name', 'contact last name', 'contact_last_name', 'lead last name', 'person last name'
    ],
    email: [
        'email', 'email address', 'email_address', 'emailaddress', 'e-mail', 'mail',
        'contact email', 'contact_email', 'work email', 'work_email', 'business email',
        'lead email', 'person email', 'primary email', 'email id'
    ],
    domain: [
        'domain', 'company domain', 'company_domain', 'companydomain', 'website domain',
        'web domain', 'business domain', 'org domain', 'organization domain', 'email domain'
    ],
    website: [
        'website', 'url', 'company website', 'company_website', 'companywebsite', 'web url',
        'site', 'site url', 'homepage', 'home page', 'company url', 'company_url', 'web address',
        'website url', 'website_url', 'link', 'company link', 'webpage', 'web page'
    ],
    companyName: [
        'company name', 'company_name', 'companyname', 'company', 'organization', 'org',
        'organisation', 'org name', 'organization name', 'organisation name', 'business name',
        'business', 'employer', 'account name', 'account', 'firm', 'firm name', 'corp', 'corporation'
    ],
    industry: [
        'industry', 'sector', 'vertical', 'market', 'business type', 'business_type',
        'company industry', 'company_industry', 'industry type', 'industry_type', 'category',
        'company sector', 'business sector', 'niche', 'segment', 'market segment'
    ],
    description: [
        'company description', 'company_description', 'description', 'about', 'about company',
        'about_company', 'company about', 'overview', 'company overview', 'company_overview',
        'summary', 'company summary', 'bio', 'company bio', 'profile', 'company profile',
        'business description', 'website content', 'website_content', 'scraped content'
    ],
    companySize: [
        'company size', 'company_size', 'companysize', 'size', 'employees', 'employee count',
        'employee_count', 'employeecount', 'headcount', 'head count', 'head_count', 'staff count',
        'team size', 'team_size', 'num employees', 'number of employees', '# employees'
    ],
    revenue: [
        'revenue', 'annual revenue', 'annual_revenue', 'annualrevenue', 'company revenue',
        'company_revenue', 'yearly revenue', 'sales', 'annual sales', 'turnover', 'income'
    ]
};

// Detect column mapping from headers
export function detectColumns(headers: string[]): Record<string, number> {
    const normalizedHeaders = headers.map(h => h.toString().toLowerCase().trim());
    const mapping: Record<string, number> = {};

    for (const [field, variations] of Object.entries(COLUMN_VARIATIONS)) {
        mapping[field] = -1;
        for (const variation of variations) {
            const index = normalizedHeaders.indexOf(variation);
            if (index !== -1) {
                mapping[field] = index;
                break;
            }
        }
    }

    return mapping;
}

// Types
export interface Lead {
    [key: string]: string | number | boolean | null | undefined;
}

export interface EnrichmentConfig {
    tasks: {
        scrapeWebsite: boolean;
        emailFinding: boolean;
        emailVerification: boolean;
        cleanCompanyName: boolean;
        companySummary: boolean;
        generateEmailCopy: boolean;
    };
    promptKey: string;
    opener: string;
    followUpCount: number;
    aiProvider: 'azure' | 'openai' | 'claude' | 'gemini';
    columnMapping?: Record<string, number>;
    skipDuplicates?: boolean;
}

export interface ApiSettings {
    // Mailsfinder
    mailsfinderApiKey: string;
    // Firecrawl
    firecrawlApiKey: string;
    // Apollo (for auto-detection)
    apolloApiKey: string;
    // Azure OpenAI
    azureEndpoint: string;
    azureApiKey: string;
    azureDeployment: string;
    azureApiVersion: string;
    // OpenAI
    openaiApiKey: string;
    openaiModel: string;
    // Claude
    claudeApiKey: string;
    claudeModel: string;
    // Gemini
    geminiApiKey: string;
    geminiModel: string;
}

export interface ProcessingStatus {
    currentRow: number;
    totalRows: number;
    currentTask: string;
    logs: Array<{
        time: string;
        message: string;
        type: 'info' | 'success' | 'error' | 'warning';
    }>;
    isComplete: boolean;
    hasError: boolean;
}

export interface PausedSession {
    id: string;
    fileName: string;
    csvData: Lead[];
    headers: string[];
    enrichedData: Lead[];
    currentIndex: number;
    config: EnrichmentConfig;
    timestamp: string;
}

export interface CustomPrompt {
    id: string;
    name: string;
    template: string;
    createdAt: string;
}

export interface BatchFile {
    id: string;
    fileName: string;
    data: Lead[];
    headers: string[];
    status: 'pending' | 'processing' | 'completed' | 'error';
    rowsProcessed: number;
}
