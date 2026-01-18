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

        const modelName = model || 'gemini-1.5-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    maxOutputTokens: 500,
                    temperature: 0.7
                }
            })
        });

        const responseText = await response.text();

        if (!response.ok) {
            console.error('Gemini API error:', responseText);
            return NextResponse.json(
                { error: 'Gemini API error', details: responseText },
                { status: response.status }
            );
        }

        const result = JSON.parse(responseText);

        if (result?.candidates?.[0]?.content?.parts?.[0]?.text) {
            return NextResponse.json({
                content: result.candidates[0].content.parts[0].text.trim()
            });
        }

        return NextResponse.json({ content: null });
    } catch (error) {
        console.error('Gemini route error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
