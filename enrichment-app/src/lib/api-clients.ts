// API client functions for frontend

import { ApiSettings } from './enrichment';

// Scrape website using Firecrawl
export async function scrapeWebsite(apiKey: string, url: string): Promise<string | null> {
    try {
        const response = await fetch('/api/scrape', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey, url })
        });

        if (!response.ok) return null;

        const result = await response.json();
        return result.content || null;
    } catch (error) {
        console.error('Scrape error:', error);
        return null;
    }
}

// Find email using Mailsfinder
export async function findEmail(
    apiKey: string,
    firstName: string,
    lastName: string,
    domain: string
): Promise<{ email: string | null; confidence: string | null }> {
    try {
        const response = await fetch('/api/email-find', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey, firstName, lastName, domain })
        });

        if (!response.ok) return { email: null, confidence: null };

        return await response.json();
    } catch (error) {
        console.error('Email find error:', error);
        return { email: null, confidence: null };
    }
}

// Verify email using Mailsfinder
export async function verifyEmail(
    apiKey: string,
    email: string
): Promise<{ status: string | null; esp: string | null }> {
    try {
        const response = await fetch('/api/email-verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey, email })
        });

        if (!response.ok) return { status: null, esp: null };

        return await response.json();
    } catch (error) {
        console.error('Email verify error:', error);
        return { status: null, esp: null };
    }
}

// Generate with Azure OpenAI
export async function generateWithAzure(settings: ApiSettings, prompt: string): Promise<string | null> {
    try {
        const response = await fetch('/api/ai-generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                endpoint: settings.azureEndpoint,
                apiKey: settings.azureApiKey,
                deployment: settings.azureDeployment,
                apiVersion: settings.azureApiVersion,
                prompt
            })
        });

        if (!response.ok) return null;

        const result = await response.json();
        return result.content || null;
    } catch (error) {
        console.error('Azure generate error:', error);
        return null;
    }
}

// Generate with OpenAI
export async function generateWithOpenAI(settings: ApiSettings, prompt: string): Promise<string | null> {
    try {
        const response = await fetch('/api/openai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                apiKey: settings.openaiApiKey,
                model: settings.openaiModel || 'gpt-4o-mini',
                prompt
            })
        });

        if (!response.ok) return null;

        const result = await response.json();
        return result.content || null;
    } catch (error) {
        console.error('OpenAI generate error:', error);
        return null;
    }
}

// Generate with Claude
export async function generateWithClaude(settings: ApiSettings, prompt: string): Promise<string | null> {
    try {
        const response = await fetch('/api/claude', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                apiKey: settings.claudeApiKey,
                model: settings.claudeModel || 'claude-3-haiku-20240307',
                prompt
            })
        });

        if (!response.ok) return null;

        const result = await response.json();
        return result.content || null;
    } catch (error) {
        console.error('Claude generate error:', error);
        return null;
    }
}

// Generate with Gemini
export async function generateWithGemini(settings: ApiSettings, prompt: string): Promise<string | null> {
    try {
        const response = await fetch('/api/gemini', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                apiKey: settings.geminiApiKey,
                model: settings.geminiModel || 'gemini-1.5-flash',
                prompt
            })
        });

        if (!response.ok) return null;

        const result = await response.json();
        return result.content || null;
    } catch (error) {
        console.error('Gemini generate error:', error);
        return null;
    }
}

// Unified AI generation function
export async function generateWithProvider(
    provider: 'azure' | 'openai' | 'claude' | 'gemini',
    settings: ApiSettings,
    prompt: string
): Promise<string | null> {
    switch (provider) {
        case 'azure':
            return generateWithAzure(settings, prompt);
        case 'openai':
            return generateWithOpenAI(settings, prompt);
        case 'claude':
            return generateWithClaude(settings, prompt);
        case 'gemini':
            return generateWithGemini(settings, prompt);
        default:
            return generateWithAzure(settings, prompt);
    }
}

// Legacy function for backward compatibility
export async function generateWithAI(settings: ApiSettings, prompt: string): Promise<string | null> {
    return generateWithAzure(settings, prompt);
}

// Apollo Person Enrichment
export interface ApolloPersonResult {
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    emailStatus: string | null;
    linkedinUrl: string | null;
    title: string | null;
    phone: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    organization: string | null;
    organizationWebsite: string | null;
}

export async function enrichWithApollo(
    apiKey: string,
    firstName?: string,
    lastName?: string,
    domain?: string,
    organizationName?: string
): Promise<ApolloPersonResult | null> {
    try {
        const response = await fetch('/api/apollo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                apiKey,
                firstName,
                lastName,
                domain,
                organizationName
            })
        });

        if (!response.ok) {
            console.error('Apollo enrichment failed:', response.status);
            return null;
        }

        const data = await response.json();
        return data.person || null;
    } catch (error) {
        console.error('Apollo enrichment error:', error);
        return null;
    }
}
