import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { endpoint, apiKey, deployment, apiVersion, prompt } = await request.json();

        if (!endpoint || !apiKey || !deployment || !prompt) {
            return NextResponse.json(
                { error: 'Missing required fields' },
                { status: 400 }
            );
        }

        const cleanEndpoint = endpoint.replace(/\/$/, '');
        const version = apiVersion || '2024-08-01-preview';
        const url = `${cleanEndpoint}/openai/deployments/${deployment}/chat/completions?api-version=${version}`;

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'api-key': apiKey
            },
            body: JSON.stringify({
                messages: [{ role: 'user', content: prompt }],
                max_tokens: 500,
                temperature: 0.7
            })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('Azure OpenAI API error:', responseText);
            return NextResponse.json(
                { error: 'Azure OpenAI API error', details: responseText },
                { status: response.status }
            );
        }

        const result = JSON.parse(responseText);

        if (result?.choices?.[0]?.message?.content) {
            return NextResponse.json({
                content: result.choices[0].message.content.trim()
            });
        }

        return NextResponse.json({ content: null });
    } catch (error) {
        console.error('AI generate route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
