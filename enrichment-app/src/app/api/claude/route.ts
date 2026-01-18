import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { apiKey, model, prompt } = await request.json();

        if (!apiKey || !prompt) {
            return NextResponse.json(
                { error: 'Missing required fields' },
                { status: 400 }
            );
        }

        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify({
                model: model || 'claude-3-haiku-20240307',
                max_tokens: 500,
                messages: [{ role: 'user', content: prompt }]
            })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('Claude API error:', responseText);
            return NextResponse.json(
                { error: 'Claude API error', details: responseText },
                { status: response.status }
            );
        }

        const result = JSON.parse(responseText);

        if (result?.content?.[0]?.text) {
            return NextResponse.json({
                content: result.content[0].text.trim()
            });
        }

        return NextResponse.json({ content: null });
    } catch (error) {
        console.error('Claude route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
