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

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: model || 'gpt-4o-mini',
                messages: [{ role: 'user', content: prompt }],
                max_tokens: 500,
                temperature: 0.7
            })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('OpenAI API error:', responseText);
            return NextResponse.json(
                { error: 'OpenAI API error', details: responseText },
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
        console.error('OpenAI route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
