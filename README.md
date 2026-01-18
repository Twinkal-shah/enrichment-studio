# 🏆 Enrichment Studio

A powerful lead enrichment and email automation tool built with Google Apps Script and Next.js.

## Features

- **Email Enrichment** - Find and verify email addresses using Mailsfinder API
- **AI-Powered Personalization** - Generate personalized email copy using Azure OpenAI, Claude, or Gemini
- **Smart Auto-Detection** - Automatically detect and enrich missing person-level data
- **Batch Processing** - Process multiple CSV files sequentially
- **Duplicate Detection** - Identify and manage duplicate entries
- **Custom Prompt Editor** - Create and save custom AI prompts

## Project Structure

```
├── Code.gs                 # Google Apps Script main file
├── EnrichmentModal.html    # Enrichment UI modal
├── SettingsModal.html      # Settings configuration modal
└── enrichment-app/         # Next.js web application
```

## Getting Started

### Google Apps Script Setup

1. Open Google Sheets
2. Go to Extensions > Apps Script
3. Copy the contents of `Code.gs` and the HTML files
4. Configure your API keys in the Settings modal

### Next.js App Setup

```bash
cd enrichment-app
npm install
npm run dev
```

## API Integrations

- **Mailsfinder** - Email finding and verification
- **Apollo** - Contact enrichment
- **Azure OpenAI / Claude / Gemini** - AI-powered email personalization

## License

MIT
