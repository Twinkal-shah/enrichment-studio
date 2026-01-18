import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { apiKey, url } = await request.json();

        if (!apiKey || !url) {
            return NextResponse.json(
                { error: 'Missing apiKey or url' },
                { status: 400 }
            );
        }

        const response = await fetch('https://api.firecrawl.dev/v1/scrape', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                url,
                formats: ['markdown']
            })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('Firecrawl API error:', responseText);
            return NextResponse.json(
                { error: 'Firecrawl API error', details: responseText },
                { status: response.status }
            );
        }

        const result = JSON.parse(responseText);

        if (result.success && result.data && result.data.markdown) {
            // Truncate if too long (max 5000 chars)
            const content = result.data.markdown.length > 5000
                ? result.data.markdown.substring(0, 5000) + '...'
                : result.data.markdown;

            return NextResponse.json({ content });
        }

        return NextResponse.json({ content: null });
    } catch (error) {
        console.error('Scrape route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
